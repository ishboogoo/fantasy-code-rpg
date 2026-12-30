import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS } from "../src/adapters/index.ts";
import { battle, keepBattle, undoBattle } from "../src/battle.ts";
import { newCharacter } from "../src/roster.ts";
import { xpToNext } from "../src/rules.ts";
import { Store } from "../src/store.ts";
import { reviewGoal, vaultView } from "../src/vault.ts";
import { passCheck } from "./support/checks.ts";

function guild(t: TestContext, victories: number, level = 8) {
  const cwd = mkdtempSync(join(tmpdir(), "guild-promotions-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 6 }));
  const store = new Store(cwd);
  store.init();
  const w = store.load();
  const hero = newCharacter("Vale", "mock", "fighter", {
    tier: 1, level, xp: level === 7 ? xpToNext(7) - 100 : 0,
    records: { fighter: { successes: victories, failures: 0, battles: victories } },
  });
  w.party.push(hero);
  t.mock.method(ADAPTERS.mock, "run", async () => ({ output: "Done", costGold: 0, costMp: 0, turns: 1 }));
  async function fight(id: string, human = true, questLevel = 1) {
    w.enemies.push({
      id, name: id, kind: "golem", level: questLevel, description: "Try it", status: "lurking", approved: true,
      budget: { gold: 1, maxTurns: 1 }, criteria: [{
        id: "works", description: "It works", met: false, proof: human ? "human" : "command", check: human ? undefined : passCheck,
      }],
    });
    store.save(w);
    const b = await battle({ world: w, cwd, store, enemyId: id, partyIds: [hero.id], judge: { kind: "tests" }, isolate: false });
    assert.equal(b.verdict.outcome, "victory");
    assert.equal(b.review === "pending", human);
    return b;
  }
  async function keep(id: string) {
    const view = await vaultView(w, id, cwd);
    const yes = await reviewGoal(w, id, cwd, false, view.key, "works", "yes");
    await keepBattle(w, store, id, cwd, false, undefined, { key: yes.key });
  }
  return { hero, fight, keep, undo: (id: string) => undoBattle(w, store, id, cwd) };
}

test("keeping the later win first cannot borrow trust from a draft the player rejects", async t => {
  const { hero, fight, keep, undo } = guild(t, 13);
  const one = await fight("first"), two = await fight("second");
  await keep(two.id);
  assert.equal(hero.tier, 1);
  assert.deepEqual(two.promotions, []);
  await undo(one.id);
  assert.equal(hero.tier, 1);
  assert.deepEqual(hero.records.fighter, { successes: 14, failures: 1, battles: 15 });
});

test("the last confirmed win earns the promotion even if it was fought first", async t => {
  const { hero, fight, keep } = guild(t, 13);
  const early = await fight("early"), late = await fight("late");
  await keep(late.id);
  assert.equal(hero.tier, 1);
  await keep(early.id);
  assert.equal(hero.tier, 2);
  assert.deepEqual(early.promotions, [hero.id]);
  assert.deepEqual(late.promotions, []);
  assert.deepEqual(hero.records.fighter, { successes: 15, failures: 0, battles: 15 });
});

test("an immediate result cannot use a pending win, but enough settled results can promote", async t => {
  const { hero, fight, keep } = guild(t, 13);
  const draft = await fight("waiting");
  assert.deepEqual((await fight("checked", false)).promotions, []);
  assert.equal(hero.tier, 1);
  assert.deepEqual((await fight("another", false)).promotions, [hero.id]);
  await keep(draft.id);
  assert.deepEqual(draft.promotions, []);
  assert.equal(hero.tier, 2);
});

test("the reliability threshold also requires settled successes after the battle minimum", async t => {
  const { hero, fight, keep } = guild(t, 17);
  hero.records.fighter = { successes: 17, failures: 2, battles: 19 };
  const draft = await fight("waiting");
  // 18 successes out of 20 are just below the threshold. 19 out of 21 qualify.
  await fight("checked", false);
  assert.equal(hero.tier, 1);
  await keep(draft.id);
  assert.equal(hero.tier, 2);
});

test("pending XP cannot supply the level required for promotion", async t => {
  const { hero, fight, keep } = guild(t, 14, 7);
  const large = await fight("large", true, 10);
  assert.ok(large.xpAwarded[hero.id] >= 100);
  assert.equal(hero.level, 8);
  const small = await fight("small");
  assert.ok(small.xpAwarded[hero.id] < 100);
  await keep(small.id);
  assert.equal(hero.tier, 1);
  await keep(large.id);
  assert.deepEqual(large.promotions, [hero.id]);
  assert.equal(hero.tier, 2);
});

test("undoing the last pending result cannot grant a tier or lend its XP to the next fight", async t => {
  const { hero, fight, undo } = guild(t, 15, 7);
  const draft = await fight("level", true, 10);
  assert.equal(hero.level, 8);
  await undo(draft.id);
  assert.equal(hero.tier, 1);
  assert.deepEqual(hero.records.fighter, { successes: 15, failures: 1, battles: 16 });
  assert.deepEqual((await fight("short", false)).promotions, []);
  assert.equal(hero.tier, 1);
  assert.deepEqual((await fight("earned", false, 10)).promotions, [hero.id]);
  assert.equal(hero.tier, 2);
});
