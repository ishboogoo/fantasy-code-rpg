import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CATALOG, achievementsFile, categoryCounts, evaluateAchievements, loadSave, tierCounts,
} from "../src/achievements.ts";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { forgeAndSave } from "../src/forge/index.ts";
import type { BattleReport, Character, Enemy, World } from "../src/types.ts";

function hero(id: string, extra: Partial<Character> = {}): Character {
  return {
    id, name: id, adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0,
    records: {}, status: [], recruitedAt: "2026-01-01T00:00:00.000Z", ...extra,
  };
}

function quest(id: string, extra: Partial<Enemy> = {}): Enemy {
  return {
    id, name: extra.name ?? id, kind: extra.kind ?? "goblin", level: extra.level ?? 2,
    description: extra.description ?? id, criteria: extra.criteria ?? [{ id: "ok", description: "ok", met: true }],
    budget: {}, status: extra.status ?? "defeated", questType: extra.questType, request: extra.request, ...extra,
  };
}

function battle(id: string, enemyId: string, extra: Partial<BattleReport> = {}): BattleReport {
  return {
    id, enemyId, party: extra.party ?? [{ characterId: "aria", share: 1 }],
    costGold: 0, costMp: 0, turns: 1,
    verdict: extra.verdict ?? { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: extra.at ?? "2026-01-02T00:00:00.000Z",
    review: extra.review ?? "kept",
    ...extra,
  };
}

function worldOf( partial: Partial<World> = {}): World {
  return {
    version: 1,
    settings: { playStyle: "story", knowledge: "adventurer" },
    party: [],
    enemies: [],
    treasury: { gold: 5, spent: 0 },
    battles: [],
    ...partial,
  };
}

test("the catalog has 16+ bilingual achievements across every category and tier", () => {
  assert.ok(CATALOG.length >= 16);
  const ids = new Set(CATALOG.map((a) => a.id));
  assert.equal(ids.size, CATALOG.length);
  for (const a of CATALOG) {
    assert.ok(a.title.en && a.title.ja, a.id);
    assert.ok(a.description.en && a.description.ja, a.id);
    assert.ok(a.target >= 1);
  }
  for (const cat of ["combat", "bestiary", "exploration", "party", "craft"]) {
    assert.ok(CATALOG.some((a) => a.category === cat), cat);
  }
  for (const tier of ["bronze", "silver", "gold", "mythic"]) {
    assert.ok(CATALOG.some((a) => a.tier === tier), tier);
  }
  assert.ok(CATALOG.some((a) => a.id === "first-blood"));
  assert.ok(CATALOG.some((a) => a.id === "flawless-clear"));
  assert.ok(CATALOG.some((a) => a.id === "giant-slayer"));
  assert.ok(CATALOG.some((a) => a.id === "dragonbane"));
  assert.ok(CATALOG.some((a) => a.id === "full-party"));
  assert.ok(CATALOG.some((a) => a.id === "overdrive-master"));
  assert.ok(CATALOG.some((a) => a.id === "cartographer"));
  assert.ok(CATALOG.some((a) => a.id === "frontier-pioneer"));
  assert.ok(CATALOG.some((a) => a.id === "master-blacksmith"));
  assert.ok(CATALOG.some((a) => a.id === "hardcore-tactician"));
});

test("progress tracking unlocks from real world events and stays idempotent", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-"));
  const root = join(dir, ".fcrpg");
  const w = worldOf({
    party: [hero("aria"), hero("rook"), hero("mira"), hero("cass")],
    enemies: [
      quest("q1", { kind: "goblin", questType: "fix" }),
      quest("q2", { kind: "dragon", questType: "build", name: "Old Dragon" }),
      quest("q3", { kind: "slime", questType: "maintain", status: "lurking", criteria: [{ id: "ok", description: "ok", met: false }] }),
    ],
    battles: [
      battle("b1", "q1", { kind: "goblin", questType: "fix", party: [
        { characterId: "aria", share: 0.25 }, { characterId: "rook", share: 0.25 },
        { characterId: "mira", share: 0.25 }, { characterId: "cass", share: 0.25 },
      ], overdrive: { before: 100, after: 0, spent: true }, combos: [{ id: "contract-strike", name: "Contract Strike", ok: true, detail: "" }] }),
      battle("b2", "q2", { kind: "dragon", questType: "build" }),
    ],
  });

  const first = evaluateAchievements(w, root, "2026-02-01T12:00:00.000Z");
  const byId = Object.fromEntries(first.trophies.map((t) => [t.id, t]));
  assert.equal(byId["first-blood"].unlocked, true);
  assert.equal(byId["first-blood"].progress, 1);
  assert.equal(byId["flawless-clear"].unlocked, true);
  assert.equal(byId["full-party"].unlocked, true);
  assert.equal(byId["full-party"].progress, 4);
  assert.equal(byId["overdrive-master"].unlocked, true);
  assert.equal(byId["combo-artist"].unlocked, true);
  assert.equal(byId["dragonbane"].unlocked, true);
  assert.equal(byId["cartographer"].unlocked, false, "a quest nobody has fought opens nothing");
  assert.equal(byId["cartographer"].progress, 2, "the goblin and dragon lands are cleared");
  assert.equal(byId["guild-founder"].unlocked, true);
  assert.equal(byId["quest-hunter"].unlocked, false);
  assert.equal(byId["quest-hunter"].progress, 2);
  assert.equal(byId["quest-hunter"].target, 5);
  assert.ok(first.newly.some((t) => t.id === "first-blood"));
  assert.equal(first.unlocked, first.trophies.filter((t) => t.unlocked).length);
  assert.equal(first.percent, Math.round(100 * first.unlocked / first.total));

  const stamp = loadSave(root).unlocked["first-blood"].at;
  const second = evaluateAchievements(w, root, "2026-03-01T00:00:00.000Z");
  assert.equal(second.newly.length, 0);
  assert.equal(loadSave(root).unlocked["first-blood"].at, stamp);
  assert.equal(second.trophies.find((t) => t.id === "first-blood")?.unlockedAt, stamp);
});

test("flawless clear needs a win with no retry, and Giant Slayer needs a Stage 2 foe", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-stage-"));
  const root = join(dir, ".fcrpg");
  const retry = worldOf({
    party: [hero("aria")],
    enemies: [quest("q1")],
    battles: [
      battle("lose", "q1", { verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, review: "nothing" }),
      battle("win", "q1"),
    ],
  });
  const afterRetry = evaluateAchievements(retry, root, "2026-02-02T00:00:00.000Z");
  assert.equal(afterRetry.trophies.find((t) => t.id === "first-blood")?.unlocked, true);
  assert.equal(afterRetry.trophies.find((t) => t.id === "flawless-clear")?.unlocked, false);

  const evolved = worldOf({
    party: [hero("aria")],
    enemies: [quest("boss", { kind: "golem", questType: "build" })],
    battles: [
      battle("l1", "boss", { verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, review: "nothing" }),
      battle("l2", "boss", { verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, review: "nothing" }),
      battle("slay", "boss", { kind: "golem", questType: "build" }),
    ],
  });
  const board = evaluateAchievements(evolved, join(dir, "stage2"), "2026-02-03T00:00:00.000Z");
  assert.equal(board.trophies.find((t) => t.id === "giant-slayer")?.unlocked, true);
});

test("category and tier calculations count unlocked trophies", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-count-"));
  const w = worldOf({ party: [hero("aria")] });
  const board = evaluateAchievements(w, join(dir, ".fcrpg"));
  const cats = categoryCounts(board);
  const tiers = tierCounts(board);
  assert.equal(cats.craft.unlocked, 1, "recruiting a hero unlocks Guild Founder");
  assert.equal(cats.combat.unlocked, 0);
  assert.equal(Object.values(cats).reduce((n, c) => n + c.total, 0), CATALOG.length);
  assert.equal(Object.values(tiers).reduce((n, c) => n + c.total, 0), CATALOG.length);
  assert.equal(tiers.bronze.unlocked >= 1, true);
  assert.equal(board.unlocked, 1);
});

test("unlocks persist under .fcrpg and survive a later empty reading", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-save-"));
  const root = join(dir, ".fcrpg");
  const won = worldOf({
    party: [hero("aria", { art: "aria.png" })],
    enemies: [quest("q1", { questType: "explore", request: "Please explore the authentication module and write a short report of every route." })],
    battles: [battle("b1", "q1", { questType: "explore" })],
    relics: [{ id: "r1", earnedAt: "2026-01-03T00:00:00.000Z", quest: "q1", item: { id: "relic", slot: "weapon", name: "Proof Blade", plain: "", tech: "", relic: true } }],
    settings: { playStyle: "story", knowledge: "hardcore" },
  });
  const first = evaluateAchievements(won, root, "2026-04-01T00:00:00.000Z");
  assert.equal(first.trophies.find((t) => t.id === "artisan")?.unlocked, true);
  assert.equal(first.trophies.find((t) => t.id === "master-blacksmith")?.unlocked, false, "nothing was forged");
  assert.equal(first.trophies.find((t) => t.id === "relic-hunter")?.unlocked, true);
  assert.equal(first.trophies.find((t) => t.id === "pathfinder")?.unlocked, true);
  assert.equal(first.trophies.find((t) => t.id === "hardcore-tactician")?.unlocked, true);
  assert.equal(first.trophies.find((t) => t.id === "frontier-pioneer")?.unlocked, false, "a long request and a knowledge level are not a frontier");
  assert.equal(existsSync(achievementsFile(root)), true);
  const disk = JSON.parse(readFileSync(achievementsFile(root), "utf8")) as { unlocked: Record<string, { at: string }> };
  assert.ok(disk.unlocked["artisan"]);

  const emptied = worldOf({ settings: { playStyle: "story", knowledge: "adventurer" } });
  const again = evaluateAchievements(emptied, root, "2026-05-01T00:00:00.000Z");
  assert.equal(again.trophies.find((t) => t.id === "artisan")?.unlocked, true);
  assert.equal(again.trophies.find((t) => t.id === "hardcore-tactician")?.unlocked, true);
  assert.equal(again.newly.length, 0);
});

test("Hardcore Tactician uses the knowledge recorded on the battle, not a later setting", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-know-"));
  const root = join(dir, ".fcrpg");
  const adventurerWin = worldOf({
    party: [hero("aria")],
    enemies: [quest("q1")],
    battles: [battle("b1", "q1", { knowledge: "adventurer" })],
    settings: { playStyle: "story", knowledge: "hardcore" },
  });
  const afterSwitch = evaluateAchievements(adventurerWin, root, "2026-07-01T00:00:00.000Z");
  assert.equal(afterSwitch.trophies.find((t) => t.id === "hardcore-tactician")?.unlocked, false);

  const hardcoreWin = worldOf({
    party: [hero("aria")],
    enemies: [quest("q1")],
    battles: [battle("b1", "q1", { knowledge: "hardcore" })],
    settings: { playStyle: "story", knowledge: "adventurer" },
  });
  const kept = evaluateAchievements(hardcoreWin, join(dir, "hardcore"), "2026-07-02T00:00:00.000Z");
  assert.equal(kept.trophies.find((t) => t.id === "hardcore-tactician")?.unlocked, true);
});

test("Art Forge heroes and enemies unlock craft and frontier trophies", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-forge-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  await forgeAndSave(store.root, "hero", "elf mage with a lantern", { mode: "remix", name: "Lumen", world });
  const foe = await forgeAndSave(store.root, "enemy", "dragon of circular imports", { mode: "remix", name: "Coil", world });
  store.save(world);
  const board = evaluateAchievements(store.load(), store.root, "2026-06-01T00:00:00.000Z");
  assert.equal(board.trophies.find((t) => t.id === "master-blacksmith")?.unlocked, true);
  assert.equal(board.trophies.find((t) => t.id === "artisan")?.unlocked, false, "a forged hero is not artwork on a card");
  assert.equal(board.trophies.find((t) => t.id === "frontier-pioneer")?.unlocked, false, "forging the monster is not beating it");
  assert.ok(foe.enemy?.unlock.territory);

  const after = store.load();
  const coil = after.enemies.find((e) => e.custom)!;
  after.battles.push(battle("b-coil", coil.id, { kind: coil.kind }));
  const won = evaluateAchievements(after, store.root, "2026-06-02T00:00:00.000Z");
  assert.equal(won.trophies.find((t) => t.id === "frontier-pioneer")?.unlocked, true);
});

test("asking, choosing a setting or opening quests wins nothing but Guild Founder", () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-honest-"));
  const w = worldOf({
    party: [hero("aria")],
    settings: { playStyle: "story", knowledge: "hardcore" },
    enemies: (["fix", "build", "explore", "maintain"] as const).map((questType, i) => quest(`q${i}`, {
      questType, kind: (["goblin", "dragon", "lich", "golem"] as const)[i], level: 9, status: "lurking", name: `Hydra ${i}`,
      request: "Please rebuild the whole checkout flow, with tests, and explain every step of the change in detail.",
    })),
  });
  const board = evaluateAchievements(w, join(dir, ".fcrpg"));
  assert.deepEqual(board.trophies.filter((t) => t.unlocked).map((t) => t.id), ["guild-founder"]);
});

test("Cartographer remembers each cleared land, and a rematch wins Hydra Hunter", () => {
  const root = join(mkdtempSync(join(tmpdir(), "fcrpg-ach-lands-")), ".fcrpg");
  const w = worldOf({ party: [hero("aria")] });
  for (const [i, kind] of (["goblin", "orc", "lich"] as const).entries()) {
    w.enemies.push(quest(`q${i}`, { kind }));
    w.battles.push(battle(`b${i}`, `q${i}`, { kind }));
    evaluateAchievements(w, root);
    w.enemies.push(quest(`next${i}`, { kind, status: "lurking" })); // a new quest reopens that land
  }
  const board = evaluateAchievements(w, root);
  assert.equal(board.trophies.find((t) => t.id === "cartographer")?.unlocked, true);
  assert.equal(board.trophies.find((t) => t.id === "hydra-hunter")?.unlocked, false);
  w.battles.push(battle("lost", "next0", { kind: "goblin", verdict: { outcome: "defeat", correctness: 0, quality: 0, notes: "", judgedBy: "tests" }, review: "nothing" }), battle("rematch", "next0", { kind: "goblin" }));
  const again = evaluateAchievements(w, root);
  assert.equal(again.trophies.find((t) => t.id === "hydra-hunter")?.unlocked, true);
  assert.equal(again.trophies.find((t) => t.id === "giant-slayer")?.unlocked, false, "that takes two losses first");
  assert.equal(again.trophies.find((t) => t.id === "quest-hunter")?.progress, 4, "four different quests, not four battles");
});

test("a guild keeps trophies it already has; part-way counts from the old rules start over", () => {
  const root = join(mkdtempSync(join(tmpdir(), "fcrpg-ach-old-")), ".fcrpg");
  mkdirSync(root, { recursive: true });
  const at = "2026-12-26T00:00:00.000Z";
  writeFileSync(achievementsFile(root), JSON.stringify({ version: 1, unlocked: { "frontier-pioneer": { at, progress: 1 } }, progress: { "frontier-pioneer": 1, cartographer: 2 }, battleKnowledge: {} }));
  const board = evaluateAchievements(worldOf({ party: [hero("aria")] }), root);
  const kept = board.trophies.find((t) => t.id === "frontier-pioneer");
  assert.equal(kept?.unlocked, true);
  assert.equal(kept?.unlockedAt, at);
  assert.equal(board.trophies.find((t) => t.id === "cartographer")?.progress, 0);
});

test("GET /api/achievements needs the play key and returns the board", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-ach-api-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push(hero("aria"));
  w.enemies.push(quest("q1", { kind: "goblin", questType: "fix" }));
  w.battles.push(battle("b1", "q1", { kind: "goblin", questType: "fix" }));
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    const base = server.url.split("?")[0];
    const token = new URL(server.url).searchParams.get("t")!;
    assert.equal((await fetch(`${base}api/achievements`)).status, 403);
    const board = await (await fetch(`${base}api/achievements`, { headers: { "x-fcrpg-token": token } })).json() as {
      unlocked: number; total: number; trophies: Array<{ id: string; unlocked: boolean; title: { en: string; ja: string }; progress: number; target: number }>;
    };
    assert.ok(board.total >= 16);
    assert.ok(board.unlocked >= 2);
    const first = board.trophies.find((t) => t.id === "first-blood");
    assert.equal(first?.unlocked, true);
    assert.ok(first?.title.en && first.title.ja);
    const state = await (await fetch(`${base}api/state`, { headers: { "x-fcrpg-token": token } })).json() as { achievements: { unlocked: number; total: number } };
    assert.equal(state.achievements.total, board.total);
    assert.equal(existsSync(join(dir, ".fcrpg", "achievements.json")), true);
  } finally {
    server.close();
  }
});
