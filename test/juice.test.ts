import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Plan = {
  motion: boolean;
  pops: { text: string; cls: string }[];
  flash: string | null;
  anims: { who: string; cls: string }[];
  sfx: string | null;
};
type JuiceApi = {
  popupDamage: (n: number) => string;
  popupHeal: (n: number) => string;
  popupCombo: () => string;
  popupOverdrive: () => string;
  popupCleanse: () => string;
  motionOn: (reduce: boolean) => boolean;
  plan: (event: Record<string, unknown>, reduce: boolean) => Plan;
  overlaps: (a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) => boolean;
};

function loadJuice(): JuiceApi {
  const src = readFileSync(join(root, "src/web/juice.js"), "utf8");
  const module = { exports: {} as JuiceApi };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as JuiceApi;
}

test("battle popups use crisp pixel RPG labels", () => {
  const Juice = loadJuice();
  assert.equal(Juice.popupDamage(24), "-24");
  assert.equal(Juice.popupHeal(18), "+18");
  assert.equal(Juice.popupCombo(), "COMBO!");
  assert.equal(Juice.popupOverdrive(), "OVERDRIVE!");
  assert.equal(Juice.popupCleanse(), "CLEANSED!");
});

test("Reduce Motion keeps static battle updates and drops shakes, flashes and pops", () => {
  const Juice = loadJuice();
  assert.equal(Juice.motionOn(true), false);
  const hit = Juice.plan({ type: "progress", change: -24, live: true }, false);
  assert.equal(hit.motion, true);
  assert.equal(hit.pops[0]?.text, "-24");
  assert.ok(hit.anims.some((a) => a.cls === "hurt" || a.cls === "hitflash"));
  assert.equal(hit.sfx, "crit");

  const quiet = Juice.plan({ type: "progress", change: -24, live: true }, true);
  assert.equal(quiet.motion, false);
  assert.deepEqual(quiet.pops, []);
  assert.equal(quiet.flash, null);
  assert.deepEqual(quiet.anims, []);
  assert.equal(quiet.sfx, "crit", "sound still plays when motion is reduced");

  const combo = Juice.plan({ type: "combo", name: "Cross Review", live: true }, false);
  assert.equal(combo.pops[0]?.text, "COMBO!");
  assert.equal(combo.sfx, "combo");
  const comboQuiet = Juice.plan({ type: "combo", name: "Cross Review", live: true }, true);
  assert.deepEqual(comboQuiet.pops, []);
  assert.equal(comboQuiet.flash, null);

  const od = Juice.plan({ type: "overdrive", spent: true, live: true }, false);
  assert.equal(od.pops[0]?.text, "OVERDRIVE!");
  const heal = Juice.plan({ type: "esuna", live: true }, false);
  assert.equal(heal.pops[0]?.text, "CLEANSED!");
  const healQuiet = Juice.plan({ type: "progress", change: 18, live: true }, true);
  assert.deepEqual(healQuiet.pops, []);
  assert.equal(healQuiet.sfx, "heal");
});

test("HUD boxes that sit below the knowledge bar do not overlap it", () => {
  const Juice = loadJuice();
  const kbar = { left: 0, right: 1152, top: 0, bottom: 32 };
  const settings = { left: 176, right: 976, top: 40, bottom: 616 };
  const battleHud = { left: 12, right: 512, top: 72, bottom: 200 };
  assert.equal(Juice.overlaps(kbar, settings), false);
  assert.equal(Juice.overlaps(kbar, battleHud), false);
  assert.equal(Juice.overlaps(kbar, { left: 100, right: 200, top: 10, bottom: 50 }), true);
});
