import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Rect = { x: number; y: number; w: number; h: number };
type CameraApi = {
  MIN_ZOOM: number;
  isClassicEncounter: (partyCount: number, enemyCount: number) => boolean;
  unionBounds: (rects: Rect[]) => Rect | null;
  countZoom: (partyCount: number, enemyCount: number) => number;
  idealZoom: (input: {
    partyCount: number;
    enemyCount: number;
    viewport?: { w: number; h: number };
    bounds?: Rect | null;
    margin?: number;
  }) => number;
  ease: (current: number, target: number, alpha?: number) => number;
  worldSize: (viewport: { w: number; h: number }, zoom: number) => { w: number; h: number };
};

function loadCamera(): CameraApi {
  const src = readFileSync(join(root, "src/web/camera.js"), "utf8");
  const module = { exports: {} as CameraApi };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as CameraApi;
}

const viewport = { w: 1152, h: 262 };

test("classic 4v1 encounters keep the camera at full 16-bit scale", () => {
  const Camera = loadCamera();
  assert.equal(Camera.isClassicEncounter(4, 1), true);
  assert.equal(Camera.isClassicEncounter(1, 1), true);
  assert.equal(Camera.idealZoom({
    partyCount: 4,
    enemyCount: 1,
    viewport,
    bounds: { x: 40, y: 20, w: 980, h: 210 },
  }), 1);
  assert.equal(Camera.countZoom(4, 1), 1);
});

test("large 6+ hero parties and 4+ enemy fleets automatically zoom the camera out", () => {
  const Camera = loadCamera();
  assert.equal(Camera.isClassicEncounter(6, 4), false);
  const crowded = Camera.unionBounds([
    { x: 24, y: 16, w: 220, h: 180 },
    { x: 260, y: 40, w: 160, h: 140 },
    { x: 430, y: 28, w: 150, h: 150 },
    { x: 600, y: 48, w: 140, h: 130 },
    { x: 700, y: 12, w: 120, h: 170 },
    { x: 820, y: 36, w: 120, h: 170 },
    { x: 940, y: 18, w: 120, h: 170 },
    { x: 1040, y: 44, w: 120, h: 170 },
    { x: 760, y: 150, w: 120, h: 170 },
    { x: 900, y: 158, w: 120, h: 170 },
  ]);
  assert.ok(crowded);
  const zoom = Camera.idealZoom({
    partyCount: 6,
    enemyCount: 4,
    viewport,
    bounds: crowded,
  });
  assert.ok(zoom < 1, "large fleet zooms out from classic scale");
  assert.ok(zoom <= 0.72, "6 heroes vs 4 enemies ease toward 0.72 or lower");
  assert.ok(zoom >= Camera.MIN_ZOOM);
  const world = Camera.worldSize(viewport, zoom);
  assert.ok(world.w > viewport.w, "zoom-out expands visible world width");
  assert.ok(world.h > viewport.h, "zoom-out expands visible world height");
});

test("eight heroes against a reinforced fleet zoom out farther than a five-hero fight", () => {
  const Camera = loadCamera();
  const five = Camera.idealZoom({ partyCount: 5, enemyCount: 2, viewport, bounds: { x: 0, y: 0, w: 1100, h: 230 } });
  const eight = Camera.idealZoom({ partyCount: 8, enemyCount: 6, viewport, bounds: { x: 0, y: 0, w: 1680, h: 340 } });
  assert.equal(five, 0.85);
  assert.ok(eight <= 0.60);
  assert.ok(eight < five);
});

test("camera easing walks toward the target zoom without overshooting", () => {
  const Camera = loadCamera();
  let z = 1;
  for (let i = 0; i < 24; i++) z = Camera.ease(z, 0.72, 0.25);
  assert.equal(z, 0.72);
});
