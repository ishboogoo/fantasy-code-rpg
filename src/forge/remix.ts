// Offline parametric remix: mix the game's own generators, palette ramps, race, job and chassis.
// Works with zero API keys.

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { convertImage, evolveEnemy, spriteFromGrid, type Sprite } from "./convert.ts";
import { loadPalette, RAMP_NAMES, type RampName } from "./palette.ts";

const require = createRequire(import.meta.url);
const GEN = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "generators");

type GridFn = (pr: Record<string, unknown>) => Sprite;

const hero2 = require(join(GEN, "hero.cjs")) as GridFn;
const portrait = require(join(GEN, "portrait.cjs")) as GridFn;
const foe2 = require(join(GEN, "foe.cjs")) as GridFn;

export const RACES = ["human", "elf", "dwarf", "beastkin", "lizardfolk", "demonkin", "automaton", "fae"] as const;
export const JOBS = ["fighter", "mage", "cleric", "thief", "bard"] as const;
export const CHASSIS = ["slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon"] as const;
export const WEAPONS = ["sword", "staff", "bow", "dagger", "lute"] as const;
export const CLOAKS = ["none", "short", "long", "hood"] as const;

export type Race = typeof RACES[number];
export type Job = typeof JOBS[number];
export type Chassis = typeof CHASSIS[number];

export interface HeroRemix {
  name: string;
  description: string;
  seed: string;
  race: Race;
  job: Job;
  build: "feminine" | "masculine";
  weapon: string;
  cloak: string;
  hair: RampName;
  skin: RampName;
  outfit: RampName;
}

export interface EnemyRemix {
  name: string;
  description: string;
  seed: string;
  chassis: Chassis;
  palette: RampName;
  crest: RampName;
  aura: RampName;
  folklore: string;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0 || 7;
}

function pick<T>(list: readonly T[], n: number): T {
  return list[n % list.length]!;
}

function findWord<T extends string>(text: string, words: readonly T[]): T | undefined {
  const t = text.toLowerCase();
  return words.find((w) => t.includes(w));
}

const FOLKLORE: Record<string, string> = {
  hydra: "a bug that keeps coming back",
  nurikabe: "something blocking the work",
  kitsune: "a bug disguised as a different bug",
  phoenix: "something that keeps crashing and restarting",
  chimera: "one request that is really three",
  slime: "a trivial task",
  goblin: "a small bug",
  orc: "a feature",
  golem: "a refactor",
  wyvern: "a performance problem",
  lich: "a flaky test",
  mimic: "docs that look fine but lie",
  dragon: "an epic fought in phases",
};

export function parseHeroRemix(description: string, name?: string, seed?: string): HeroRemix {
  const text = description.trim() || "hero";
  const h = hash(seed || `${name ?? ""}|${text}`);
  const race = findWord(text, RACES) ?? pick(RACES, h);
  const job = findWord(text, JOBS) ?? pick(JOBS, h >>> 3);
  const weapon = findWord(text, WEAPONS) ?? pick(WEAPONS, h >>> 6);
  const cloak = findWord(text, CLOAKS) ?? pick(CLOAKS, h >>> 9);
  const hair = (findWord(text, RAMP_NAMES) ?? pick(RAMP_NAMES, h >>> 12)) as RampName;
  const outfit = pick(RAMP_NAMES.filter((r) => r !== "skin" && r !== "ink"), h >>> 15) as RampName;
  const skin: RampName = race === "lizardfolk" ? "forest" : race === "automaton" ? "steel" : race === "demonkin" ? "rose" : ((h >>> 18) % 2 ? "skin" : "umber");
  const build: "feminine" | "masculine" = /feminine|heroine|woman|girl/.test(text.toLowerCase()) ? "feminine"
    : /masculine|man\b/.test(text.toLowerCase()) ? "masculine"
    : ((h >>> 4) % 2 ? "feminine" : "masculine");
  const given = (name ?? "").trim() || text.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ") || "Hero";
  return { name: given.slice(0, 24), description: text, seed: seed || String(h), race, job, build, weapon, cloak, hair, skin, outfit };
}

export function parseEnemyRemix(description: string, name?: string, seed?: string): EnemyRemix {
  const text = description.trim() || "foe";
  const h = hash(seed || `${name ?? ""}|${text}`);
  const chassis = findWord(text, CHASSIS) ?? pick(CHASSIS, h);
  const palette = (findWord(text, RAMP_NAMES) ?? pick(RAMP_NAMES.filter((r) => r !== "skin"), h >>> 5)) as RampName;
  const crest = pick(RAMP_NAMES, h >>> 8) as RampName;
  const aura = pick(["ember", "gold", "arcane", "ocean", "code"] as RampName[], h >>> 11);
  const folkKey = Object.keys(FOLKLORE).find((k) => text.toLowerCase().includes(k)) ?? chassis;
  const given = (name ?? "").trim() || (folkKey[0]!.toUpperCase() + folkKey.slice(1));
  return { name: given.slice(0, 40), description: text, seed: seed || String(h), chassis, palette, crest, aura, folklore: FOLKLORE[folkKey] ?? text };
}

function remapRamp(sprite: Sprite, from: string[], to: string[]): Sprite {
  const grid = sprite.grid.map((row) => row.map((c) => {
    if (!c) return null;
    const i = from.indexOf(c);
    return i >= 0 ? (to[i] ?? to[to.length - 1]!) : c;
  }));
  return { W: sprite.W, H: sprite.H, grid };
}

function paintCloak(sprite: Sprite, cloak: string, ramp: string[]): Sprite {
  if (cloak === "none") return sprite;
  const grid = sprite.grid.map((row) => row.slice());
  const H = sprite.H, W = sprite.W;
  const top = cloak === "hood" ? 10 : 16;
  const len = cloak === "long" ? H - 4 : cloak === "short" ? 28 : H - 8;
  for (let y = top; y < Math.min(H - 1, len); y++) {
    for (let x = 4; x < W - 4; x++) {
      if (grid[y]![x]) continue;
      const edge = (grid[y]![x - 1] || grid[y]![x + 1] || (y > 0 && grid[y - 1]![x]));
      if (!edge && cloak !== "long") continue;
      if (x < 8 || x > W - 9 || cloak === "long") {
        const lit = x < W / 2 ? 2 : 1;
        grid[y]![x] = ramp[lit] ?? ramp[1]!;
      }
    }
  }
  return { W, H, grid };
}

export function remixHero(spec: HeroRemix): { sprite: Sprite; portrait: Sprite; spec: HeroRemix } {
  const pal = loadPalette();
  const raw = hero2({ job: spec.job, tier: 2, seed: spec.seed, adapter: "mock", race: spec.race, build: spec.build, hair: spec.hair, skin: spec.skin, pose: "idle" });
  let sprite = convertImage(spriteFromGrid(raw.grid), "hero", pal);
  const outfitRamp = pal.ramps[spec.outfit] ?? pal.ramps.forest!;
  sprite = paintCloak(sprite, spec.cloak, outfitRamp);
  sprite = convertImage(sprite, "hero", pal);
  const face = portrait({ job: spec.job, tier: 2, seed: spec.seed, adapter: "mock", race: spec.race, build: spec.build, hair: spec.hair, skin: spec.skin, mood: "determined" });
  const port = convertImage(spriteFromGrid(face.grid), "portrait", pal);
  return { sprite, portrait: port, spec };
}

export function remixEnemy(spec: EnemyRemix): { stages: [Sprite, Sprite, Sprite]; spec: EnemyRemix } {
  const pal = loadPalette();
  const biome = spec.palette === "ember" ? "api" : spec.palette === "ocean" ? "core" : spec.palette === "arcane" ? "auth"
    : spec.palette === "gold" ? "payments" : spec.palette === "rose" ? "docs" : spec.palette === "steel" ? "legacy" : "ui";
  const stages = [0, 1, 2].map((stage) => {
    const raw = foe2({ kind: spec.chassis, stage, biome, seed: spec.seed });
    let spr = convertImage(spriteFromGrid(raw.grid), "enemy", pal);
    const from = pal.ramps.forest ?? [];
    const to = pal.ramps[spec.palette] ?? from;
    spr = remapRamp(spr, from, to);
    return convertImage(spr, "enemy", pal);
  }) as [Sprite, Sprite, Sprite];
  // If the chassis already evolved, keep those; otherwise force unmistakable stages.
  if (JSON.stringify(stages[0].grid) === JSON.stringify(stages[1].grid)) {
    return { stages: evolveEnemy(stages[0], pal), spec };
  }
  return { stages, spec };
}
