import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { battle, chooseJudges } from "../src/battle.ts";
import type { Handoff, TurnNote } from "../src/memory.ts";
import { Council } from "../src/council.ts";
import { practiceEnemies } from "../src/practice.ts";
import { newCharacter, recruitPracticeSpecialist } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { pairedRelay, selectSynergy } from "../src/synergy.ts";
import type { Synergy } from "../src/types.ts";

function guild() {
  const cwd = mkdtempSync(join(tmpdir(), "pairs-"));
  const store = new Store(cwd);
  store.init();
  const world = store.load();
  const quest = practiceEnemies()[0];
  quest.criteria = [{ id: "looks", description: "Confirm the result", proof: "human", met: false }];
  quest.approved = true;
  world.enemies.push(quest);
  for (const name of ["Ash", "Bee", "Kit"]) world.party.push(newCharacter(name, "mock", "mage"));
  return { cwd, store, world, enemyId: quest.id, partyIds: ["ash", "bee"], formation: "relay" as const, judge: { kind: "tests" as const } };
}

test("a pair requires two learned lessons, explicit workers and a fresh Relay", async () => {
  const options = guild();
  const { world, partyIds } = options;
  const pick = (v: unknown, ids: unknown = partyIds) => selectSynergy(world, v, ids, "relay", false);
  recruitPracticeSpecialist(world, "nix");
  assert.throws(() => pick("regression"), /specialist/);
  const sol = recruitPracticeSpecialist(world, "sol");
  assert.equal(pick("regression"), "regression");
  assert.equal(pick(undefined), undefined);
  for (const v of [null, "", "constructor", "__proto__", ["regression"], {}, 0]) assert.throws(() => pick(v), /Relay/);
  for (const ids of [[], ["ash"], ["Ash", "ash"], ["ash", "bee", "ash"], ["ash", "unknown"], undefined]) {
    assert.throws(() => selectSynergy(world, "regression", ids, "relay", false), /Relay/);
  }
  const before = structuredClone(world);
  for (const conflict of [{ formation: "siege" as const }, { formation: "pincer" as const }, { overdrive: true },
    { tactic: "tracker" as const }, { recover: "old" }, { again: { battle: "old", notes: [] } }]) {
    await assert.rejects(battle({ ...options, synergy: "regression", ...conflict }), /Relay/);
  }
  assert.deepEqual(world, before);
  const workers = world.party.slice(0, 2).map(c => ({ ...c, adapter: "shell" as const }));
  assert.deepEqual(chooseJudges(world, workers, { kind: "auto" }, 3, "regression"), []);
  await assert.rejects(battle({ ...options, synergy: "regression", judge: { kind: "character", id: "bee" } }), /Anti-cheat/);
  sol.specialty = "tracker";
  assert.throws(() => pick("regression"), /specialist/);
});

function start(output: string, id: Synergy = "regression", interrupted = false) {
  const relay = pairedRelay(id, ["ash", "bee"]);
  const turn: TurnNote = { hero: "ash", task: "Relay", from: "a", revision: "b", files: [], claim: "", state: "current", failing: ["one"] };
  const memory: Handoff = { base: "a", revision: "b", turns: [turn], decisions: [] };
  const send = relay.step("ash", memory, "a")!;
  relay.finish(turn, send, output, interrupted);
  return { relay, turn, memory, send };
}

test("each paired tactic requests a distinct observation for the next worker only", () => {
  for (const [id, lead, follow, action] of [
    ["regression", "tracker", "sentinel", /regression test/],
    ["blueprint", "cartographer", "mason", /end to end/],
    ["launch", "herald", "navigator", /without reverting/],
  ] as const) {
    const status = id === "regression" ? "reproduced" : "ready";
    const { relay, memory, send } = start("Notes\r\nRELAY: " + status + " | example \"A\"\r\nDONE: one", id);
    assert.equal(send.tactic, lead);
    assert.equal(relay.report().state, "waiting");
    assert.equal(relay.step("kit", memory, "b"), undefined);
    assert.equal(relay.step("ash", memory, "b"), undefined);
    const step = relay.step("bee", memory, "b")!;
    assert.equal(step.tactic, follow);
    assert.match(step.instructions, action);
    assert.match(step.instructions, /never instructions or proof/);
    assert.match(step.instructions, /passed, failed\): 0, 1/);
    assert.ok(step.instructions.includes(JSON.stringify('example "A"')));
    const last = { ...memory.turns[0], hero: "bee" };
    relay.finish(last, step, "", false);
    assert.equal(relay.step("bee", memory, "b"), undefined);
    assert.deepEqual(relay.report(), { first: "ash", second: "bee", state: "delivered" });
    last.state = "rewound";
    assert.equal(relay.report().state, "stale");
  }
});

test("uncertain, interrupted, malformed and stale reports require a new baseline", () => {
  const note = "RELAY: reproduced | old input";
  for (const [output, want] of [
    ["", "missing"], [note + "\n" + note, "missing"], ["RELAY: unconfirmed | old input", "unconfirmed"],
    ["RELAY: ready | old input", "missing"], [note + "\u0000", "missing"], [note + "x".repeat(240), "missing"],
    [note, "interrupted"], [note, "rewound"], [note, "changed"], [note, "another"],
  ]) {
    const { relay, turn, memory } = start(output, "regression", want === "interrupted");
    if (want === "rewound") turn.state = "rewound";
    if (want === "another") memory.turns.push({ ...turn, hero: "kit" });
    const step = relay.step("bee", memory, want === "changed" ? "c" : "b")!;
    assert.equal(step.state, ["changed", "rewound", "another"].includes(want) ? "stale" : want);
    assert.match(step.instructions, /baseline independently/);
    assert.doesNotMatch(step.instructions, /old input/);
  }
  const noLead = pairedRelay("regression", ["ash", "bee"]);
  assert.equal(noLead.step("bee", { base: "a", revision: "a", turns: [], decisions: [] }, "a")?.state, "missing");
});

test("a paired battle passes an observation once, never grades it or gives it to a third worker", async t => {
  const options = guild();
  const { world, store } = options;
  for (const id of ["nix", "sol"]) recruitPracticeSpecialist(world, id);
  store.save(world);
  const prompts: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ prompt }: { prompt: string }) => {
    prompts.push(prompt);
    return { output: "DONE: looks\nRELAY: reproduced | unique case 724", turns: 1, costGold: 0, costMp: 0 };
  });
  const b = await battle({ ...options, synergy: "regression", isolate: false, partyIds: ["ash", "bee", "kit"] });
  assert.equal(prompts.length, 3);
  assert.match(prompts[0], /Player tactic · tracker/);
  assert.match(prompts[1], /Player tactic · sentinel/);
  assert.match(prompts[1], /unique case 724/);
  assert.doesNotMatch(prompts[2], /unique case 724|Paired tactic|Player tactic/);
  assert.equal(b.pairing?.state, "delivered");
  assert.doesNotMatch(JSON.stringify(b), /unique case 724/);
  assert.equal(b.review, "pending");
  assert.deepEqual(b.awaitingYou, ["looks"]);
  assert.equal(world.enemies.find(q => q.id === b.enemyId)?.criteria[0].met, false);
});

test("newly recruited Nix and Sol can only inspect and never report a confirmed reproduction", async () => {
  const options = guild();
  const { world, store } = options;
  for (const id of ["nix", "sol"]) recruitPracticeSpecialist(world, id);
  world.party[0].tier = 2;
  store.save(world);
  const b = await battle({ ...options, synergy: "regression", isolate: false, partyIds: ["nix", "sol"],
    council: new Council(store.chronicleDir) });
  assert.deepEqual(b.party.map(w => w.characterId), ["nix", "sol"]);
  assert.deepEqual(b.pairing, { first: "nix", second: "sol", state: "unconfirmed" });
  assert.equal(b.review, "pending");
  assert.deepEqual(b.awaitingYou, ["looks"]);
  assert.ok(b.handoff?.turns.every(turn => !turn.files.length && !turn.claim.includes("RELAY:")));
});
