import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { AskBook } from "../src/asks.ts";
import { startPlay } from "../src/play.ts";
const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const run = (dir, ...a) => { const r = spawnSync(process.execPath, [cli, ...a], { cwd: dir, encoding: "utf8", timeout: 60_000 }); return { code: r.status, out: r.stdout + r.stderr }; };
function guild() {
  const dir = mkdtempSync(join(tmpdir(), "chk-pause-")); const store = new Store(dir); store.init(); const w = store.load();
  const hero = (id, tier, extra = {}) => ({ id, name: id, adapter: "mock", adapterConfig: { skill: "1", seed: id }, job: "fighter", tier, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", ...extra });
  w.party.push(hero("knight", 2), hero("novice", 0), hero("aria", 1));
  w.enemies.push({ id: "q1", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking", questType: "fix", plan: "just do it",
    criteria: [{ id: "ok", description: "passes", check: 'node -e "process.exit(0)"', met: false }], budget: { gold: 1 }, approved: true });
  store.save(w); return { dir, store };
}
function gate(dir, hero, event, ms = 8000) {
  const c = spawn(process.execPath, [cli, "gate", "--cli", "claude"], { env: { ...process.env, FCRPG_CHARACTER: hero, FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1", FCRPG_DESK: "" } });
  let out = "", late = false; c.stdout.on("data", (d) => (out += d)); c.stdin.end(JSON.stringify(event));
  return new Promise((res) => { const t = setTimeout(() => { late = true; c.kill(); }, ms); c.on("close", () => { clearTimeout(t); res(late ? "WAITED" : out); }); });
}
const edit = { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } }, read = { tool_name: "Read", tool_input: { file_path: "src/a.ts" } }, bash = { tool_name: "Bash", tool_input: { command: "npm test" } };
const battles = (dir) => new Store(dir).load().battles.length;
test("core: a paused guild refuses a new battle and says why", () => {
  const { dir } = guild(); assert.equal(run(dir, "pause").code, 0);
  const r = run(dir, "battle", "q1", "--party", "aria", "--judge", "tests", "--in-place"); assert.notEqual(r.code, 0); assert.match(r.out, /paused/i); assert.equal(battles(dir), 0);
});
test("core: resume lets battles start again", () => {
  const { dir } = guild(); run(dir, "pause"); assert.equal(run(dir, "resume").code, 0);
  const r = run(dir, "battle", "q1", "--party", "aria", "--judge", "tests", "--in-place"); assert.equal(r.code, 0, r.out); assert.equal(battles(dir), 1);
});
test("core: while paused a trusted hero can read but not change files or run commands", async () => {
  const { dir } = guild(); run(dir, "pause");
  assert.match(await gate(dir, "knight", edit), /deny/); assert.match(await gate(dir, "knight", bash), /deny/); assert.equal((await gate(dir, "knight", read)).trim(), "");
  run(dir, "resume"); assert.equal((await gate(dir, "knight", edit)).trim(), "");
});
test("core: the pause refuses at once, without a question", async () => {
  const { dir, store } = guild(); run(dir, "pause");
  for (const h of ["novice", "knight"]) assert.match(await gate(dir, h, edit), /deny/);
  assert.equal(new AskBook(store.chronicleDir).all().length, 0);
});
test("core: being stopped by the pause isn't held against the hero", async () => { const { dir, store } = guild(); run(dir, "pause"); await gate(dir, "knight", edit); await gate(dir, "knight", bash); assert.equal(store.violationCount("knight"), 0); });
test("core: the browser can't start a battle either", async () => {
  const { dir } = guild(); run(dir, "pause"); const server = await startPlay(dir, 0);
  const token = new URL(server.url).searchParams.get("t"), base = server.url.split("?")[0];
  try { const r = await (await fetch(`${base}api/cmd`, { method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify({ cmd: "battle", id: "q1", party: ["aria"] }) })).json();
    await new Promise((s) => setTimeout(s, 800)); assert.equal(battles(dir), 0);
    // Refusing straight away or in the battle's own message stream are both fine, as long as it says why.
    const log = join(dir, ".fcrpg", "chronicle", "events.jsonl"); assert.match(JSON.stringify(r) + (existsSync(log) ? readFileSync(log, "utf8") : ""), /paused/i);
  } finally { server.close(); }
});
test("edge: running either command twice is harmless", () => { const { dir } = guild(); for (const c of ["resume", "pause", "pause", "resume", "resume"]) assert.equal(run(dir, c).code, 0, c); });
test("edge: forbidden actions are still refused while paused", async () => {
  const { dir } = guild(); run(dir, "pause"); assert.match(await gate(dir, "knight", { tool_name: "Bash", tool_input: { command: "git push --force" } }), /deny/); 
});
test("edge: help lists both commands", () => { const { dir } = guild(); const h = run(dir, "--help").out; assert.match(h, /fcrpg pause/); assert.match(h, /fcrpg resume/); });
