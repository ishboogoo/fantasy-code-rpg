import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pack, packFile } from "../scripts/pack-art.ts";

const GEN = join(import.meta.dirname, "..", "assets", "generators");
type Draw = (pr: Record<string, unknown>) => { W: number; H: number; grid: Array<Array<string | null>> };
const load = createRequire(import.meta.url);

test("packing a picture keeps every pixel, and packing twice changes nothing", () => {
  const packed = pack({ W: 3, H: 2, grid: [[null, "#112233", "#ffffff"], ["#112233", null, null]] });
  assert.deepEqual(packed, { W: 3, H: 2, colors: ["#112233", "#ffffff"], pixels: '.!#!..' });
  assert.equal(pack(packed), packed);
});

test("the shipped pictures are packed, and still open as full pictures", () => {
  for (const name of ["portrait", "hero", "foe"]) {
    const source = readFileSync(join(GEN, `${name}.cjs`), "utf8");
    assert.equal(packFile(source) === source, true, `${name}.cjs holds an unpacked picture: run node scripts/pack-art.ts`);
  }
  for (const [name, pr] of [["portrait", { seed: "aria" }], ["hero", { job: "mage", pose: "attack" }], ["foe", { kind: "goblin", stage: 1 }]] as const) {
    const art = (load(join(GEN, `${name}.cjs`)) as Draw)(pr);
    assert.equal(art.grid.length, art.H, name);
    const inked = art.grid.flat().filter(Boolean);
    assert.ok(inked.length > 200 && inked.every((c) => /^#[0-9a-f]{6}$/i.test(c!)), `${name} is drawn in real colors`);
  }
});
