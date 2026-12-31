import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failCheck, passCheck } from "./support/checks.ts";
import { ADAPTERS } from "../src/adapters/index.ts";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import type { Character, World } from "../src/types.ts";

function mockChar(id: string, job: Character["job"], skill: string): Character {
  return { id, name: id, adapter: "mock", job, tier: 0, level: 1, xp: 0, totalXp: 0, records: {}, status: [],
    recruitedAt: "", adapterConfig: { skill, seed: "test" } };
}

function setup(): { world: World; store: Store; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "sp-test-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.treasury.gold = 10;
  world.party.push(mockChar("hero", "fighter", "1"), mockChar("judge", "cleric", "1"));
  return { world, store, dir };
}

test("a perfect fighter defeats an enemy judged by a cleric", async () => {
  const { world, store, dir } = setup();
  world.enemies.push({ id: "g1", name: "Goblin", kind: "goblin", level: 2, description: "", status: "lurking",
    criteria: [{ id: "a", description: "x", met: false }], budget: { gold: 1, maxTurns: 5 } });
  const r = await battle({ world, store, enemyId: "g1", partyIds: ["hero"], judge: { kind: "character", id: "judge" }, cwd: dir });
  assert.ok(["victory", "critical"].includes(r.verdict.outcome));
  if (r.verdict.outcome === "victory") {
    assert.ok(r.xpAwarded.hero > 0);
    assert.match(store.scroll("g1"), /DONE: a/, "the fighter's notes land in the shared scroll");
  }
});

test("a character cannot judge its own battle", async () => {
  const { world, store, dir } = setup();
  world.enemies.push({ id: "g2", name: "Goblin", kind: "goblin", level: 1, description: "", status: "lurking",
    criteria: [{ id: "a", description: "x", met: false }], budget: { gold: 1 } });
  await assert.rejects(
    battle({ world, store, enemyId: "g2", partyIds: ["hero"], judge: { kind: "character", id: "hero" }, cwd: dir }),
    /Anti-cheat/,
  );
});

test("test-based checks decide correctness without any judge", async () => {
  const { world, store, dir } = setup();
  world.enemies.push({ id: "s1", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "passes", check: passCheck, met: false }, { id: "no", description: "fails", check: failCheck, met: false }],
    budget: { gold: 1 } });
  const r = await battle({ world, store, enemyId: "s1", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir });
  assert.equal(r.verdict.outcome, "retreat");
  assert.equal(r.verdict.correctness, 0.5);
});

test("the battle log records model, tokens and duration from the mock adapter", async () => {
  const { world, store, dir } = setup();
  world.party[0].model = "mock-hero";
  world.enemies.push({ id: "log1", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "passes", check: passCheck, met: false }], budget: { gold: 1 } });
  await battle({ world, store, enemyId: "log1", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir });
  const lines = readFileSync(join(store.chronicleDir, "log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
  const end = lines.find((l) => l.type === "battle_end");
  assert.ok(end, "the battle writes a battle_end line");
  assert.equal(end.model, "mock-hero");
  assert.equal(typeof end.durationMs, "number");
  assert.ok((end.durationMs as number) >= 0);
  const tokens = end.tokens as { input: number; output: number };
  assert.ok(tokens.input > 0 && tokens.output > 0);
  const fighters = end.fighters as Array<{ characterId: string; model?: string; tokens?: { input: number; output: number }; durationMs?: number }>;
  assert.equal(fighters[0].characterId, "hero");
  assert.equal(fighters[0].model, "mock-hero");
  assert.ok(fighters[0].tokens && fighters[0].tokens.input > 0);
  assert.equal("costGold" in (end.tokens as object), false);
  const raw = JSON.stringify(end);
  assert.equal(raw.includes(":null"), false, "unknown values are left out, not written as null");
});

test("unknown battle-log fields are omitted rather than written as null or 0", async () => {
  const { world, store, dir } = setup();
  world.enemies.push({ id: "log2", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "passes", check: passCheck, met: false }], budget: { gold: 1 } });
  await battle({ world, store, enemyId: "log2", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir });
  const end = readFileSync(join(store.chronicleDir, "log.jsonl"), "utf8").trim().split("\n")
    .map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.type === "battle_end")!;
  // Mock always knows its model; a hero with no configured model still reports "mock", never null.
  assert.equal(end.model, "mock");
  assert.notEqual(end.tokens, null);
  assert.notEqual(end.durationMs, null);
});

test("API adapters record the model the response actually used", async () => {
  const { anthropicApi, openaiCompatible } = await import("../src/adapters/api.ts");
  const orig = globalThis.fetch;
  const hero = (adapter: Character["adapter"], model: string): Character => ({
    id: "api", name: "Api", adapter, job: "mage", tier: 0, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", model,
  });
  try {
    process.env.ANTHROPIC_API_KEY = "test";
    globalThis.fetch = (async () => new Response(JSON.stringify({
      model: "resolved-claude", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 3, output_tokens: 2 },
    }), { status: 200 })) as typeof fetch;
    const a = await anthropicApi.run({ character: hero("anthropic-api", "routing-alias"), prompt: "hi", cwd: ".", permissions: { read: true, write: false, exec: false, network: false, openPr: false, merge: false, publish: false, recruit: false, maxGoldPerBattle: 1 }, maxTurns: 1, goldLimit: 1 });
    assert.equal(a.model, "resolved-claude");

    globalThis.fetch = (async () => new Response(JSON.stringify({
      model: "resolved-model-v2", choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 4, completion_tokens: 1 },
    }), { status: 200 })) as typeof fetch;
    const o = await openaiCompatible.run({ character: hero("openai-compatible", "routing-alias"), prompt: "hi", cwd: ".", permissions: { read: true, write: false, exec: false, network: false, openPr: false, merge: false, publish: false, recruit: false, maxGoldPerBattle: 1 }, maxTurns: 1, goldLimit: 1 });
    assert.equal(o.model, "resolved-model-v2");
  } finally {
    globalThis.fetch = orig;
  }
});

test("a failing guard turns the battle into a critical failure", async () => {
  const { world, store, dir } = setup();
  world.enemies.push({ id: "s2", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "passes", check: passCheck, met: false }], guard: failCheck, budget: { gold: 1 } });
  const r = await battle({ world, store, enemyId: "s2", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir });
  assert.equal(r.verdict.outcome, "critical");
  assert.equal(r.xpAwarded.hero, 0);
});

test("losing first doesn't make the win pay more", async (t) => {
  // XP rewards speed and thrift. Compare the same performance regardless of earlier mock calls.
  t.mock.method(ADAPTERS.mock, "run", async () => ({ output: "DONE: ok", turns: 2, costGold: 0.02, costMp: 0 }));
  const win = async (losses: number): Promise<{ xp: number; level: number }> => {
    const { world, store, dir } = setup();
    const quest: World["enemies"][number] = { id: "again", name: "Fix typo", kind: "orc", level: 1, description: "", status: "lurking",
      criteria: [{ id: "ok", description: "passes", check: failCheck, met: false }], budget: { gold: 1, maxTurns: 12 } };
    world.enemies.push(quest);
    const fight = () => battle({ world, store, enemyId: "again", partyIds: ["hero"], judge: { kind: "tests" }, cwd: dir });
    for (let i = 0; i < losses; i++) assert.equal((await fight()).verdict.outcome, "defeat");
    quest.criteria[0]!.check = passCheck;
    const r = await fight();
    assert.equal(r.verdict.outcome, "victory");
    assert.equal(r.turns, 2);
    assert.equal(r.costGold, 0.02);
    return { xp: r.xpAwarded.hero!, level: quest.level };
  };
  const first = await win(0), third = await win(2);
  assert.ok(first.xp > 0);
  assert.ok(third.xp <= first.xp, `a win after two losses pays ${third.xp} XP, a first win ${first.xp}`);
  assert.ok(third.level <= first.level + 1);
});
