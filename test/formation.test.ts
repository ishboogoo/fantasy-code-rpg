import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

type Slot = { x: number; y: number; w: number; h: number; rank?: number; idx?: number };
type FormationApi = {
  DIAG_Y: number;
  heroScale: (n: number) => number;
  ranksFor: (n: number) => number;
  heroSlots: (list: Array<{ id: string }>, opt?: { zoom?: number; viewW?: number; viewH?: number }) => Slot[];
  enemySlots: (list: Array<{ w: number; h: number }>, opt?: { zoom?: number; viewW?: number; viewH?: number }) => Slot[];
  anyOverlap: (slots: Slot[]) => boolean;
};

function loadFormation(): FormationApi {
  const src = readFileSync(join(root, "src/web/formation.js"), "utf8");
  const module = { exports: {} as FormationApi };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as FormationApi;
}

const view = { zoom: 1, viewW: 1152, viewH: 204 };

test("1–4 heroes stand in one diagonal echelon, each step down and to the right", () => {
  const Formation = loadFormation();
  assert.equal(Formation.ranksFor(4), 1);
  const slots = Formation.heroSlots(
    [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
    view,
  );
  assert.equal(slots.length, 4);
  for (let i = 1; i < slots.length; i++) {
    assert.ok(slots[i]!.x > slots[i - 1]!.x, "each hero steps right");
    assert.ok(slots[i]!.y > slots[i - 1]!.y, "each hero steps down");
    assert.ok(slots[i]!.x - slots[i - 1]!.x >= 22, "diagonal X offset stays readable");
  }
  assert.equal(Formation.anyOverlap(slots), false, "hero sprites and nameplates never overlap");
  assert.ok(slots.every((s) => s.y >= 0 && s.y + s.h <= view.viewH), "4-hero echelon stays inside the sprite field");
});

test("5–8 heroes use two parallel diagonal ranks with clear gaps", () => {
  const Formation = loadFormation();
  assert.equal(Formation.ranksFor(6), 2);
  const six = Formation.heroSlots(
    [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }, { id: "5" }, { id: "6" }],
    view,
  );
  assert.equal(six.length, 6);
  assert.equal(six[0]!.rank, 0);
  assert.equal(six[3]!.rank, 1);
  assert.ok(six[3]!.x > six[0]!.x, "back rank sits to the right of the front rank");
  assert.equal(Formation.anyOverlap(six), false);

  const eight = Formation.heroSlots(
    Array.from({ length: 8 }, (_, i) => ({ id: String(i) })),
    view,
  );
  assert.equal(eight.length, 8);
  assert.equal(Formation.anyOverlap(eight), false);
});

test("multi-enemy fleets stagger diagonally without overlapping", () => {
  const Formation = loadFormation();
  const fleet = [
    { w: 148, h: 148 },
    { w: 120, h: 120 },
    { w: 120, h: 120 },
    { w: 132, h: 132 },
    { w: 228, h: 196 },
  ];
  const slots = Formation.enemySlots(fleet, view);
  assert.equal(slots.length, 5);
  assert.equal(Formation.anyOverlap(slots), false, "enemy sprites never overlap");
  const rank0 = slots.filter((s) => s.rank === 0);
  for (let i = 1; i < rank0.length; i++) {
    assert.ok(rank0[i]!.y > rank0[i - 1]!.y, "enemy rank steps down");
    assert.ok(rank0[i]!.x < rank0[i - 1]!.x, "enemy rank steps left");
  }
});

test("built-in left-facing enemies are mirrored so they face right, front-facing kinds stay put", () => {
  type Sprite = { W: number; H: number; grid: Array<Array<string | null>> };
  type Foe2 = (pr: { kind: string; stage: number }) => Sprite;
  const src = readFileSync(join(root, "assets/generators/foe.cjs"), "utf8");
  const live = require("../assets/generators/foe.cjs") as Foe2;
  const nativeModule = { exports: {} as Foe2 };
  const nativeSrc = src.replace(
    "return foeFacesRight(kind, !!baked) ? spr : flipFoe(spr);",
    "return spr;",
  );
  new Function("module", nativeSrc)(nativeModule);
  const native = nativeModule.exports;

  function flipped(grid: Array<Array<string | null>>): Array<Array<string | null>> {
    return grid.map((row) => row.slice().reverse());
  }

  for (const kind of ["orc", "dragon", "wyvern", "hydra", "kasa", "ouroboros", "kitsune", "chimera", "sphinx"] as const) {
    for (const stage of [0, 1, 2]) {
      assert.deepEqual(
        live({ kind, stage }).grid,
        flipped(native({ kind, stage }).grid),
        `${kind} stage ${stage} native left-facing art is mirrored to face right`,
      );
    }
  }
  for (const kind of ["goblin", "slime", "golem", "lich", "mimic", "nurikabe", "wisp", "phoenix"] as const) {
    for (const stage of [0, 1, 2]) {
      assert.deepEqual(
        live({ kind, stage }).grid,
        native({ kind, stage }).grid,
        `${kind} stage ${stage} already faces right or front and is not mirrored`,
      );
    }
  }
});

test("procedural fallback enemies face right without flipping drawings that already do", () => {
  type Sprite = { W: number; H: number; grid: Array<Array<string | null>> };
  type Foe2 = (pr: { kind: string; stage: number }) => Sprite;
  const src = readFileSync(join(root, "assets/generators/foe.cjs"), "utf8")
    .replace("var baked = pr && BAKED_FOES[pr.kind];", "var baked = null;");

  function load(flip: boolean): Foe2 {
    const module = { exports: {} as Foe2 };
    const body = flip ? src : src.replace(
      "return foeFacesRight(kind, !!baked) ? spr : flipFoe(spr);",
      "return spr;",
    );
    new Function("module", body)(module);
    return module.exports;
  }

  const live = load(true);
  const native = load(false);
  function flipped(grid: Array<Array<string | null>>): Array<Array<string | null>> {
    return grid.map((row) => row.slice().reverse());
  }

  for (const kind of ["goblin", "orc", "dragon", "wyvern"] as const) {
    assert.deepEqual(live({ kind, stage: 0 }).grid, flipped(native({ kind, stage: 0 }).grid), `drawn ${kind} is mirrored to face right`);
  }
  for (const kind of ["hydra", "kasa", "kitsune", "chimera", "sphinx", "lich", "mimic", "slime", "golem"] as const) {
    assert.deepEqual(live({ kind, stage: 0 }).grid, native({ kind, stage: 0 }).grid, `drawn ${kind} already faces right or front`);
  }
});
