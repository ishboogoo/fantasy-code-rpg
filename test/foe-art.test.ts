import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const foe2 = require("../assets/generators/foe.cjs") as (pr: { kind: string; stage: number }) => {
  W: number;
  H: number;
  grid: Array<Array<string | null>>;
};

const KINDS = ["slime", "goblin", "orc", "dragon", "wyvern", "golem", "lich", "mimic"] as const;

function fingerprint(kind: string, stage: number): string {
  const spr = foe2({ kind, stage });
  assert.ok(spr && spr.W > 0 && spr.H > 0, `${kind} stage ${stage} loads`);
  assert.equal(spr.grid.length, spr.H, `${kind} stage ${stage} height`);
  let solid = 0;
  for (const row of spr.grid) {
    assert.equal(row.length, spr.W, `${kind} stage ${stage} width`);
    for (const color of row) {
      if (!color) continue;
      solid++;
      assert.match(color, /^#[0-9a-fA-F]{6}$/, `${kind} stage ${stage} color ${color}`);
    }
  }
  assert.ok(solid > 200, `${kind} stage ${stage} has a readable sprite`);
  return spr.grid.map((row) => row.map((c) => c ?? ".").join("")).join("|");
}

test("wyvern, golem, lich, and mimic stage 0/1/2 sprites exist and load cleanly", () => {
  for (const kind of KINDS) {
    const prints = [0, 1, 2].map((stage) => fingerprint(kind, stage));
    assert.notEqual(prints[0], prints[1], `${kind} stage 1 differs from stage 0`);
    assert.notEqual(prints[1], prints[2], `${kind} stage 2 differs from stage 1`);
    assert.notEqual(prints[0], prints[2], `${kind} stage 2 differs from stage 0`);
  }
});

test("evolved wyvern, golem, lich, and mimic keep the native canvas size", () => {
  for (const kind of ["wyvern", "golem", "lich", "mimic"] as const) {
    const base = foe2({ kind, stage: 0 });
    for (const stage of [1, 2]) {
      const spr = foe2({ kind, stage });
      assert.equal(spr.W, base.W);
      assert.equal(spr.H, base.H);
    }
  }
});
