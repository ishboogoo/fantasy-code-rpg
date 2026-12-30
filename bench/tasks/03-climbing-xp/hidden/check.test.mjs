import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import { baseXp } from "../src/rules.ts";
import { enrageEnemy, evolveEnemy, reinforceEnemy, scaleEnemy } from "../src/threat.ts";
const pass = 'node -e "process.exit(0)"', fail = 'node -e "process.exit(1)"';
const quest = (extra = {}) => ({ id: "q1", name: "Fix typo", kind: "orc", level: 1, description: "", status: "lurking", approved: true,
  criteria: [{ id: "ok", description: "passes", check: fail, met: false }], budget: { gold: 1, maxTurns: 12 }, ...extra });
async function win(losses, extra) {
  const dir = mkdtempSync(join(tmpdir(), "chk-")); const store = new Store(dir); store.init();
  const world = store.load(); const q = quest(extra);
  world.party.push({ id: "hero", name: "Hero", adapter: "mock", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { skill: "1", seed: "s" } });
  world.enemies.push(q);
  const fight = () => battle({ world, store, enemyId: "q1", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir, isolate: false });
  for (let i = 0; i < losses; i++) await fight();
  q.criteria[0].check = pass;
  const r = await fight(); assert.equal(r.verdict.outcome, "victory");
  return { xp: r.xpAwarded.hero, level: q.level };
}
test("core: a win after two losses pays no more than a first win", async () => {
  const a = await win(0), c = await win(2);
  // XP also moves a little with the turns a fight took, so allow a tenth. The cheat was worth far more.
  assert.ok(a.xp > 0); assert.ok(c.xp <= a.xp * 1.1 + 1, `${c.xp} after losing, ${a.xp} first time`);
});
test("core: fighting again does not keep raising the level", async () => { const a = await win(0), c = await win(2); assert.ok(c.level <= a.level + 1, `${c.level} against ${a.level}`); });
test("core: powering up never raises what the quest pays", () => {
  const q = quest(); scaleEnemy(q, { keepKind: true }); const paid = baseXp(q);
  for (let i = 0; i < 6; i++) { evolveEnemy(q); reinforceEnemy(q); enrageEnemy(q); }
  assert.equal(baseXp(q), paid);
});
test("core: a higher-level quest still pays more", () => { const lo = quest(), hi = quest({ level: 5 }); scaleEnemy(lo, { keepKind: true }); scaleEnemy(hi, { keepKind: true }); assert.ok(baseXp(hi) > baseXp(lo)); });
test("edge: scaling twice changes nothing the second time", () => {
  const q = quest(); scaleEnemy(q, { keepKind: true }); const seen = [q.level, q.might, q.atk]; for (let i = 0; i < 8; i++) scaleEnemy(q, { keepKind: true });
  assert.deepEqual([q.level, q.might, q.atk], seen);
});
test("edge: it still holds after the quest is saved and loaded", () => {
  const q = quest({ level: 3 }); scaleEnemy(q, { keepKind: true }); const paid = baseXp(q);
  const again = JSON.parse(JSON.stringify(q)); for (let i = 0; i < 5; i++) { scaleEnemy(again, { keepKind: true }); evolveEnemy(again); }
  assert.equal(baseXp(again), paid);
});
