import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import {
  expandWorldMap, initialWorldMap, loadWorldMap, selectTerritory, syncWorldMap, worldMapFile,
} from "../src/world-map.ts";
import type { BattleReport, Enemy, World } from "../src/types.ts";

function guild(): { dir: string; store: Store; world: World } {
  const dir = mkdtempSync(join(tmpdir(), "sp-map-"));
  const store = new Store(dir);
  store.init();
  return { dir, store, world: store.load() };
}

function enemy(id: string, kind: Enemy["kind"], extra: Partial<Enemy> = {}): Enemy {
  return {
    id, name: extra.name ?? id, kind, level: extra.level ?? 1, description: id, status: "lurking",
    budget: {}, criteria: [{ id: "works", description: "it works", met: false }], ...extra,
  };
}

function loss(id: string, enemyId: string): BattleReport {
  return {
    id, enemyId, party: [], costGold: 0, costMp: 0, turns: 1,
    verdict: { outcome: "defeat", correctness: 0, quality: 0.5, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: "", review: "nothing",
  };
}

test("a new guild starts at Guild Town and Starter Meadow, with fog on the next road", () => {
  const { store, world } = guild();
  const map = syncWorldMap(store.root, world);
  assert.equal(map.current, "guild-town");
  assert.ok(map.unlocked.includes("guild-town"));
  assert.ok(map.unlocked.includes("starter-meadow"));
  assert.equal(map.unlocked.includes("goblin-hollow"), false);
  const hollow = map.territories.find((t) => t.id === "goblin-hollow");
  assert.ok(hollow);
  assert.equal(hollow!.fog, true);
  assert.equal(hollow!.unlocked, false);
  assert.equal(map.territories.filter((t) => t.level >= 1 && t.level <= 9).length, 9);
  const start = initialWorldMap();
  assert.deepEqual(start.unlocked, ["guild-town", "starter-meadow"]);
});

test("meeting a new enemy species lifts fog and unlocks that territory's level", () => {
  const { store, world } = guild();
  world.enemies.push(enemy("g1", "goblin"));
  store.save(world);
  const map = syncWorldMap(store.root, store.load());
  const hollow = map.territories.find((t) => t.id === "goblin-hollow")!;
  assert.equal(hollow.unlocked, true);
  assert.equal(hollow.fog, false);
  assert.equal(hollow.level, 2);
  assert.ok(map.pendingUnlocks.some((u) => u.id === "goblin-hollow" && u.level === 2));
  const marsh = map.territories.find((t) => t.id === "slime-marsh")!;
  assert.equal(marsh.fog, true);
});

test("an evolution stage lifts more fog and opens the next connected level", () => {
  const { store, world } = guild();
  world.enemies.push(enemy("o1", "orc"));
  world.battles.push(loss("b1", "o1"));
  store.save(world);
  const map = syncWorldMap(store.root, store.load());
  assert.equal(map.territories.find((t) => t.id === "orc-stronghold")!.unlocked, true);
  assert.equal(map.territories.find((t) => t.id === "wyvern-crags")!.unlocked, true);
});

test("clearing a territory's quests marks it cleared and opens the next level", () => {
  const { store, world } = guild();
  world.enemies.push(enemy("s1", "slime", { status: "defeated", closed: "done", level: 1 }));
  store.save(world);
  const map = syncWorldMap(store.root, store.load());
  const meadow = map.territories.find((t) => t.id === "starter-meadow")!;
  assert.equal(meadow.cleared, true);
  assert.equal(meadow.questsCleared, 1);
  assert.equal(map.territories.find((t) => t.id === "goblin-hollow")!.unlocked, true);
});

test("Art Forge enemies in custom-art/enemies unlock a frontier territory", () => {
  const { store, world } = guild();
  const dir = join(store.root, "custom-art", "enemies", "e-rune-hydra-ab12");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "meta.json"), JSON.stringify({ kind: "enemy", id: "e-rune-hydra-ab12", name: "Rune Hydra", unlock: { level: 10, territory: "the Far Shore" } }));
  store.save(world);
  const loaded = store.load();
  const map = syncWorldMap(store.root, loaded);
  assert.ok(map.territories.some((t) => t.level >= 10 && t.unlocked && t.custom));
  assert.ok(map.seenSpecies.includes("custom:e-rune-hydra-ab12"));
});

test("custom forged art expands infinite frontier territories past level 9", () => {
  const { store, world } = guild();
  for (const [id, kind] of [["g", "goblin"], ["o", "orc"], ["w", "wyvern"], ["m", "golem"], ["l", "lich"], ["i", "mimic"], ["d", "dragon"]] as const) {
    world.enemies.push(enemy(id, kind));
  }
  mkdirSync(join(store.root, "custom-art"), { recursive: true });
  writeFileSync(join(store.root, "custom-art", "rune-hydra.png"), "fake");
  writeFileSync(join(store.root, "custom-art", "glass-knight.webp"), "fake");
  store.save(world);
  const map = syncWorldMap(store.root, store.load());
  assert.equal(map.territories.find((t) => t.id === "dragon-caldera")!.unlocked, true);
  const frontiers = map.territories.filter((t) => t.level >= 10 && t.unlocked);
  assert.ok(frontiers.length >= 2, "each custom enemy opens a frontier level");
  assert.ok(frontiers.every((t) => t.custom && t.biome));
  const again = expandWorldMap(store.root, store.load(), { frontier: true });
  assert.ok(again.territories.some((t) => t.level >= 12));
});

test("world map progress, fog, and the player marker persist in .fcrpg/world-map.json", () => {
  const { store, world } = guild();
  world.enemies.push(enemy("g1", "goblin"));
  store.save(world);
  syncWorldMap(store.root, store.load());
  const moved = selectTerritory(store.root, store.load(), "goblin-hollow");
  assert.equal(moved.current, "goblin-hollow");
  assert.equal(existsSync(worldMapFile(store.root)), true);
  const disk = JSON.parse(readFileSync(worldMapFile(store.root), "utf8")) as { current: string; unlocked: string[] };
  assert.equal(disk.current, "goblin-hollow");
  assert.ok(disk.unlocked.includes("goblin-hollow"));
  const reloaded = loadWorldMap(store.root);
  assert.equal(reloaded.current, "goblin-hollow");
  assert.ok(reloaded.explored.includes("goblin-hollow"));
});

test("repeated map syncs do not keep unlocking new frontiers for the same custom art", () => {
  const { store, world } = guild();
  mkdirSync(join(store.root, "custom-art"), { recursive: true });
  writeFileSync(join(store.root, "custom-art", "hydra.png"), "fake");
  store.save(world);
  const first = syncWorldMap(store.root, store.load());
  const unlocked = first.territories.filter((t) => t.level >= 10 && t.unlocked).length;
  for (let i = 0; i < 4; i++) syncWorldMap(store.root, store.load());
  const again = loadWorldMap(store.root);
  assert.equal(again.territories.filter((t) => t.level >= 10 && t.unlocked).length, unlocked);
});

test("a defeated dragon does not keep spawning extra frontier territories", () => {
  const { store, world } = guild();
  world.enemies.push(enemy("d1", "dragon", { status: "defeated", closed: "done", level: 9 }));
  store.save(world);
  const first = syncWorldMap(store.root, store.load());
  const unlocked = first.territories.filter((t) => t.unlocked).length;
  for (let i = 0; i < 4; i++) syncWorldMap(store.root, store.load());
  assert.equal(loadWorldMap(store.root).territories.filter((t) => t.unlocked).length, unlocked);
});

test("the world map REST endpoints need the play key and persist select/expand", async () => {
  const { dir, store, world } = guild();
  world.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  world.enemies.push(enemy("g1", "goblin"));
  store.save(world);
  const server = await startPlay(dir, 0);
  try {
    const base = server.url.split("?")[0];
    const token = new URL(server.url).searchParams.get("t")!;
    assert.equal((await fetch(`${base}api/world-map`)).status, 403);
    const headers = { "x-fcrpg-token": token, "content-type": "application/json" };
    const map = await (await fetch(`${base}api/world-map`, { headers })).json() as { unlocked: string[]; territories: Array<{ id: string; fog: boolean }> };
    assert.ok(map.unlocked.includes("goblin-hollow"));
    const picked = await (await fetch(`${base}api/world-map/select`, { method: "POST", headers, body: JSON.stringify({ id: "goblin-hollow" }) })).json() as { current: string };
    assert.equal(picked.current, "goblin-hollow");
    const refused = await (await fetch(`${base}api/world-map/expand`, { method: "POST", headers, body: JSON.stringify({ frontier: true }) })).json() as { ok: boolean; message: string };
    assert.equal(refused.ok, false, "a real guild opens land by playing");
    assert.match(refused.message, /practice guild/);
    const practice = store.load();
    practice.practice = true;
    store.save(practice);
    const expanded = await (await fetch(`${base}api/world-map/expand`, { method: "POST", headers, body: JSON.stringify({ frontier: true, ack: true }) })).json() as { pendingUnlocks: unknown[]; territories: Array<{ level: number }> };
    assert.equal(expanded.pendingUnlocks.length, 0);
    assert.ok(expanded.territories.some((t) => t.level >= 10));
  } finally {
    server.close();
  }
});
