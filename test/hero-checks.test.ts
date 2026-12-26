import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AskBook } from "../src/asks.ts";
import { buildPrompt } from "../src/battle.ts";
import { MAX_CHECK_RUNS, checkRequest, heroChecks, type HookCli } from "../src/hooks.ts";
import { Store } from "../src/store.ts";
import type { Character, Tier } from "../src/types.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");
const NODE = `"${process.execPath}"`;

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
  return { dir, copy, store, hero, ran: () => existsSync(join(copy, "ran.txt")) ? readFileSync(join(copy, "ran.txt"), "utf8").length : 0 };
}
type Guild = ReturnType<typeof guild>;

/** Ask the real Gatekeeper, as each AI app would. */
function ask(g: Guild, command: string, o: { env?: Record<string, string>; cli?: HookCli; tool?: string; cwd?: string } = {}): Promise<string> {
  const cli = o.cli ?? "claude";
  const child = spawn(process.execPath, [CLI, "gate", "--cli", cli], {
    env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(g.dir, ".fcrpg"), FCRPG_QUEST: "q1", FCRPG_CWD: g.copy, FCRPG_BASE: "abc123", FCRPG_DESK: "", FCRPG_CRITERIA: "", ...o.env },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify({ tool_name: o.tool ?? (cli === "gemini" ? "run_shell_command" : "Bash"), tool_input: { command }, cwd: o.cwd ?? g.copy }));
  return new Promise((res) => child.on("close", () => res(out)));
}
const said = (out: string): string => { const j = JSON.parse(out) as { reason?: string; hookSpecificOutput?: { permissionDecisionReason: string } }; return j.reason ?? j.hookSpecificOutput!.permissionDecisionReason; };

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
  assert.match(text, /key:none base:abc123/);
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
  const book = new AskBook(g.store.chronicleDir);
  const answer = async (d: "allow" | "deny") => { for (let i = 0; i < 60; i++) { const a = book.waiting()[0]; if (a) { book.decide(a.id, d); return a; } await new Promise((r) => setTimeout(r, 50)); } throw new Error("no question"); };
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
