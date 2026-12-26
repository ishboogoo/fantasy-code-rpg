// Art Forge: dual-mode hero/enemy generation, persistence, sharing, and live-world install.

import { generateAiArt, hasImageKey, type ForgeKind } from "./ai.ts";
import { evolveEnemy, type Sprite } from "./convert.ts";
import {
  findArt, loadCatalog, makeId, saveEnemyArt, saveHeroArt, unlockFor,
  type CustomArt, type CustomCatalog, type EnemyArt, type HeroArt,
} from "./persist.ts";
import { parseEnemyRemix, parseHeroRemix, remixEnemy, remixHero } from "./remix.ts";
import { decodeShareCode, encodeShareCode, readArtShare, writeArtFile } from "./share.ts";
import { recruit } from "../roster.ts";
import type { Enemy, EnemyKind, World } from "../types.ts";

export type ForgeMode = "ai" | "remix";

export interface ForgePreview {
  kind: ForgeKind;
  mode: ForgeMode;
  name: string;
  description: string;
  message: string;
  hero?: HeroArt;
  enemy?: EnemyArt;
  fallback?: boolean;
}

function pickMode(mode: string | undefined, env: NodeJS.ProcessEnv): ForgeMode {
  if (mode === "ai" || mode === "remix") return mode;
  return hasImageKey(env) ? "ai" : "remix";
}

export async function previewForge(
  kind: ForgeKind,
  description: string,
  opts: { mode?: string; name?: string; seed?: string; env?: NodeJS.ProcessEnv; fetch?: typeof fetch } = {},
): Promise<ForgePreview> {
  const env = opts.env ?? process.env;
  let mode = pickMode(opts.mode, env);
  const name = opts.name;
  if (mode === "ai") {
    const ai = await generateAiArt(kind, description, { env, fetch: opts.fetch });
    if (!ai.ok) {
      mode = "remix";
      const remixed = previewRemix(kind, description, name, opts.seed);
      return { ...remixed, fallback: true, message: `${ai.message} Using Offline Remix instead.` };
    }
    if (kind === "hero") {
      const spec = parseHeroRemix(description, name, opts.seed);
      const id = makeId("hero", spec.name, spec.seed);
      const hero: HeroArt = {
        kind: "hero", id, name: spec.name, mode: "ai", description, createdAt: new Date().toISOString(),
        remix: spec, sprite: ai.sprite!, portrait: ai.portrait!,
      };
      return { kind, mode, name: spec.name, description, message: ai.message, hero };
    }
    const spec = parseEnemyRemix(description, name, opts.seed);
    const id = makeId("enemy", spec.name, spec.seed);
    const stages = ai.stages ?? evolveEnemy(ai.sprite!);
    const enemy: EnemyArt = {
      kind: "enemy", id, name: spec.name, mode: "ai", description, createdAt: new Date().toISOString(),
      remix: spec, chassis: spec.chassis, folklore: spec.folklore, stages, unlock: unlockFor(spec.name, spec.seed),
    };
    return { kind, mode, name: spec.name, description, message: ai.message, enemy };
  }
  return previewRemix(kind, description, name, opts.seed);
}

function previewRemix(kind: ForgeKind, description: string, name?: string, seed?: string): ForgePreview {
  if (kind === "hero") {
    const spec = parseHeroRemix(description, name, seed);
    const out = remixHero(spec);
    const id = makeId("hero", spec.name, spec.seed);
    const hero: HeroArt = {
      kind: "hero", id, name: spec.name, mode: "remix", description, createdAt: new Date().toISOString(),
      remix: spec, sprite: out.sprite, portrait: out.portrait,
    };
    return { kind, mode: "remix", name: spec.name, description, message: "Forged offline with the Remix Kit.", hero };
  }
  const spec = parseEnemyRemix(description, name, seed);
  const out = remixEnemy(spec);
  const id = makeId("enemy", spec.name, spec.seed);
  const enemy: EnemyArt = {
    kind: "enemy", id, name: spec.name, mode: "remix", description, createdAt: new Date().toISOString(),
    remix: spec, chassis: spec.chassis, folklore: spec.folklore, stages: out.stages, unlock: unlockFor(spec.name, spec.seed),
  };
  return { kind, mode: "remix", name: spec.name, description, message: "Forged offline with the Remix Kit.", enemy };
}

export function installArt(fcrpgRoot: string, art: CustomArt, world?: World): CustomArt {
  if (art.kind === "hero") saveHeroArt(fcrpgRoot, art);
  else saveEnemyArt(fcrpgRoot, art);
  if (world) applyCustomArt(world, fcrpgRoot);
  return art;
}

export async function forgeAndSave(
  fcrpgRoot: string,
  kind: ForgeKind,
  description: string,
  opts: { mode?: string; name?: string; seed?: string; env?: NodeJS.ProcessEnv; fetch?: typeof fetch; world?: World } = {},
): Promise<ForgePreview> {
  const preview = await previewForge(kind, description, opts);
  const art = preview.hero ?? preview.enemy;
  if (!art) throw new Error(preview.message);
  installArt(fcrpgRoot, art, opts.world);
  return preview;
}

const CHASSIS_KIND: Record<string, EnemyKind> = {
  slime: "slime", goblin: "goblin", orc: "orc", golem: "golem", wyvern: "wyvern", lich: "lich", mimic: "mimic", dragon: "dragon",
};

/** Load forged heroes into the party roster and forged enemies onto the quest board. */
export function applyCustomArt(world: World, fcrpgRoot: string): CustomCatalog {
  const cat = loadCatalog(fcrpgRoot);
  for (const h of cat.heroes) {
    const existing = world.party.find((c) => c.id === h.id || c.look?.custom === h.id);
    if (existing) {
      existing.look = { ...existing.look, custom: h.id, race: h.remix?.race ?? existing.look?.race, build: h.remix?.build ?? existing.look?.build };
      continue;
    }
    if (world.party.some((c) => c.id === h.id)) continue;
    try {
      recruit(world, h.name, "mock", (h.remix?.job as "fighter") || "fighter", {
        id: h.id,
        look: { race: h.remix?.race ?? "human", build: h.remix?.build ?? "feminine", custom: h.id },
      });
    } catch {
      // Name already taken: keep the art on disk; the Tavern still lists it.
    }
  }
  for (const e of cat.enemies) {
    if (world.enemies.some((q) => q.id === e.id || q.custom === e.id)) {
      const q = world.enemies.find((x) => x.id === e.id || x.custom === e.id)!;
      q.custom = e.id;
      continue;
    }
    const kind = CHASSIS_KIND[e.chassis] ?? "goblin";
    const quest: Enemy = {
      id: e.id, name: e.name, kind, custom: e.id, level: e.unlock.level,
      // A shared monster brings its picture and its name. What it stands for is the player's to write, so the
      // sharer's own words never reach a hero.
      ...(e.shared ? { description: `${e.name}, a monster from a share code.`, request: e.name, approved: false, questions: [`What should the party do to beat ${e.name}?`] }
        : { description: e.folklore || e.description, request: e.description, approved: true }),
      status: "lurking", budget: { gold: 1, maxTurns: 12 },
      criteria: [
        { id: "works", description: "The real fix is done", proof: "judge", met: false },
        { id: "proof", description: "You can see the proof", proof: "human", met: false },
      ],
    };
    world.enemies.push(quest);
  }
  return cat;
}

export function catalogForClient(fcrpgRoot: string): Record<string, unknown> {
  const cat = loadCatalog(fcrpgRoot);
  const heroes: Record<string, { id: string; name: string; sprite: Sprite; portrait: Sprite }> = {};
  const enemies: Record<string, { id: string; name: string; stages: Sprite[]; unlock: EnemyArt["unlock"] }> = {};
  for (const h of cat.heroes) heroes[h.id] = { id: h.id, name: h.name, sprite: h.sprite, portrait: h.portrait };
  for (const e of cat.enemies) enemies[e.id] = { id: e.id, name: e.name, stages: e.stages, unlock: e.unlock };
  return { heroes, enemies, unlocks: cat.unlocks };
}

export function exportArt(fcrpgRoot: string, id: string, file?: string): { art: CustomArt; code: string; file?: string } {
  const art = findArt(fcrpgRoot, id);
  if (!art) throw new Error(`No forged art named ${id}.`);
  const code = encodeShareCode(art);
  if (file) writeArtFile(file, art);
  return { art, code, file };
}

export function importArt(fcrpgRoot: string, input: string, world?: World): CustomArt {
  const art = readArtShare(input);
  return installArt(fcrpgRoot, art.kind === "enemy" ? { ...art, shared: true } : art, world);
}

export { decodeShareCode, encodeShareCode, findArt, loadCatalog, readArtShare };
export type { CustomArt, CustomCatalog, EnemyArt, HeroArt };
