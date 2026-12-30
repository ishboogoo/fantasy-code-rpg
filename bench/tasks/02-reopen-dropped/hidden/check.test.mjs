import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { enemyState } from "../src/enemies.ts";
const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const quest = (id, extra = {}) => ({ id, name: "Slime", kind: "slime", level: 1, description: "", status: "lurking", budget: { gold: 1 }, approved: true,
  criteria: [{ id: "ok", description: "passes", check: "true", met: false }], ...extra });
const guild = (...q) => { const dir = mkdtempSync(join(tmpdir(), "chk-")); const s = new Store(dir); s.init(); const w = s.load(); w.enemies.push(...q); s.save(w); return dir; };
const run = (dir, ...a) => execFileSync(process.execPath, [cli, ...a], { cwd: dir, encoding: "utf8" });
const first = (dir) => new Store(dir).load().enemies[0];
const lost = (n) => ({ id: "b" + n, enemyId: "q1", party: [], costGold: 0, costMp: 0, turns: 1, review: "undone",
  verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" });
test("core: dropping then closing as done reads as defeated after a reload", () => {
  const dir = guild(quest("q1"));
  run(dir, "close", "q1", "--drop"); assert.equal(first(dir).status, "escaped");
  run(dir, "close", "q1"); run(dir, "enemies");
  assert.equal(first(dir).status, "defeated");
});
test("core: a dropped quest still reads as escaped", () => { const dir = guild(quest("q1")); run(dir, "close", "q1", "--drop"); run(dir, "enemies"); assert.equal(first(dir).status, "escaped"); });
test("core: the browser does the same", async () => {
  const dir = guild(quest("q1")); const server = await startPlay(dir, 0);
  const token = new URL(server.url).searchParams.get("t"), base = server.url.split("?")[0];
  const cmd = async (b) => (await fetch(`${base}api/cmd`, { method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify(b) })).json();
  try {
    assert.equal((await cmd({ cmd: "closeQuest", id: "q1", how: "drop" })).ok, true);
    assert.equal((await cmd({ cmd: "closeQuest", id: "q1", how: "done" })).ok, true);
    assert.equal(first(dir).status, "defeated");
  } finally { server.close(); }
});
test("edge: closing as done, then dropping, reads as escaped", () => { const dir = guild(quest("q1")); run(dir, "close", "q1"); run(dir, "close", "q1", "--drop"); run(dir, "enemies"); assert.equal(first(dir).status, "escaped"); });
test("edge: a quest that escaped after three losses can be closed as done", () => {
  const q = quest("q1", { status: "escaped", closed: "done" });
  assert.equal(enemyState({ version: 1, party: [], enemies: [q], treasury: { gold: 1, spent: 0 }, battles: [lost(1), lost(2), lost(3)] }, q), "defeated");
});
