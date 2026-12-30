import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { battle } from "../src/battle.ts";
import { Council } from "../src/council.ts";
import { newCharacter } from "../src/roster.ts";
import { request } from "../src/stages.ts";
import { Store } from "../src/store.ts";
import { failCheck, passCheck } from "./support/checks.ts";

async function fromClerk(t: TestContext, conditions: { id?: string; description: string; check?: string; proof?: string }[]) {
  const cwd = mkdtempSync(join(tmpdir(), "guild-ids-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true, maxRetries: 5 }));
  const store = new Store(cwd);
  store.init();
  const world = store.load();
  world.party.push(newCharacter("Clerk", "mock", "bard"), newCharacter("Builder", "mock", "fighter", { adapterConfig: { skill: "1" } }));
  t.mock.method(ADAPTERS.mock, "run", async () => ({
    output: JSON.stringify({ conditions }), turns: 1, costGold: 0, costMp: 0,
  }), { times: 1 });
  const { quest } = await request(world, store, new Council(store.chronicleDir), "Build the two widgets", cwd);
  return { world, store, quest, cwd };
}

test("a passing check cannot prove a second condition with the same normalized ID", async (t) => {
  const { world, store, quest, cwd } = await fromClerk(t, [
    { id: "widget A", description: "Widget A is present", check: passCheck },
    { id: "widget-a", description: "Widget B is present", check: failCheck },
  ]);
  assert.deepEqual(quest.criteria.map(k => k.check), [passCheck, failCheck]);
  const report = await battle({ world, store, enemyId: quest.id, partyIds: ["builder"], judge: { kind: "tests" }, cwd });
  assert.equal(report.verdict.outcome, "retreat");
  assert.equal(report.verdict.correctness, 0.5);
  assert.deepEqual(quest.criteria.map(k => k.met), [true, false]);
  assert.deepEqual(report.handoff?.passing, ["widget-a"]);
  assert.deepEqual(report.handoff?.failing, ["widget-a-2"]);
});

test("Clerk IDs reserve existing suffixes and stay unique after truncation and fallback", async (t) => {
  const prefix = "x".repeat(22);
  const ids = [prefix + "ab1", prefix + "ab2", prefix + "-2", prefix + "cd1", prefix + "cd2", "c7", "番号", "Human Review"];
  const { quest } = await fromClerk(t, ids.map((id, i) => ({ id, description: "Requirement " + i, proof: "human" })));
  assert.deepEqual(quest.criteria.map(k => k.id), [
    prefix + "ab", prefix + "-3", prefix + "-2", prefix + "cd", prefix + "-4", "c7", "c7-2", "human-review",
  ]);
  assert(quest.criteria.every(k => k.id.length <= 24 && k.proof === "human" && !k.met));
});
