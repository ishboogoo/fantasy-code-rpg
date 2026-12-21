import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GRIND_WINDOW_MS, canPromote, gainXp, grindFactor, grindXp, performance, permissionsFor, reliability, settleTier, trialFor, xpAward, xpToNext,
} from "../src/rules.ts";
import type { BattleReport, Character, Enemy } from "../src/types.ts";

function char(over: Partial<Character> = {}): Character {
  return { id: "t", name: "T", adapter: "mock", job: "fighter", tier: 0, level: 1, xp: 0, totalXp: 0,
    records: {}, status: [], recruitedAt: "", ...over };
}
const orc: Enemy = { id: "o", name: "Orc", kind: "orc", level: 4, description: "", status: "lurking",
  criteria: [{ id: "a", description: "", met: false }, { id: "b", description: "", met: false }], budget: { gold: 1 } };

test("level curve grows superlinearly", () => {
  assert.equal(xpToNext(1), 50);
  assert.ok(xpToNext(10) > 10 * xpToNext(1));
});

test("gainXp rolls over multiple levels", () => {
  const c = char();
  assert.equal(gainXp(c, 50 + xpToNext(2) + 1), 2);
  assert.equal(c.level, 3);
  assert.equal(c.xp, 1);
});

test("reliability rewards track record, not luck", () => {
  const lucky = reliability({ successes: 3, failures: 0, battles: 3 });
  const proven = reliability({ successes: 58, failures: 2, battles: 60 });
  assert.ok(proven > lucky, `${proven} should beat ${lucky}`);
  assert.equal(reliability(undefined), 0);
});

test("critical failure costs three trials", () => {
  assert.deepEqual(trialFor("critical", 1), { s: 0, f: 3 });
  assert.deepEqual(trialFor("retreat", 0.5), { s: 0.5, f: 0.5 });
});

test("type advantage boosts XP and critical gives none", () => {
  const perf = 1;
  assert.ok(xpAward(orc, "fighter", perf, 1, "victory") > xpAward(orc, "bard", perf, 1, "victory"));
  assert.equal(xpAward(orc, "fighter", perf, 1, "critical"), 0);
  assert.equal(xpAward(orc, "fighter", perf, 1, "defeat"), 0, "a fast, cheap defeat earns nothing");
});

test("performance rewards coming in under budget", () => {
  const verdict = { outcome: "victory" as const, correctness: 1, quality: 1, notes: "", judgedBy: "tests" };
  const cheap = performance({ verdict, cost: 0.1, budget: 1, turns: 1, maxTurns: 10 });
  const pricey = performance({ verdict, cost: 0.9, budget: 1, turns: 1, maxTurns: 10 });
  assert.ok(cheap > pricey);
});

test("promotion needs level AND reliability AND battles", () => {
  const c = char({ level: 3, records: { fighter: { successes: 4, failures: 0, battles: 4 } } });
  assert.equal(canPromote(c), false, "4 battles is not enough");
  c.records.fighter = { successes: 12, failures: 0, battles: 12 };
  assert.equal(canPromote(c), true);
  assert.equal(settleTier(c), "promoted");
  assert.equal(c.tier, 1);
});

test("unreliable characters get cursed and lose permissions", () => {
  const c = char({ tier: 2, level: 10, records: { fighter: { successes: 10, failures: 15, battles: 25 } } });
  assert.equal(permissionsFor(c.tier).exec, true);
  assert.equal(settleTier(c), "cursed");
  assert.equal(c.tier, 1);
  assert.equal(permissionsFor(c.tier).exec, false);
  assert.ok(c.status.includes("cursed"));
});

test("tier ladder unlocks permissions in order", () => {
  const order = ["write", "exec", "network", "merge"] as const;
  order.forEach((perm, i) => {
    assert.equal(permissionsFor(i as 0)[perm], false, `${perm} locked at T${i}`);
    assert.equal(permissionsFor((i + 1) as 1)[perm], true, `${perm} unlocked at T${i + 1}`);
  });
});

// ---------- Grinding ----------

const slime: Enemy = { id: "s", name: "Slime", kind: "slime", questType: "maintain", level: 1, description: "", status: "lurking", criteria: [], budget: {} };

function slimeWin(over: Partial<BattleReport> = {}): BattleReport {
  return { id: "b1", enemyId: slime.id, kind: "slime", questType: "maintain",
    party: [{ characterId: "t", share: 1 }], costGold: 0, costMp: 0, turns: 1,
    verdict: { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: new Date().toISOString(), ...over };
}

test("repeat Slime wins pay half, then a quarter, within a day", () => {
  assert.equal(grindFactor("t", slime, []), 1);
  assert.equal(grindFactor("t", slime, [slimeWin()]), 0.5);
  assert.equal(grindFactor("t", slime, [slimeWin(), slimeWin({ id: "b2" })]), 0.25);
});

test("grinding only counts this hero's recent Slime wins of the same type", () => {
  const old = new Date(Date.now() - GRIND_WINDOW_MS - 1).toISOString();
  const defeat = { outcome: "defeat" as const, correctness: 0, quality: 0, notes: "", judgedBy: "tests" };
  assert.equal(grindFactor("t", { ...slime, kind: "goblin" }, [slimeWin({ kind: "goblin" })]), 1, "bigger prey never grinds");
  assert.equal(grindFactor("t", slime, [slimeWin({ questType: "fix" })]), 1, "a different quest type pays full");
  assert.equal(grindFactor("t", slime, [slimeWin({ party: [{ characterId: "u", share: 1 }] })]), 1, "another hero's win doesn't count");
  assert.equal(grindFactor("t", slime, [slimeWin({ at: old })]), 1, "wins outside the window don't count");
  assert.equal(grindFactor("t", slime, [slimeWin({ verdict: defeat })]), 1, "defeats don't count");
  assert.equal(grindFactor("t", slime, [slimeWin({ kind: undefined })]), 1, "old reports without a monster kind don't count");
  assert.equal(grindFactor("t", { ...slime, questType: undefined }, [slimeWin({ questType: undefined })]), 0.5, "untyped Slimes grind against untyped wins");
});

test("grinded XP keeps 1 on a win and 0 on nothing", () => {
  assert.equal(grindXp(100, 1), 100);
  assert.equal(grindXp(100, 0.25), 25);
  assert.equal(grindXp(3, 0.25), 1, "a fraction that rounds up still stays at least 1");
  assert.equal(grindXp(0, 0.25), 0, "defeats and criticals still pay nothing");
});

test("a victory whose XP would round to 0 still pays 1", () => {
  // 1 × ¼ is 0.25, which rounds to 0. The floor keeps the victory at 1 XP.
  assert.equal(Math.round(1 * 0.25), 0);
  assert.equal(grindXp(1, 0.25), 1);
  const tiny = xpAward(slime, "fighter", 0.05, 1, "victory");
  assert.ok(tiny >= 1, "even a thin victory starts with some XP");
  const repeats = Array.from({ length: 8 }, (_, i) => slimeWin({ id: `b${i}` }));
  const factor = grindFactor("t", slime, repeats);
  assert.equal(Math.round(tiny * factor), 0, "eight repeats would round this award away");
  assert.equal(grindXp(tiny, factor), 1);
});
