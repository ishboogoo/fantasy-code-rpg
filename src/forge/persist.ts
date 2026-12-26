// Persistence for forged art under .fcrpg/custom-art/. Metadata JSON plus PNG / indexed grids.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Sprite } from "./convert.ts";
import { spritePng } from "./convert.ts";
import type { EnemyRemix, HeroRemix } from "./remix.ts";

export interface HeroArt {
  kind: "hero";
  id: string;
  name: string;
  mode: "ai" | "remix";
  description: string;
  createdAt: string;
  remix?: HeroRemix;
  sprite: Sprite;
  portrait: Sprite;
}

export interface EnemyArt {
  kind: "enemy";
  id: string;
  name: string;
  mode: "ai" | "remix";
  description: string;
  createdAt: string;
  remix?: EnemyRemix;
  chassis: string;
  folklore: string;
  stages: [Sprite, Sprite, Sprite];
  unlock: { level: number; territory: string };
  /** Came from a share code or file: the picture is used, and the player writes the quest. */
  shared?: boolean;
}

export type CustomArt = HeroArt | EnemyArt;

export interface CustomCatalog {
  heroes: HeroArt[];
  enemies: EnemyArt[];
  unlocks: Array<{ id: string; name: string; level: number; territory: string }>;
}

export function customArtDir(fcrpgRoot: string): string {
  return join(fcrpgRoot, "custom-art");
}

/** The only shape an art id may have. Ids become folder names, and share codes come from strangers. */
export function isArtId(kind: "hero" | "enemy", id: unknown): id is string {
  return typeof id === "string" && (kind === "hero" ? /^h-[a-z0-9-]{1,40}$/ : /^e-[a-z0-9-]{1,40}$/).test(id);
}

function artDir(fcrpgRoot: string, kind: "hero" | "enemy", id: string): string {
  if (!isArtId(kind, id)) throw new Error("That art has an id the game doesn't allow.");
  return join(customArtDir(fcrpgRoot), kind === "hero" ? "heroes" : "enemies", id);
}

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "art";
}

export function makeId(kind: "hero" | "enemy", name: string, seed: string): string {
  const base = slug(name).slice(0, 18);
  const tail = seed.replace(/[^a-z0-9]/gi, "").slice(-4).toLowerCase() || "0001";
  return `${kind === "hero" ? "h" : "e"}-${base}-${tail}`;
}

function writeJson(file: string, data: unknown): void {
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

export function saveHeroArt(fcrpgRoot: string, art: HeroArt): string {
  const dir = artDir(fcrpgRoot, "hero", art.id);
  mkdirSync(dir, { recursive: true });
  writeJson(join(dir, "meta.json"), { ...art, sprite: undefined, portrait: undefined, files: { sprite: "sprite.png", portrait: "portrait.png", grid: "sprite.json", portraitGrid: "portrait.json" } });
  writeJson(join(dir, "sprite.json"), art.sprite);
  writeJson(join(dir, "portrait.json"), art.portrait);
  writeFileSync(join(dir, "sprite.png"), spritePng(art.sprite));
  writeFileSync(join(dir, "portrait.png"), spritePng(art.portrait));
  writeCatalog(fcrpgRoot);
  return dir;
}

export function saveEnemyArt(fcrpgRoot: string, art: EnemyArt): string {
  const dir = artDir(fcrpgRoot, "enemy", art.id);
  mkdirSync(dir, { recursive: true });
  writeJson(join(dir, "meta.json"), { ...art, stages: undefined, files: { stage0: "stage0.png", stage1: "stage1.png", stage2: "stage2.png", grids: "stages.json" } });
  writeJson(join(dir, "stages.json"), art.stages);
  art.stages.forEach((s, i) => writeFileSync(join(dir, `stage${i}.png`), spritePng(s)));
  writeUnlocks(fcrpgRoot);
  writeCatalog(fcrpgRoot);
  return dir;
}

function listDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
}

export function loadHeroArt(fcrpgRoot: string, id: string): HeroArt | undefined {
  if (!isArtId("hero", id)) return undefined;
  const dir = artDir(fcrpgRoot, "hero", id);
  const metaFile = join(dir, "meta.json");
  if (!existsSync(metaFile) || !existsSync(join(dir, "sprite.json"))) return undefined;
  const meta = readJson<HeroArt>(metaFile);
  return { ...meta, kind: "hero", sprite: readJson<Sprite>(join(dir, "sprite.json")), portrait: readJson<Sprite>(join(dir, "portrait.json")) };
}

export function loadEnemyArt(fcrpgRoot: string, id: string): EnemyArt | undefined {
  if (!isArtId("enemy", id)) return undefined;
  const dir = artDir(fcrpgRoot, "enemy", id);
  const metaFile = join(dir, "meta.json");
  if (!existsSync(metaFile) || !existsSync(join(dir, "stages.json"))) return undefined;
  const meta = readJson<EnemyArt>(metaFile);
  const stages = readJson<[Sprite, Sprite, Sprite]>(join(dir, "stages.json"));
  return { ...meta, kind: "enemy", stages };
}

export function loadCatalog(fcrpgRoot: string): CustomCatalog {
  const root = customArtDir(fcrpgRoot);
  const heroes = listDirs(join(root, "heroes")).map((id) => loadHeroArt(fcrpgRoot, id)).filter((x): x is HeroArt => !!x);
  const enemies = listDirs(join(root, "enemies")).map((id) => loadEnemyArt(fcrpgRoot, id)).filter((x): x is EnemyArt => !!x);
  const unlocks = enemies.map((e) => ({ id: e.id, name: e.name, level: e.unlock.level, territory: e.unlock.territory }));
  return { heroes, enemies, unlocks };
}

export function findArt(fcrpgRoot: string, id: string): CustomArt | undefined {
  return loadHeroArt(fcrpgRoot, id) ?? loadEnemyArt(fcrpgRoot, id)
    ?? loadCatalog(fcrpgRoot).heroes.find((h) => h.name.toLowerCase() === id.toLowerCase())
    ?? loadCatalog(fcrpgRoot).enemies.find((e) => e.name.toLowerCase() === id.toLowerCase());
}

function writeUnlocks(fcrpgRoot: string): void {
  const dir = customArtDir(fcrpgRoot);
  mkdirSync(dir, { recursive: true });
  const enemies = listDirs(join(dir, "enemies")).map((id) => loadEnemyArt(fcrpgRoot, id)).filter((x): x is EnemyArt => !!x);
  writeJson(join(dir, "unlocks.json"), {
    rule: "Each forged enemy can unlock a new level or territory when it is first defeated.",
    unlocks: enemies.map((e) => ({ id: e.id, name: e.name, ...e.unlock })),
  });
}

function writeCatalog(fcrpgRoot: string): void {
  const dir = customArtDir(fcrpgRoot);
  mkdirSync(dir, { recursive: true });
  const cat = loadCatalog(fcrpgRoot);
  writeJson(join(dir, "index.json"), {
    heroes: cat.heroes.map((h) => ({ id: h.id, name: h.name, mode: h.mode })),
    enemies: cat.enemies.map((e) => ({ id: e.id, name: e.name, mode: e.mode, unlock: e.unlock })),
  });
}

export function unlockFor(name: string, seed: string): { level: number; territory: string } {
  let h = 0;
  for (const ch of `${name}|${seed}`) h = (h * 33 + ch.charCodeAt(0)) >>> 0;
  const territories = ["the Near Meadow", "the Rainwood", "the Old Keep", "the Far Shore", "the Code Depths"];
  return { level: 2 + (h % 8), territory: territories[h % territories.length]! };
}
