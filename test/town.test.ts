import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadTown() {
  const src = readFileSync(join(root, "src/web/town.js"), "utf8");
  const document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ({
      fillRect() {}, clearRect() {}, drawImage() {}, fillStyle: "", imageSmoothingEnabled: false,
    }) }),
  };
  const window: { Town?: Record<string, unknown> } = {};
  const fn = new Function("window", "document", src + "\nreturn window.Town;");
  return fn(window, document) as {
    W: number; H: number; VW: number; VH: number;
    buildings: { id: string; door: { x: number; y: number } }[];
    npcs: { id: string }[];
    spawn: { x: number; y: number };
    walkSpec: () => { solids: unknown[]; doors: { id: string }[]; minY: number };
    districtAt: (x: number, y: number) => string;
    hitBuilding: (x: number, y: number) => { id: string } | null;
  };
}

function loadWalk() {
  const src = readFileSync(join(root, "src/web/walk.js"), "utf8");
  const module = { exports: {} as Record<string, unknown> };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as {
    makeMap: (buildings: unknown[], W?: number, H?: number, spec?: unknown) => { solids: unknown[] };
    blocked: (map: unknown, x: number, y: number) => boolean;
    findPath: (map: unknown, x0: number, y0: number, x1: number, y1: number) => { x: number; y: number }[];
    create: (opts: Record<string, unknown>) => { x: number; y: number; map: unknown };
  };
}

test("Guild Town is a large multi-district map with the requested landmarks", () => {
  const Town = loadTown();
  assert.equal(Town.W, 960);
  assert.equal(Town.H, 540);
  assert.equal(Town.VW, 480);
  assert.equal(Town.VH, 270);
  assert.ok(Town.W >= Town.VW * 2, "the town is wider than the viewport");
  assert.ok(Town.H >= Town.VH * 2, "the town is taller than the viewport");
  const ids = Town.buildings.map((b) => b.id).sort();
  assert.deepEqual(ids, ["airship", "board", "forge", "gate", "guild", "library", "raids", "tavern", "trophies"]);
  assert.equal(Town.npcs.length, 6);
  assert.equal(Town.spawn.x, 478);
  assert.equal(Town.spawn.y, 295);
  assert.equal(Town.districtAt(Town.spawn.x, Town.spawn.y), "plaza");
  assert.equal(Town.districtAt(160, 200), "tavern");
  assert.equal(Town.districtAt(140, 360), "smithy");
  assert.equal(Town.districtAt(800, 220), "guild");
  assert.equal(Town.districtAt(266, 80), "boss");
  assert.equal(Town.districtAt(620, 80), "trophy");
  assert.equal(Town.districtAt(500, 500), "wharf");
});

test("the hero can walk the plaza and path around the crystal fountain", () => {
  const Town = loadTown();
  const Walk = loadWalk();
  const map = Walk.makeMap(Town.buildings, Town.W, Town.H, Town.walkSpec());
  assert.equal(Walk.blocked(map, Town.spawn.x, Town.spawn.y), false, "the plaza spawn is walkable");
  assert.equal(Walk.blocked(map, 478, 220), true, "the fountain blocks");
  assert.equal(Walk.blocked(map, 480, 400), true, "the canal blocks");
  assert.equal(Walk.blocked(map, 320, 400), false, "the west bridge is walkable");
  assert.equal(Walk.blocked(map, 670, 400), false, "the east bridge is walkable");
  const path = Walk.findPath(map, 478, 295, 198, 378);
  assert.ok(path.length >= 2, "a path from the plaza to the smithy exists");
  path.forEach((p) => assert.equal(Walk.blocked(map, p.x, p.y), false));
  const library = Town.buildings.find((b) => b.id === "library")!.door;
  assert.equal(Walk.blocked(map, library.x, library.y), false, "the hero can stand at the wizard's door");
  assert.ok(Walk.findPath(map, 478, 295, library.x, library.y).length >= 2, "a path from the plaza to the wizard's tower exists");
  assert.equal(Walk.blocked(map, 812, 320), true, "the tower itself blocks");
  assert.equal(Town.hitBuilding(812, 250)?.id, "library", "the upper tower opens the Library, not the Guild Hall");
  assert.equal(Town.hitBuilding(812, 280)?.id, "library", "the tower stays in front of the Guild Hall");
  assert.equal(Town.hitBuilding(748, 292)?.id, "guild", "the Guild Hall door still opens the Guild Hall");
});
