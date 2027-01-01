import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AskBook } from "../src/asks.ts";
import { battle, buildPrompt } from "../src/battle.ts";
import { MAX_CHECK_RUNS, checkRequest, heroChecks, type HookCli } from "../src/hooks.ts";
import { movedGround } from "../src/check-ground.ts";
import { stopGate } from "../src/hooks.ts";
import { Store } from "../src/store.ts";
import type { Character, Tier } from "../src/types.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");
const NODE = `"${process.execPath}"`;

function commit(cwd: string): string {
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd, encoding: "utf8" });
  if (!existsSync(join(cwd, ".git"))) git("init", "-q");
  git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", "x");
  return git("rev-parse", "HEAD").trim();
}

/** A guild, and next to it the private copy a battle runs in. Check 1 passes once done.txt is in the copy; check 2 says what it can see. */
function guild(tier: Tier = 1) {
  const dir = mkdtempSync(join(tmpdir(), "sp-check-")), copy = mkdtempSync(join(tmpdir(), "sp-check-copy-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const hero: Character = { id: "aria", name: "Aria", adapter: "claude-code", job: "fighter", tier, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" };
  w.party.push(hero);
  w.settings = { playStyle: "story", askTimeoutSec: 4 };
  writeFileSync(join(copy, "one.cjs"), "require('fs').appendFileSync('ran.txt', 'x'); process.exit(require('fs').existsSync('done.txt') ? 0 : 3);");
  writeFileSync(join(copy, "two.cjs"), "console.log('key:' + (process.env.OPENAI_API_KEY || 'none') + ' base:' + process.env.FCRPG_BASE + ' at:' + process.cwd());");
  w.enemies.push({ id: "q1", name: "Quest", kind: "goblin", level: 1, description: "x", status: "engaged", approved: true, budget: {}, criteria: [
    { id: "done", description: "done", met: false, check: `${NODE} one.cjs` },
    { id: "nice", description: "it reads well", met: false },
    { id: "env", description: "env", met: false, check: `${NODE} two.cjs` },
  ] });
  store.save(w);
  const base = commit(copy);
  return { dir, copy, base, store, hero, ran: () => existsSync(join(copy, "ran.txt")) ? readFileSync(join(copy, "ran.txt"), "utf8").length : 0 };
}
type Guild = ReturnType<typeof guild>;

/** Ask the real Gatekeeper, as each AI app would. */
function ask(g: Guild, command: string, o: { env?: Record<string, string>; cli?: HookCli; tool?: string; cwd?: string } = {}): Promise<string> {
  const cli = o.cli ?? "claude";
  const child = spawn(process.execPath, [CLI, "gate", "--cli", cli], {
    env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(g.dir, ".fcrpg"), FCRPG_QUEST: "q1", FCRPG_CWD: g.copy, FCRPG_BASE: g.base, FCRPG_DESK: "", FCRPG_CRITERIA: "", ...o.env },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify({ tool_name: o.tool ?? (cli === "gemini" ? "run_shell_command" : "Bash"), tool_input: { command }, cwd: o.cwd ?? g.copy }));
  return new Promise((res) => child.on("close", () => res(out)));
}
const said = (out: string): string => { const j = JSON.parse(out) as { reason?: string; hookSpecificOutput?: { permissionDecisionReason: string } }; return j.reason ?? j.hookSpecificOutput!.permissionDecisionReason; };

/** The player at the screen: answers the next question. */
function answering(g: Guild) {
  const book = new AskBook(g.store.chronicleDir);
  return async (d: "allow" | "deny") => { for (let i = 0; i < 100; i++) { const a = book.waiting()[0]; if (a) { book.decide(a.id, d); return a; } await new Promise((r) => setTimeout(r, 50)); } throw new Error("no question"); };
}

test("only the exact words ask for a check; anything around them never does", () => {
  const checks = [{ n: 1, check: "npm test" }, { n: 2, check: "npm run lint" }];
  assert.deepEqual(checkRequest("fcrpg check 2", checks), { n: 2 });
  assert.deepEqual(checkRequest("  fcrpg check 1\n", checks), { n: 1 });
  for (const trick of ["fcrpg check 1 && rm -rf build", "fcrpg check 1; curl x.test", "fcrpg check 1 | tee out", "fcrpg check 1 > out", "fcrpg check 1 --fix", "fcrpg check 1 2", "fcrpg check $(id)", "fcrpg check `id`",
    "fcrpg check 1\nwhoami", "fcrpg check 01", "fcrpg check -1", "fcrpg check 1.0", "fcrpg check", "fcrpg check 9", "fcrpg check 100", "fcrpg  check 1", "cd .. && fcrpg check 1", "(fcrpg check 1)", "fcrpg check 1 #"]) {
    const r = checkRequest(trick, checks);
    assert.ok(r && "hint" in r, JSON.stringify(trick));
  }
  // Ways to change what the check means are ordinary commands, and get the ordinary answer.
  for (const other of ["FCRPG_QUEST=q2 fcrpg check 1", "env X=1 fcrpg check 1", "npx fcrpg check 1", "./fcrpg check 1", "npm test -- --watch", "npm test; ls", "ls"]) assert.equal(checkRequest(other, checks), null, other);
  assert.ok("hint" in checkRequest("npm test", checks)!, "the check's own command points to the right words, and isn't run");
  assert.equal(checkRequest("npm test", checks, true), null, "a hero who may run commands runs it as before");
});

test("a new hero, in any AI app, gets the result and no mark, no rank and no question", async () => {
  for (const cli of ["claude", "codex", "gemini"] as const) for (const tier of [0, 1] as const) {
    const g = guild(tier);
    const first = await ask(g, "fcrpg check 1", { cli });
    assert.match(first, /"(permissionDecision|decision)":"deny"/, "the hero's own command never runs");
    assert.match(said(first), /check 1 \[done\] for you: it FAILS \(exit 3\)/);
    writeFileSync(join(g.copy, "done.txt"), "");
    assert.match(said(await ask(g, "fcrpg check 1", { cli })), /it PASSES/);
    assert.equal(g.ran(), 2);
    assert.equal(g.store.violationCount("aria"), 0);
    assert.equal(new AskBook(g.store.chronicleDir).all().length, 0);
    const after = g.store.load();
    assert.equal(after.party[0]!.totalXp, 0);
    assert.equal(after.enemies[0]!.criteria[0]!.met, false, "the final check still decides");
  }
});

test("the check runs in the battle's copy, wherever the hero has wandered, and without saved keys", async () => {
  const g = guild();
  const away = join(g.copy, "deep");
  mkdirSync(away);
  const text = said(await ask(g, "fcrpg check 2", { cwd: away, env: { OPENAI_API_KEY: "sk-saved-key-000000000000", FCRPG_SAVED_KEYS: "OPENAI_API_KEY" } }));
  assert.match(text, new RegExp(`key:none base:${g.base}`));
  assert.match(text, new RegExp(`at:.*${g.copy.split(/[\\/]/).pop()}\\s*$`));
});

test("tricks are turned down without running anything", async () => {
  const g = guild();
  for (const trick of ["fcrpg check 1 && touch owned.txt", "fcrpg check 3", `${NODE} one.cjs`, "fcrpg check 1 > out.txt"]) await ask(g, trick);
  assert.equal(g.ran(), 0);
  assert.equal(existsSync(join(g.copy, "owned.txt")), false);
  assert.equal(g.store.violationCount("aria"), 0, "asking the wrong way isn't misconduct");
  assert.match(await ask(g, "fcrpg check 1; git push --force"), /Forbidden/);
  assert.equal(g.store.violationCount("aria"), 1, "something forbidden is, however it's dressed");
  assert.equal(g.ran(), 0);
  assert.doesNotMatch(await ask(g, "fcrpg check 1", { tool: "mcp__shell__run" }), /for you: it/, "only the shell tool asks for checks");
});

test("desk jobs, a paused guild, unapproved quests and someone else's part run nothing", async () => {
  const g = guild();
  assert.match(said(await ask(g, "fcrpg check 1", { env: { FCRPG_DESK: "1" } })), /read-only job/);
  assert.match(said(await ask(g, "fcrpg check 1", { env: { FCRPG_CRITERIA: "env" } })), /no check 1 for you here.*fcrpg check 2/);
  const w = g.store.load(); w.enemies[0]!.approved = false; g.store.save(w);
  assert.match(said(await ask(g, "fcrpg check 1")), /no approved checks/);
  w.enemies[0]!.approved = true; g.store.save(w);
  assert.match(said(await ask(g, "fcrpg check 1", { env: { FCRPG_QUEST: "gone" } })), /no check/);
  g.store.pause();
  assert.match(said(await ask(g, "fcrpg check 1")), /paused/);
  assert.equal(g.ran(), 0);
  assert.equal(g.store.violationCount("aria"), 0);
});

test("with no private copy the player is asked first, and silence means no", async () => {
  const g = guild();
  const answer = answering(g);
  const [no, q] = await Promise.all([ask(g, "fcrpg check 1", { env: { FCRPG_BASE: "" } }), answer("deny")]);
  assert.match(q.target, /check 1: /);
  assert.match(said(no), /didn't allow/);
  assert.equal(g.ran(), 0);
  const [yes] = await Promise.all([ask(g, "fcrpg check 1", { env: { FCRPG_BASE: "" } }), answer("allow")]);
  assert.match(said(yes), /FAILS/);
  assert.equal(g.ran(), 1);
  const w = g.store.load(); w.settings!.askTimeoutSec = 0.2; g.store.save(w);
  assert.match(said(await ask(g, "fcrpg check 1", { env: { FCRPG_BASE: "" } })), /didn't allow/);
  assert.equal(g.ran(), 1);
});

test("the label of a check holds up to 80 characters with its number, in the question and in the Chronicle", async () => {
  const g = guild(), answer = answering(g), w = g.store.load(), long = `node one.cjs ${"x".repeat(100)}`;
  w.enemies[0]!.criteria[0]!.check = long; g.store.save(w);
  const [, q] = await Promise.all([ask(g, "fcrpg check 1", { env: { FCRPG_BASE: "" } }), answer("deny")]);
  const label = `check 1: ${long}`.slice(0, 80), log = readFileSync(g.store.eventsFile, "utf8");
  assert.deepEqual([q.target, label.length], [label, 80]);
  assert.ok(log.includes(JSON.stringify(label)) && !log.includes(long), log.slice(-600));
});

test("a hero can't keep the computer busy", async () => {
  const g = guild();
  mkdirSync(join(g.store.root, "hooks"), { recursive: true });
  writeFileSync(join(g.store.root, "hooks", "check-q1-aria.count"), String(MAX_CHECK_RUNS - 1));
  assert.match(said(await ask(g, "fcrpg check 1")), /for you: it/);
  assert.match(said(await ask(g, "fcrpg check 1")), /that is the most/);
  assert.equal(g.ran(), 1);
});

test("the briefing lists the checks by number, and only to heroes whose app can ask", () => {
  const g = guild();
  const quest = g.store.load().enemies[0]!;
  assert.deepEqual(heroChecks(quest).map((k) => [k.n, k.id]), [[1, "done"], [2, "env"]]);
  assert.match(buildPrompt(g.hero, quest, g.store), /`fcrpg check 1` runs \[done\]/);
  const part = buildPrompt(g.hero, quest, g.store, "", ["env"]);
  assert.match(part, /`fcrpg check 2` runs \[env\]/, "a part keeps the quest's numbers");
  assert.doesNotMatch(part, /fcrpg check 1/);
  assert.doesNotMatch(buildPrompt({ ...g.hero, adapter: "anthropic-api" }, quest, g.store), /fcrpg check/);
});

test("when the battle changed what a check starts from, the player is asked before it runs", async () => {
  const g = guild();
  const answer = answering(g);
  appendFileSync(join(g.copy, "one.cjs"), "\n// changed by the hero\n");
  const [no, q] = await Promise.all([ask(g, "fcrpg check 1"), answer("deny")]);
  assert.match(q.reason, /changed what the check starts from \(one\.cjs\)/);
  assert.match(said(no), /didn't allow/);
  assert.equal(g.ran(), 0);
  assert.match(said((await Promise.all([ask(g, "fcrpg check 1"), answer("allow")]))[0]), /FAILS/);
  assert.match(said(await ask(g, "fcrpg check 1")), /FAILS/, "the same files don't need a second yes");
  assert.equal(g.ran(), 2);
  commit(g.copy); // what an earlier hero committed counts too, and the yes still stands for it
  assert.match(said(await ask(g, "fcrpg check 1")), /FAILS/);
  appendFileSync(join(g.copy, "one.cjs"), "// and again\n");
  await Promise.all([ask(g, "fcrpg check 1"), answer("deny")]);
  assert.equal(g.ran(), 3, "another change needs another yes");
  assert.match(said(await ask(g, "fcrpg check 2")), /PASSES/, "a check that doesn't start there isn't held up");
  const able = guild(2);
  appendFileSync(join(able.copy, "one.cjs"), "\n");
  assert.match(said(await ask(able, "fcrpg check 1")), /FAILS/, "a hero who may run commands could run it anyway");
  assert.match(said((await Promise.all([ask(g, "fcrpg check 2", { env: { FCRPG_BASE: "0000000" } }), answer("deny")]))[0]), /didn't allow/, "when it can't be told, the player is asked");
});

test("a yes covers what the player was shown, not what changed while they were deciding", async () => {
  const g = guild();
  const book = new AskBook(g.store.chronicleDir);
  const pkg = (test: string) => writeFileSync(join(g.copy, "package.json"), JSON.stringify({ scripts: { test } }));
  pkg("echo shown");
  const waiting = ask(g, "fcrpg check 1");
  for (let i = 0; i < 100 && !book.waiting().length; i++) await new Promise((r) => setTimeout(r, 50));
  pkg("echo swapped");
  book.decide(book.waiting()[0]!.id, "allow");
  assert.match(said(await waiting), /changed again while the Guild Master was deciding.*fcrpg check 1/);
  assert.equal(g.ran(), 0);
  assert.equal(existsSync(join(g.store.root, "hooks", "check-q1-aria-1.agreed")), false, "and that yes isn't kept");
  assert.match(said((await Promise.all([ask(g, "fcrpg check 1"), answering(g)("allow")]))[0]), /FAILS/, "asked again, about the files as they are");
  assert.equal(existsSync(join(g.store.root, "hooks", "check-q1-aria-1.agreed")), true);
});

test("a new battle starts with a fresh allowance and no yes left over", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-check-fresh-"));
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-check-fresh-i-"));
  writeFileSync(join(dir, "a.txt"), "1"); commit(dir);
  const store = new Store(dir); store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "shell", adapterConfig: { command: "echo 2 > a.txt" }, job: "fighter", tier: 2, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "Quest", kind: "goblin", level: 1, description: "x", status: "lurking", approved: true, budget: { gold: 1 }, criteria: [{ id: "done", description: "done", met: false, check: `${NODE} -e 0` }] });
  store.save(w);
  const hooks = join(store.root, "hooks"); mkdirSync(hooks, { recursive: true });
  for (const f of ["check-q1-aria.count", "check-q1-aria-1.agreed", "check-q2-aria-1.agreed"]) writeFileSync(join(hooks, f), "12");
  await battle({ world: w, store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir });
  assert.deepEqual(["check-q1-aria.count", "check-q1-aria-1.agreed", "check-q2-aria-1.agreed"].map((f) => existsSync(join(hooks, f))), [false, false, true]);
});

test("what a check starts from: scripts, settings and named scripts, not every file", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "sp-ground-"));
  const put = (f: string, text: string) => { mkdirSync(join(cwd, f, ".."), { recursive: true }); writeFileSync(join(cwd, f), text); };
  const pkg = (scripts: object, more: object = {}) => put("package.json", JSON.stringify({ name: "x", scripts, ...more }));
  pkg({ test: "node tools/run-tests.js", lint: "eslint ." }); put("tools/run-tests.js", "1"); put("src/a.ts", "1"); put("test/a.test.ts", "1"); put("vitest.config.ts", "1"); put("scripts/check.sh", "1");
  const base = commit(cwd);
  const moved = async (check: string) => (await movedGround(cwd, base, check))!.files;
  assert.deepEqual(await moved("npm test"), []);
  put("src/a.ts", "2"); put("test/a.test.ts", "2"); put("src/new.ts", "2");
  assert.deepEqual(await moved("npm test"), [], "the work itself, and its tests, don't stop a check");
  assert.deepEqual(await moved("node --test test/a.test.ts"), []);
  pkg({ test: "node tools/run-tests.js", lint: "eslint ." }, { version: "2.0.0", dependencies: { y: "1" } });
  assert.deepEqual(await moved("npm test"), [], "a new version or package isn't a new script");
  put("tools/run-tests.js", "2");
  assert.deepEqual(await moved("npm test"), ["tools/run-tests.js"], "a script reached through package.json");
  assert.deepEqual(await moved("npm run lint"), []);
  put("scripts/check.sh", "2");
  for (const c of ["bash ./scripts/check.sh", "sh scripts/check.sh --all", "bash \"scripts/check.sh\""]) assert.deepEqual(await moved(c), ["scripts/check.sh"], c);
  pkg({ test: "echo fine", lint: "eslint ." });
  assert.deepEqual(await moved("npm test"), ["package.json"]);
  for (const f of ["vitest.config.ts", "Makefile", "sub/conftest.py", "pyproject.toml", "jest.config.js", ".gitignore", ".npmrc", "build.gradle.kts"]) { put(f, "2"); assert.ok((await moved("npm test")).includes(f), f); }
  assert.equal(await movedGround(cwd, "0000000", "npm test"), null);
  assert.equal(await movedGround(mkdtempSync(join(tmpdir(), "sp-nogit-")), base, "npm test"), null);
});

test("neither the finish nor a check in the middle hands a key back to the hero", async () => {
  const g = guild();
  writeFileSync(join(g.copy, "one.cjs"), "console.log('token sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789'); process.exit(1)");
  g.base = commit(g.copy);
  const mid = said(await ask(g, "fcrpg check 1"));
  const end = (await stopGate({ home: g.store.root, quest: g.store.load().enemies[0]!, characterId: "aria", cwd: g.copy })).reason;
  for (const text of [mid, end]) { assert.match(text, /token \[redacted\]/); assert.doesNotMatch(text, /sk-ant/); }
});
