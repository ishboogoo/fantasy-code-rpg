import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

function loadWalk() {
  const src = readFileSync(join(root, "src/web/walk.js"), "utf8");
  const module = { exports: {} as Record<string, unknown> };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as {
    makeMap: (buildings: unknown[], W?: number, H?: number) => Map;
    blocked: (map: Map, x: number, y: number) => boolean;
    findPath: (map: Map, x0: number, y0: number, x1: number, y1: number) => { x: number; y: number }[];
    slide: (map: Map, x: number, y: number, dx: number, dy: number) => { x: number; y: number; moved: boolean };
    create: (opts: Record<string, unknown>) => State;
    tick: (state: State, dt: number, input: Record<string, boolean>) => State;
    walkTo: (state: State, x: number, y: number, thenEnter?: string | false) => State;
    jumpToDoor: (state: State, id: string) => State;
    followersOf: (state: State) => { x: number; y: number; face: string }[];
    doorNear: (map: Map, x: number, y: number, reach?: number) => { id: string } | null;
    doorsOf: (buildings: unknown[]) => { id: string; x: number; y: number }[];
    nearestDoorInDir: (map: Map, fromId: string, dx: number, dy: number) => { id: string };
    setReduce: (state: State, on: boolean) => void;
    DOOR_REACH: number;
  };
}

type Map = {
  doors: { id: string; x: number; y: number; side: string }[];
  buildings: { id: string; x: number; y: number; w: number; h: number }[];
  solids: { x: number; y: number; w: number; h: number }[];
};
type State = {
  map: Map;
  x: number;
  y: number;
  face: string;
  frame: number;
  path: { x: number; y: number }[] | null;
  trail: { x: number; y: number; face: string }[];
  partySize: number;
  reduce: boolean;
  enter: string | null;
  ignoreDoor: number;
};

const buildings = [
  { id: "counter", x: 16, y: 78, w: 64, h: 44, plate: "below" },
  { id: "board", x: 92, y: 88, w: 36, h: 34, plate: "below" },
  { id: "warroom", x: 140, y: 46, w: 60, h: 76, plate: "below" },
  { id: "gate", x: 318, y: 72, w: 56, h: 52, plate: "below" },
  { id: "vault", x: 262, y: 168, w: 58, h: 46, plate: "above" },
  { id: "library", x: 188, y: 160, w: 62, h: 54, plate: "above" },
  { id: "tavern", x: 104, y: 166, w: 66, h: 48, plate: "above" },
  { id: "inn", x: 18, y: 162, w: 70, h: 52, plate: "above" },
];

test("walk map keeps the leader on the streets and off building footprints", () => {
  const Walk = loadWalk();
  const map = Walk.makeMap(buildings, 384, 216);
  assert.equal(Walk.blocked(map, 192, 140), false, "the plaza is walkable");
  assert.equal(Walk.blocked(map, 4, 140), true, "the town edge blocks");
  assert.equal(Walk.blocked(map, 192, 100), true, "the city wall blocks");
  assert.equal(Walk.blocked(map, 50, 180), true, "the inn footprint blocks");
  assert.equal(Walk.blocked(map, 220, 190), true, "the library footprint blocks");
  const slid = Walk.slide(map, 192, 140, 0, -40);
  assert.ok(slid.y > 120, "sliding up stops at the wall");
});

test("click pathing goes around buildings instead of through them", () => {
  const Walk = loadWalk();
  const map = Walk.makeMap(buildings, 384, 216);
  const path = Walk.findPath(map, 50, 140, 50, 150);
  assert.ok(path.length >= 1);
  path.forEach((p) => assert.equal(Walk.blocked(map, p.x, p.y), false, `path stays walkable at ${p.x},${p.y}`));
  const around = Walk.findPath(map, 192, 140, 50, 156);
  around.forEach((p) => assert.equal(Walk.blocked(map, p.x, p.y), false));
  const inn = Walk.doorsOf(buildings).find((d) => d.id === "inn")!;
  const toInn = Walk.findPath(map, 192, 140, inn.x, inn.y - 4);
  assert.ok(toInn.length >= 2, "a path to the inn door exists");
  toInn.forEach((p) => assert.equal(Walk.blocked(map, p.x, p.y), false));
});

test("click pathing reaches the destination without oscillating or entering the wrong door", () => {
  const Walk = loadWalk();
  const state = Walk.create({ buildings, W: 384, H: 216, partySize: 1, x: 192, y: 140 });
  state.ignoreDoor = 0;
  Walk.walkTo(state, 100, 140, false);
  for (let i = 0; i < 400 && state.path; i++) Walk.tick(state, 0.05, {});
  assert.equal(state.path, null, "the click path finishes");
  assert.ok(Math.hypot(state.x - 100, state.y - 140) < 3, "the leader arrives at the click");

  const vault = Walk.doorsOf(buildings).find((d) => d.id === "vault")!;
  const toVault = Walk.create({ buildings, W: 384, H: 216, partySize: 1, x: 192, y: 140 });
  toVault.ignoreDoor = 0;
  Walk.walkTo(toVault, vault.x, vault.y - 4, "vault");
  let entered: string | null = null;
  for (let i = 0; i < 800 && !entered; i++) {
    Walk.tick(toVault, 0.05, {});
    entered = toVault.enter;
  }
  assert.equal(entered, "vault", "clicking the vault does not enter the library on the way");
});

test("spawned followers stand on the street, not on building walls", () => {
  const Walk = loadWalk();
  const state = Walk.create({ buildings, W: 384, H: 216, partySize: 4, x: 192, y: 140 });
  const followers = Walk.followersOf(state);
  assert.equal(followers.length, 3);
  followers.forEach((f, i) => {
    assert.equal(Walk.blocked(state.map, f.x, f.y), false, `follower ${i} stays walkable`);
    assert.ok(f.y >= 126, `follower ${i} stays on the street, not a roof`);
    assert.ok(Math.abs(f.y - state.y) < 8, `follower ${i} stays on the same street row`);
  });
});

test("followers trail the leader with spacing and facing", () => {
  const Walk = loadWalk();
  const state = Walk.create({ buildings, W: 384, H: 216, partySize: 3, x: 160, y: 140 });
  state.ignoreDoor = 0;
  for (let i = 0; i < 24; i++) Walk.tick(state, 0.05, { right: true });
  assert.ok(state.x > 192, "the leader walked right");
  assert.equal(state.face, "right");
  const followers = Walk.followersOf(state);
  assert.equal(followers.length, 2);
  assert.ok(followers[0].x < state.x - 4, "the first follower stays behind");
  assert.ok(followers[1].x < followers[0].x - 4, "the second follower stays further behind");
  assert.equal(followers[0].face, "right");
});

test("walking into a door reports that building", () => {
  const Walk = loadWalk();
  const state = Walk.create({ buildings, W: 384, H: 216, partySize: 1, x: 48, y: 140 });
  state.ignoreDoor = 0;
  const door = Walk.doorNear(state.map, 48, 140);
  assert.equal(door && door.id, "counter");
  for (let i = 0; i < 12; i++) Walk.tick(state, 0.05, { up: true });
  assert.equal(state.enter, "counter");
});

test("reduce motion jumps the leader to a door and skips walk frames", () => {
  const Walk = loadWalk();
  const state = Walk.create({ buildings, W: 384, H: 216, partySize: 2, x: 192, y: 140, reduce: true });
  Walk.tick(state, 0.05, { right: true });
  assert.equal(state.x, 192, "held keys do not walk when motion is reduced");
  assert.equal(state.frame, 0);
  Walk.jumpToDoor(state, "library");
  const lib = state.map.doors.find((d) => d.id === "library")!;
  assert.ok(Math.hypot(state.x - lib.x, state.y - lib.y) < 10, "the leader stands at the library door");
  const next = Walk.nearestDoorInDir(state.map, "library", 1, 0);
  assert.equal(next.id, "vault");
  Walk.setReduce(state, false);
  Walk.walkTo(state, 192, 140, false);
  assert.ok(state.path && state.path.length > 0);
});

test("heroWalk draws four directions and three frames on a 16x24 grid", () => {
  const hero2 = require(join(root, "assets/generators/hero.cjs")) as ((pr: Record<string, unknown>) => { W: number; H: number; grid: (string | null)[][] }) & {
    walk: (pr: Record<string, unknown>) => { W: number; H: number; grid: (string | null)[][] };
  };
  const battle = hero2({ job: "fighter", pose: "idle", seed: "aria" });
  assert.equal(battle.W, 42);
  assert.equal(battle.H, 54);
  const prints = new Set<string>();
  for (const dir of ["down", "up", "left", "right"]) {
    for (const frame of [0, 1, 2]) {
      const spr = hero2.walk({ job: "fighter", tier: 2, seed: "aria", race: "human", build: "feminine", dir, frame });
      assert.equal(spr.W, 16);
      assert.equal(spr.H, 24);
      const painted = spr.grid.flat().filter(Boolean).length;
      assert.ok(painted > 40, `${dir} frame ${frame} has pixels`);
      prints.add(spr.grid.map((row) => row.join(",")).join("|"));
    }
  }
  assert.ok(prints.size >= 6, "directions and frames are not all identical");
});
