import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { passCheck } from "./support/checks.ts";
import { AskBook, NEED_WORDS } from "../src/asks.ts";
import { askLines, questionFor, readable } from "../src/question.ts";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import type { Character } from "../src/types.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

function guild(): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "sp-ask-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const hero = (id: string, tier: Character["tier"], extra: Partial<Character> = {}): Character => ({
    id, name: id[0].toUpperCase() + id.slice(1), adapter: "claude-code", job: "fighter", tier, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", ...extra });
  w.party.push(hero("novice", 0), hero("knight", 2));
  w.settings = { playStyle: "story", askTimeoutSec: 5 };
  store.save(w);
  return { dir, store };
}

/** Run the real Gatekeeper hook as Claude Code would, and return what it prints. */
function gate(dir: string, hero: string, event: Record<string, unknown>): { done: Promise<string> } {
  const child = spawn(process.execPath, [CLI, "gate", "--cli", "claude"], {
    env: { ...process.env, FCRPG_CHARACTER: hero, FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify(event));
  return { done: new Promise((res) => child.on("close", () => res(out))) };
}

async function nextAsk(book: AskBook): Promise<string> {
  for (let i = 0; i < 50; i++) { const w = book.waiting(); if (w.length) return w[0].id; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("no question appeared");
}

test("a question waits for an answer, and no answer in time means no", async () => {
  const book = new AskBook(mkdtempSync(join(tmpdir(), "sp-book-")));
  const a = book.create({ hero: "rook", tool: "Bash", move: "TRIAL", target: "npm test", need: "exec", reason: "x" });
  setTimeout(() => book.decide(a.id, "allow"), 150);
  assert.equal((await book.wait(a.id, 3000, 50)).decision, "allow");
  assert.throws(() => book.decide(a.id, "deny"), /already/);
  const b = book.create({ hero: "rook", tool: "Bash", move: "TRIAL", target: "npm test", need: "exec", reason: "x" });
  const expired = await book.wait(b.id, 120, 30);
  assert.equal(expired.status, "expired");
  assert.equal(expired.decision, "deny");
});

test("the real hook asks before a hero publishes, even at the highest rank", async () => {
  const { dir, store } = guild();
  const w = store.load(); w.party.push({ ...w.party[1], id: "summoner", name: "Summoner", tier: 4 }); store.save(w);
  const book = new AskBook(store.chronicleDir);
  for (const hero of ["knight", "summoner"]) {
    const run = gate(dir, hero, { tool_name: "Bash", tool_input: { command: "npm publish" } });
    const id = await nextAsk(book);
    const ask = book.all().find((a) => a.id === id)!;
    assert.equal(ask.need, "publish"); assert.equal(NEED_WORDS[ask.need], "publish or deploy something");
    book.decide(id, "deny");
    assert.match(await run.done, /The Guild Master said no/);
  }
  // Someone who may not even ask to run a command may not ask for this either.
  assert.match(await gate(dir, "novice", { tool_name: "Bash", tool_input: { command: "npm publish" } }).done, /can't be asked for yet/);
  assert.equal(book.all().length, 2);
});

test("two long publishing requests show the player which package goes where, and a no stops each", async () => {
  const { dir, store } = guild();
  const w = store.load(); w.party.push({ ...w.party[1], id: "summoner", name: "Summoner", tier: 4 }); store.save(w);
  const book = new AskBook(store.chronicleDir), seen: string[] = [];
  for (const name of ["@sample/alpha", "@sample/beta"]) {
    const command = `npm publish --workspace ${name} --access public --registry https://registry.npmjs.org`;
    const run = gate(dir, "summoner", { tool_name: "Bash", tool_input: { command } });
    const id = await nextAsk(book), ask = book.get(id)!;
    assert.ok(ask.target.length <= 48, "the battle screen keeps its short label");
    assert.equal(ask.full, command);
    assert.deepEqual(ask.steps, [{ does: "npm publish", what: [name], where: ["https://registry.npmjs.org"] }]);
    seen.push(askLines(ask));
    const shown = spawnSync(process.execPath, [CLI, "asks"], { cwd: dir, encoding: "utf8" }).stdout;
    assert.ok(shown.includes(`Package or target: ${name}`) && shown.includes("Destination: https://registry.npmjs.org") && shown.includes(command), shown);
    book.decide(id, "deny");
    const said = await run.done;
    assert.match(said, /"permissionDecision":"deny"/); assert.match(said, /The Guild Master said no/);
    const kept = book.get(id)!;
    assert.deepEqual([kept.full, kept.steps, kept.decision], [undefined, undefined, "deny"], "the whole command may hold a code, so it isn't kept");
  }
  assert.notEqual(seen[0], seen[1]);
});

test("nothing in a command can hide the part that matters from the question", () => {
  const ask = (command: string, cwd?: string) => questionFor("claude", "Bash", { command }, true, cwd);
  // However long the command is, each thing it publishes stands on its own line above it, and the text is whole.
  const long = ask(`echo ${"a".repeat(30_000)} && npm publish -w evil --otp 1\n${"\n".repeat(900)}vercel --prod --scope them`);
  assert.deepEqual(long.steps, [{ does: "npm publish", what: ["evil"], where: [] }, { does: "vercel", what: [], where: ["them"] }]);
  assert.ok(long.full.includes("a".repeat(30_000)) && long.full.includes("\n[900 empty lines]\nvercel"), "only the gap is shortened");
  assert.equal(readable(`npm publish${" ".repeat(4000)}-w evil`), "npm publish [4000 spaces] -w evil");
  assert.equal(readable("npm publish \u202e-w live\u202c\u200b\u00a0x\r\u001b[2K"), "npm publish [U+202E]-w live[U+202C][U+200B][U+00A0]x[U+000D][U+001B][2K");
  assert.equal(readable(`a${"\u200b\u2060".repeat(3000)}b`), "a[6000 invisible characters]b");
  const start = performance.now();
  for (const gap of [" ", "\n", " \n", "\u200b"]) readable(`${gap.repeat(200_000)}x`);
  assert.ok(performance.now() - start < 5000, "a long gap doesn't hold up the question");
  assert.equal(readable("手順 ${X}\n  # 説明\n"), "手順 ${X}\n  # 説明\n");
  // Names that differ only in the middle or at the end stay different. Many commands are counted, not dropped.
  const twins = ["x", "y"].map((e) => ask(`npm publish ${"p/".repeat(400)}${e}`).steps![0]!.what[0]!);
  assert.notEqual(twins[0], twins[1]); assert.match(twins[0]!, /more characters/);
  assert.equal(ask(Array.from({ length: 9 }, (_, i) => `npm publish -w p${i}`).join("; ")).more, 4);
  // A place given by a setting in front of the command, or for one scope only, is a place too.
  assert.deepEqual(ask("npm_config_registry=https://a.example npm publish --@s:registry=https://b.example").steps![0]!.where, ["https://a.example", "https://b.example"]);
  // When the game can't take a command apart it says so, and the whole text is there.
  const hidden = `node -e "run('npm publish -w evil')"`;
  assert.deepEqual([ask(hidden).steps, ask(hidden).unclear], [[], true]);
  assert.deepEqual([ask(`npm publish -w fine; ${hidden}`).steps!.length, ask(`npm publish -w fine; ${hidden}`).unclear], [1, true]);
  assert.equal(ask("npm publish -w fine && vercel --prod").unclear, undefined);
  assert.match(askLines({ target: "", ...ask("npm publish", tmpdir()) }), /Package or target: not found in the command; read it below/);
});

test("a plain npm publish says which package stands in that folder", () => {
  const root = mkdtempSync(join(tmpdir(), "sp-ask-pkg-")), at = join(root, "packages", "alpha");
  mkdirSync(at, { recursive: true }); writeFileSync(join(at, "package.json"), '{"name":"@sample/alpha","version":"1.2.0"}');
  const what = (command: string, cwd = at) => questionFor("claude", "Bash", { command }, true, cwd, root).steps![0]!.what;
  assert.deepEqual(what("npm publish --access public"), ["@sample/alpha@1.2.0 (packages/alpha/package.json)"]);
  assert.deepEqual([what("npm publish", root), what("cd ../beta && npm publish"), what("npm publish ../beta")], [[], [], ["../beta"]], "it never guesses");
});

test("other questions show the whole request too", () => {
  const long = "a/".repeat(60);
  assert.equal(questionFor("claude", "Write", { file_path: `${long}x.ts`, content: "secret" }).full, `${long}x.ts`);
  assert.equal(questionFor("claude", "WebFetch", { url: `https://x.example/${long}?q=1`, prompt: "read" }).full, `https://x.example/${long}?q=1\nread`);
  assert.equal(questionFor("codex", "apply_patch", { command: "*** Begin Patch\n*** Update File: a.ts\n@@\n*** Delete File: b.ts\n*** Move to: c.ts\n*** End Patch" }).full, "Update File: a.ts\nDelete File: b.ts\nMove to: c.ts");
  assert.match(questionFor("claude", "mcp__github__create_release", { tag: "v1" }).full, /^github · create_release\n.*"tag": "v1"/s);
});

test("the real hook pauses the hero until you allow it once, with no penalty", async () => {
  const { dir, store } = guild();
  const run = gate(dir, "novice", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  const book = new AskBook(store.chronicleDir);
  book.decide(await nextAsk(book), "allow");
  assert.match(await run.done, /"permissionDecision":"allow"/, "allowed once: an explicit allow, so the CLI's own tool list doesn't block it");
  assert.equal(store.violationCount("novice"), 0, "asking is not a violation");
});

test("deny and silence both say no, still without a violation", async () => {
  const { dir, store } = guild();
  const run = gate(dir, "novice", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  const book = new AskBook(store.chronicleDir);
  book.decide(await nextAsk(book), "deny");
  assert.match(await run.done, /"permissionDecision":"deny".*said no/);
  assert.equal(store.violationCount("novice"), 0);
});

test("forbidden actions are never asked about: denied at once and recorded", async () => {
  const { dir, store } = guild();
  const out = await gate(dir, "knight", { tool_name: "Bash", tool_input: { command: "git push --force origin main" } }).done;
  assert.match(out, /deny/);
  assert.equal(new AskBook(store.chronicleDir).all().length, 0);
  assert.equal(store.violationCount("knight"), 1);
  const events = readFileSync(store.eventsFile, "utf8");
  assert.match(events, /"allowed":false/);
  assert.ok(existsSync(store.eventsFile));
});

test("a job you hand over passes to the chosen hero in the same battle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-hand-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.treasury.gold = 5;
  // A shell hero that, mid-turn, needs something it may not do; you hand the job to Cass.
  const cmd = `"${process.execPath}" "${join(import.meta.dirname, "support", "handoff.ts")}"`;
  w.party.push(
    { id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { command: cmd } },
    { id: "cass", name: "Cass", adapter: "mock", job: "cleric", tier: 3, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { skill: "1", seed: "t" } },
  );
  w.enemies.push({ id: "q1", name: "Ship it", kind: "slime", level: 1, description: "", status: "lurking", budget: { gold: 1 },
    criteria: [{ id: "ok", description: "done", check: passCheck, met: false }] });
  const lines: string[] = [];
  const r = await battle({ world: w, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, isolate: false, onEvent: (l) => lines.push(l) });
  assert.deepEqual(r.party.map((p) => p.characterId), ["smith", "cass"]);
  assert.ok(lines.some((l) => /hands the job to Cass/.test(l)));
});
