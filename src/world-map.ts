// Ever-growing overworld: named territories arranged outward from Guild Town.
// New enemy species, evolution stages, cleared quests, and custom-forged art
// lift the fog of war and add the next connected level. State lives in
// `.fcrpg/world-map.json` so the Chronicle stays readable with `cat`.

import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { enemyStage, keptVictory } from "./enemies.ts";
import type { Enemy, EnemyKind, World } from "./types.ts";
import { writeIfChanged } from "./write-if-changed.ts";

export type Biome =
  | "town" | "meadow" | "forest" | "marsh" | "stronghold" | "crags"
  | "quarry" | "catacombs" | "vault" | "caldera" | "frontier";

export interface Territory {
  id: string;
  level: number;
  name: string;
  biome: Biome;
  guardianKind: string;
  guardianName: string;
  x: number;
  y: number;
  unlocked: boolean;
  explored: boolean;
  cleared: boolean;
  fog: boolean;
  questsCleared: number;
  questsTotal: number;
  connectedTo: string[];
  custom: boolean;
  questHook: string | null;
}

export interface UnlockBanner {
  id: string;
  level: number;
  name: string;
}

export interface WorldMapState {
  version: 1;
  current: string;
  unlocked: string[];
  explored: string[];
  fog: string[];
  territories: Territory[];
  seenSpecies: string[];
  pendingUnlocks: UnlockBanner[];
}

export interface WorldMapView extends WorldMapState {
  width: number;
  height: number;
}

const STANDARD_KINDS: EnemyKind[] = ["slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon"];

const CANON: Array<{
  id: string; level: number; name: string; biome: Biome; guardianKind: string; guardianName: string;
}> = [
  { id: "guild-town", level: 0, name: "Guild Town", biome: "town", guardianKind: "", guardianName: "" },
  { id: "starter-meadow", level: 1, name: "Starter Meadow", biome: "meadow", guardianKind: "slime", guardianName: "Slime" },
  { id: "goblin-hollow", level: 2, name: "Goblin Hollow", biome: "forest", guardianKind: "goblin", guardianName: "Goblin" },
  { id: "slime-marsh", level: 3, name: "Slime Marsh", biome: "marsh", guardianKind: "slime", guardianName: "Slime" },
  { id: "orc-stronghold", level: 4, name: "Orc Stronghold", biome: "stronghold", guardianKind: "orc", guardianName: "Orc" },
  { id: "wyvern-crags", level: 5, name: "Wyvern Crags", biome: "crags", guardianKind: "wyvern", guardianName: "Wyvern" },
  { id: "golem-quarry", level: 6, name: "Golem Quarry", biome: "quarry", guardianKind: "golem", guardianName: "Golem" },
  { id: "lich-catacombs", level: 7, name: "Lich Catacombs", biome: "catacombs", guardianKind: "lich", guardianName: "Lich" },
  { id: "mimic-vault", level: 8, name: "Mimic Vault", biome: "vault", guardianKind: "mimic", guardianName: "Mimic" },
  { id: "dragon-caldera", level: 9, name: "Dragon Caldera", biome: "caldera", guardianKind: "dragon", guardianName: "Dragon" },
];

const KIND_HOME: Record<string, string> = {
  slime: "starter-meadow",
  goblin: "goblin-hollow",
  orc: "orc-stronghold",
  wyvern: "wyvern-crags",
  golem: "golem-quarry",
  lich: "lich-catacombs",
  mimic: "mimic-vault",
  dragon: "dragon-caldera",
};

const FRONTIER_BIOMES: Biome[] = ["frontier", "crags", "marsh", "caldera", "vault", "forest"];
const FRONTIER_NAMES = [
  "Arcane Frontier", "Mistwalk Reach", "Rune Barrens", "Echo Steppe", "Glass Fen",
  "Storm Shelf", "Night Orchard", "Cinder Vale", "Hollowmere", "Starfall Rim",
];

const ART_EXT = /\.(png|jpe?g|gif|webp|json)$/i;

export function worldMapFile(root: string): string {
  return join(root, "world-map.json");
}

export function customArtDir(root: string): string {
  return join(root, "custom-art");
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Spiral outward from Guild Town so later levels sit farther from the walls. */
export function territoryPoint(level: number): { x: number; y: number } {
  if (level <= 0) return { x: 220, y: 180 };
  const angle = -Math.PI / 2 + (level - 1) * 0.72;
  const radius = 78 + level * 34;
  return { x: Math.round(220 + Math.cos(angle) * radius), y: Math.round(180 + Math.sin(angle) * radius) };
}

function blankTerritory(partial: Omit<Territory, "unlocked" | "explored" | "cleared" | "fog" | "questsCleared" | "questsTotal" | "connectedTo" | "custom" | "questHook"> & Partial<Territory>): Territory {
  return {
    unlocked: false, explored: false, cleared: false, fog: true,
    questsCleared: 0, questsTotal: 0, connectedTo: [], custom: false, questHook: null,
    ...partial,
  };
}

export function initialWorldMap(): WorldMapState {
  const territories = CANON.map((c) => {
    const p = territoryPoint(c.level);
    return blankTerritory({ ...c, x: p.x, y: p.y });
  });
  const town = territories[0]!;
  const meadow = territories[1]!;
  town.unlocked = true; town.explored = true; town.fog = false;
  meadow.unlocked = true; meadow.explored = true; meadow.fog = false;
  territories[2]!.fog = true;
  linkChain(territories);
  return {
    version: 1,
    current: "guild-town",
    unlocked: ["guild-town", "starter-meadow"],
    explored: ["guild-town", "starter-meadow"],
    fog: territories.filter((t) => t.fog).map((t) => t.id),
    territories,
    seenSpecies: [],
    pendingUnlocks: [],
  };
}

function linkChain(territories: Territory[]): void {
  const ordered = territories.slice().sort((a, b) => a.level - b.level);
  for (const t of territories) t.connectedTo = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i]!, b = ordered[i + 1]!;
    a.connectedTo.push(b.id);
    b.connectedTo.push(a.id);
  }
}

export function loadWorldMap(root: string): WorldMapState {
  const file = worldMapFile(root);
  if (!existsSync(file)) return initialWorldMap();
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as WorldMapState;
    if (!raw || raw.version !== 1 || !Array.isArray(raw.territories)) return initialWorldMap();
    raw.pendingUnlocks ??= [];
    raw.seenSpecies ??= [];
    raw.unlocked ??= [];
    raw.explored ??= [];
    raw.fog ??= [];
    raw.current ??= "guild-town";
    return raw;
  } catch {
    return initialWorldMap();
  }
}

export function saveWorldMap(root: string, map: WorldMapState): void {
  mkdirSync(root, { recursive: true });
  writeIfChanged(worldMapFile(root), JSON.stringify(map, null, 2) + "\n");
}

export function listCustomArt(root: string): string[] {
  const dir = customArtDir(root);
  if (!existsSync(dir)) return [];
  const names = new Set<string>();
  for (const f of readdirSync(dir)) {
    if (ART_EXT.test(f) && !f.startsWith(".")) names.add(f.replace(ART_EXT, ""));
  }
  const enemiesDir = join(dir, "enemies");
  if (existsSync(enemiesDir)) {
    for (const id of readdirSync(enemiesDir)) {
      if (!id.startsWith(".") && existsSync(join(enemiesDir, id, "meta.json"))) names.add(id);
    }
  }
  const unlocksFile = join(dir, "unlocks.json");
  if (existsSync(unlocksFile)) {
    try {
      const raw = JSON.parse(readFileSync(unlocksFile, "utf8")) as { unlocks?: Array<{ id?: string; name?: string }> };
      for (const u of raw.unlocks ?? []) if (u.id) names.add(u.id);
    } catch { /* ignore a half-written unlocks file */ }
  }
  return [...names].filter(Boolean).sort();
}

function isStandardKind(kind: string): kind is EnemyKind {
  return (STANDARD_KINDS as string[]).includes(kind);
}

function speciesOf(enemy: Enemy): string {
  if (enemy.custom) return `custom:${enemy.custom}`;
  if (isStandardKind(enemy.kind)) return enemy.kind;
  return `forged:${enemy.kind || enemy.name || enemy.id}`;
}

function titleCase(s: string): string {
  return s.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function ensureTerritory(map: WorldMapState, spec: { id: string; level: number; name: string; biome: Biome; guardianKind: string; guardianName: string; custom?: boolean }): Territory {
  let t = map.territories.find((x) => x.id === spec.id);
  if (t) return t;
  const p = territoryPoint(spec.level);
  t = blankTerritory({ ...spec, x: p.x, y: p.y, custom: !!spec.custom });
  map.territories.push(t);
  return t;
}

function unlock(map: WorldMapState, id: string, announce: boolean): void {
  const t = map.territories.find((x) => x.id === id);
  if (!t) return;
  const was = t.unlocked;
  t.unlocked = true;
  t.fog = false;
  t.explored = true;
  if (!map.unlocked.includes(id)) map.unlocked.push(id);
  if (!map.explored.includes(id)) map.explored.push(id);
  if (!was && announce && t.level > 0) {
    map.pendingUnlocks.push({ id: t.id, level: t.level, name: t.name });
  }
}

function fogNext(map: WorldMapState): void {
  const maxUnlocked = Math.max(0, ...map.territories.filter((t) => t.unlocked).map((t) => t.level));
  const nextLevel = maxUnlocked + 1;
  let next = map.territories.find((t) => t.level === nextLevel);
  if (!next && nextLevel >= 10) {
    next = makeFrontier(map, nextLevel, `fog-${nextLevel}`, "Unknown Frontier");
  }
  if (!next && nextLevel <= 9) next = map.territories.find((t) => t.level === nextLevel);
  for (const t of map.territories) {
    if (t.unlocked) { t.fog = false; continue; }
    const besideOpen = t.connectedTo.some((id) => map.territories.find((x) => x.id === id)?.unlocked);
    t.fog = besideOpen || t.level <= nextLevel + 1;
  }
}

function makeFrontier(map: WorldMapState, level: number, key: string, guardianName: string): Territory {
  const id = `frontier-${level}`;
  const existing = map.territories.find((t) => t.id === id);
  if (existing) {
    if (guardianName && existing.guardianName === "Unknown Frontier") existing.guardianName = guardianName;
    return existing;
  }
  const h = hash(key + ":" + level);
  const biome = FRONTIER_BIOMES[h % FRONTIER_BIOMES.length]!;
  const name = `${FRONTIER_NAMES[h % FRONTIER_NAMES.length]} ${level}`;
  return ensureTerritory(map, {
    id, level, name, biome, guardianKind: key,
    guardianName, custom: true,
  });
}

function questsFor(world: World, territory: Territory): Enemy[] {
  if (territory.id === "guild-town") return [];
  if (territory.custom) {
    const key = territory.guardianKind;
    return world.enemies.filter((e) => speciesOf(e) === key || e.id === key || e.name === territory.guardianName);
  }
  if (territory.id === "starter-meadow") return world.enemies.filter((e) => e.kind === "slime" && e.level <= 1);
  if (territory.id === "slime-marsh") return world.enemies.filter((e) => e.kind === "slime" && e.level > 1);
  return world.enemies.filter((e) => e.kind === territory.guardianKind);
}

function refreshProgress(map: WorldMapState, world: World): void {
  for (const t of map.territories) {
    const qs = questsFor(world, t);
    t.questsTotal = qs.length;
    t.questsCleared = qs.filter((e) => e.status === "defeated" || world.battles.some((b) => b.enemyId === e.id && keptVictory(b))).length;
    t.cleared = t.unlocked && t.questsTotal > 0 && t.questsCleared >= t.questsTotal;
    const open = qs.find((e) => e.status !== "defeated" && e.status !== "escaped" && e.status !== "fled");
    t.questHook = open?.id ?? qs[0]?.id ?? null;
    if (t.cleared) t.explored = true;
  }
}

function highestEvolution(world: World, kind: string): number {
  let max = 0;
  for (const e of world.enemies) {
    if (e.kind !== kind && speciesOf(e) !== kind) continue;
    max = Math.max(max, enemyStage(world, e.id));
  }
  return max;
}

/**
 * Read the guild and custom art, then unlock every territory those discoveries earn.
 * Safe to call on every map or state request: unlocks only move forward.
 */
export function syncWorldMap(root: string, world: World): WorldMapState {
  const map = loadWorldMap(root);
  for (const c of CANON) {
    const p = territoryPoint(c.level);
    ensureTerritory(map, { ...c, ...p });
  }

  const discovered = new Set<string>();
  for (const e of world.enemies) discovered.add(speciesOf(e));
  for (const name of listCustomArt(root)) discovered.add(`custom:${name}`);

  const announce = map.seenSpecies.length > 0 || world.enemies.length > 0 || listCustomArt(root).length > 0;

  for (const species of discovered) {
    const firstSight = !map.seenSpecies.includes(species);
    if (firstSight) map.seenSpecies.push(species);

    if (isStandardKind(species)) {
      const home = KIND_HOME[species]!;
      unlock(map, home, announce && firstSight);
      if (species === "slime") unlock(map, "slime-marsh", announce && firstSight && map.unlocked.includes("starter-meadow"));
      const stage = highestEvolution(world, species);
      if (stage >= 1) {
        const homeT = map.territories.find((t) => t.id === home);
        const next = map.territories.find((t) => t.level === (homeT?.level ?? 1) + 1);
        if (next) unlock(map, next.id, announce);
      }
      if (stage >= 2) {
        const homeT = map.territories.find((t) => t.id === home);
        const next2 = map.territories.find((t) => t.level === (homeT?.level ?? 1) + 2);
        if (next2) unlock(map, next2.id, announce);
      }
    } else {
      const existing = map.territories.find((t) => t.guardianKind === species);
      if (existing) {
        unlock(map, existing.id, false);
      } else {
        const nextLevel = Math.max(10, Math.max(0, ...map.territories.filter((t) => t.unlocked).map((t) => t.level)) + 1);
        const label = titleCase(species.replace(/^(custom|forged):/, ""));
        const node = makeFrontier(map, nextLevel, species, label);
        unlock(map, node.id, announce && firstSight);
      }
    }
  }

  refreshProgress(map, world);

  // Clearing a territory opens the road to the next canonical or frontier level.
  const clearedLevels = map.territories.filter((t) => t.cleared).map((t) => t.level);
  for (const lv of clearedLevels) {
    const next = map.territories.find((t) => t.level === lv + 1);
    if (next) unlock(map, next.id, announce);
    else if (lv >= 9) {
      const frontier = makeFrontier(map, lv + 1, `cleared-${lv}`, "Frontier Guardian");
      unlock(map, frontier.id, announce);
    }
  }

  // Keep the starter road open even in an empty guild.
  unlock(map, "guild-town", false);
  unlock(map, "starter-meadow", false);

  linkChain(map.territories);
  fogNext(map);
  map.unlocked = map.territories.filter((t) => t.unlocked).map((t) => t.id);
  map.explored = map.territories.filter((t) => t.explored).map((t) => t.id);
  map.fog = map.territories.filter((t) => t.fog && !t.unlocked).map((t) => t.id);
  if (!map.territories.some((t) => t.id === map.current && t.unlocked)) map.current = "guild-town";
  saveWorldMap(root, map);
  return map;
}

/** Where a quest's monster lives: a land's id, or the species for a land beyond the nine known ones. */
export function landOf(enemy: Enemy): string {
  const species = speciesOf(enemy);
  if (!isStandardKind(species)) return species;
  if (species === "slime" && enemy.level > 1) return "slime-marsh";
  return KIND_HOME[species]!;
}

/** Lands whose every quest is done, with at least one of them really won in battle. */
export function clearedLands(world: World): string[] {
  const won = new Set(world.battles.filter(keptVictory).map((b) => b.enemyId));
  const lands = new Map<string, Enemy[]>();
  for (const e of world.enemies) lands.set(landOf(e), [...(lands.get(landOf(e)) ?? []), e]);
  return [...lands].filter(([, quests]) => quests.some((q) => won.has(q.id)) && quests.every((q) => won.has(q.id) || q.status === "defeated")).map(([id]) => id);
}

export function worldMapView(map: WorldMapState): WorldMapView {
  const xs = map.territories.map((t) => t.x);
  const ys = map.territories.map((t) => t.y);
  const width = Math.max(480, Math.max(...xs, 220) + 120);
  const height = Math.max(320, Math.max(...ys, 180) + 120);
  return { ...map, width, height };
}

export function selectTerritory(root: string, world: World, id: string): WorldMapState {
  const map = syncWorldMap(root, world);
  const t = map.territories.find((x) => x.id === id);
  if (!t) throw new Error("No such territory.");
  if (!t.unlocked) throw new Error("That territory is still under fog.");
  map.current = id;
  t.explored = true;
  if (!map.explored.includes(id)) map.explored.push(id);
  saveWorldMap(root, map);
  return map;
}

export function expandWorldMap(root: string, world: World, opts: { ack?: boolean; frontier?: boolean } = {}): WorldMapState {
  const map = syncWorldMap(root, world);
  if (opts.frontier) {
    const nextLevel = Math.max(10, Math.max(0, ...map.territories.map((t) => t.level)) + 1);
    const node = makeFrontier(map, nextLevel, `expand-${nextLevel}`, "Frontier Guardian");
    unlock(map, node.id, true);
    linkChain(map.territories);
    fogNext(map);
  }
  if (opts.ack) map.pendingUnlocks = [];
  saveWorldMap(root, map);
  return map;
}

export function ackWorldMap(root: string, world: World): WorldMapState {
  return expandWorldMap(root, world, { ack: true });
}
