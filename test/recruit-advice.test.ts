import { test } from "node:test";
import assert from "node:assert/strict";
import { recommendPair, recommendRecruits } from "../src/pair-advice.ts";
import { practiceEnemies } from "../src/practice.ts";
import { automaticRoster, recruit, recruitPracticeSpecialist } from "../src/roster.ts";
import { pickHelper } from "../src/stages.ts";
import { recommendParty } from "../src/party.ts";
import { chooseJudges } from "../src/battle.ts";
import { applyStarterParty, proposeStarterParty } from "../src/providers.ts";
import type { World } from "../src/types.ts";

function guild(): World {
  return { version: 1, enemies: practiceEnemies(), party: [], battles: [], treasury: { gold: 10, spent: 0 } };
}

test("only missing teachers are suggested until their tactic is learned, in either order", () => {
  for (const [id, pair, first, second] of [
    ["q1", "regression", "nix", "sol"], ["q4", "blueprint", "sable", "bront"], ["q3", "launch", "pollen", "tide"],
  ]) {
    for (const chosen of [first, second]) {
      const w = guild(), q = w.enemies.find(e => e.id === id)!;
      const original = structuredClone(w);
      const advice = recommendRecruits(w, q)!;
      assert.equal(advice.pair, pair);
      assert.deepEqual(advice.missing, [first, second]);
      assert.deepEqual(w, original);
      const other = chosen === first ? second : first;
      recruitPracticeSpecialist(w, chosen);
      assert.deepEqual(recommendRecruits(w, q), { ...advice, missing: [other] });
      assert.equal(recommendPair(w, q), undefined);
      recruitPracticeSpecialist(w, other);
      assert.equal(recommendRecruits(w, q), undefined);
      assert.deepEqual(recommendPair(w, q), { pair, reason: advice.reason });
      assert.deepEqual(w.treasury, original.treasury);
      assert.deepEqual(w.enemies, original.enemies);
    }
  }
});

test("skip impossible, unclear and read-only matches without guessing a substitute", () => {
  const w = guild(), q = w.enemies[0];
  assert.equal(recommendRecruits(w, { ...q, request: "Fix the bug in the data flow" }), undefined);
  assert.equal(recommendRecruits(w, { ...q, needs: "read" }), undefined);
  assert.equal(recommendRecruits(w, { ...q, questions: ["What happens?"] }), undefined);
  assert.equal(recommendRecruits(w, { ...q, name: "メール欄が空", request: "入力欄を直す" })?.reason, "empty");
  const imposter = recruit(w, "Sol", "mock", "cleric");
  assert.equal(recommendRecruits(w, q), undefined);
  imposter.id = "other";
  assert.equal(recommendRecruits(w, q), undefined);
});

test("inviting volunteers changes neither the connected team nor desk and review assignments", () => {
  const w = guild();
  const lead = recruit(w, "Fenn", "codex", "fighter", { tier: 1 });
  const judge = recruit(w, "Vale", "codex", "fighter", { tier: 1 });
  const plan = () => recommendParty(w, w.enemies[0]).members.map(m => [m.id, m.role]);
  const before = plan();
  for (const name of ["nix", "sol"]) recruitPracticeSpecialist(w, name);
  assert.equal(pickHelper(w, ["mage", "cleric"]), lead);
  assert.equal(pickHelper(w, ["thief"], new Set([lead.id])), judge);
  assert.deepEqual(automaticRoster(w), [lead, judge]);
  assert.deepEqual(chooseJudges(w, [lead], { kind: "auto" }), [judge]);
  assert.deepEqual(plan(), before);
  recruit(w, "Old", "mock", "mage", { tier: 2 });
  assert.deepEqual(plan(), before);
  assert.deepEqual(before.map(m => m[1]), ["lead", "judge"]);
});

test("a demo starter stays simulated, including automatic roles in older mixed saves", () => {
  const w = guild();
  w.practice = true;
  const mock = proposeStarterParty([]);
  applyStarterParty(w, mock);
  const before = structuredClone(w);
  const first = mock.heroes[0];
  assert.deepEqual(applyStarterParty(w, { ...mock, practice: false, heroes: [{ ...first, adapter: "codex" }] }), []);
  assert.deepEqual(w, before);
  const outside = recruit(w, "Outside", "codex", "mage", { tier: 2 });
  assert.ok(!automaticRoster(w).includes(outside));
  assert.equal(pickHelper(w, ["mage"])?.adapter, "mock");
  assert.ok(!chooseJudges(w, [w.party[0]], { kind: "auto" }).includes(outside));
});
