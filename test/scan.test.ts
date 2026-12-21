import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { scanScreen } from "../src/render.ts";
import type { Character, World } from "../src/types.ts";

const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const run = (dir: string, ...a: string[]) => execFileSync(process.execPath, [cli, ...a], { cwd: dir, encoding: "utf8" });

function hero(id: string, extra: Partial<Character> = {}): Character {
  return { id, name: id[0].toUpperCase() + id.slice(1), adapter: "mock", job: "fighter", tier: 0, level: 1, xp: 0, totalXp: 0,
    records: { fighter: { successes: 2, failures: 1, battles: 3 } }, status: [], recruitedAt: "", ...extra };
}

test("scan prints the raw counts and what the next promotion needs", () => {
  const world: World = { version: 1, party: [hero("aria", { level: 3, xp: 10, totalXp: 200 })], enemies: [], treasury: { gold: 5, spent: 0 },
    battles: [
      { id: "b1", enemyId: "q1", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1,
        verdict: { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" },
      { id: "b2", enemyId: "q2", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1,
        verdict: { outcome: "retreat", correctness: 0.5, quality: 0.5, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" },
      { id: "b3", enemyId: "q3", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1,
        verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" },
    ] };
  const out = scanScreen(world, "Aria");
  assert.match(out, /SCAN · Aria/);
  assert.match(out, /3 battles · 2 successes · 1 failures · REL /);
  assert.match(out, /3 battles · 1 won · 1 retreat/);
  assert.match(out, /1 defeats · 0 critical/);
  assert.match(out, /fighter \(current\): 3 battles/);
  assert.match(out, /Next promotion: T1 Fighter/);
  assert.match(out, /Lv 3 \(now 3\)/);
  assert.match(out, /5 battles \(now 3\)/);
});

test("scan counts an undone victory as a defeat", () => {
  const world: World = { version: 1, party: [hero("aria")], enemies: [], treasury: { gold: 5, spent: 0 },
    battles: [
      { id: "b1", enemyId: "q1", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1, review: "undone",
        verdict: { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" },
    ] };
  const out = scanScreen(world, "aria");
  assert.match(out, /1 battles · 0 won · 0 retreat/);
  assert.match(out, /1 defeats · 0 critical/);
});

test("scan keeps a critical failure as critical even when the battle was undone", () => {
  const world: World = { version: 1, party: [hero("aria")], enemies: [], treasury: { gold: 5, spent: 0 },
    battles: [
      { id: "b1", enemyId: "q1", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1, review: "undone",
        verdict: { outcome: "critical", correctness: 0, quality: 0, notes: "forbidden", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" },
    ] };
  const out = scanScreen(world, "aria");
  assert.match(out, /1 battles · 0 won · 0 retreat/);
  assert.match(out, /0 defeats · 1 critical/);
});

test("scan of an unknown hero is a friendly error", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-scan-"));
  const store = new Store(dir); store.init();
  const w = store.load();
  w.party.push(hero("aria"));
  store.save(w);
  assert.match(run(dir, "scan", "aria"), /SCAN · Aria/);
  assert.throws(() => run(dir, "scan", "nobody"), /No hero named "nobody"/);
  assert.throws(() => run(dir, "scan"), /Usage: scan <hero>/);
});
