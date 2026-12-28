// Art Forge: heroes and enemies from an image AI, a wired hero's picks or the player's words, persistence, sharing, and live-world install.

import { fitPicture, generateAiArt, hasImageKey, type AiResult, type ForgeKind } from "./ai.ts";
import type { Sprite } from "./convert.ts";
import {
  findArt, loadCatalog, makeId, saveEnemyArt, saveHeroArt, unlockFor,
  type CustomArt, type CustomCatalog, type EnemyArt, type HeroArt,
} from "./persist.ts";
import { readRecipes, recipePrompt, TAKES } from "./recipe.ts";
import {
  nextSeed, parseEnemyRemix, parseHeroRemix, remixEnemy, remixHero,
  type EnemyChoice, type EnemyRemix, type HeroChoice, type HeroRemix,
} from "./remix.ts";
import { SHELF_FOES, SHELF_HEROES } from "./shelf.ts";
import { decodeShareCode, encodeShareCode, readArtShare, writeArtFile } from "./share.ts";
import { checkStyle } from "./style.ts";
import { recruit } from "../roster.ts";
import type { Enemy, EnemyKind, World } from "../types.ts";

/** Who makes the art: an image AI, a wired hero picking the game's parts, or the player's own words picking them. */
export type ForgeMode = "ai" | "guided" | "remix";

/** Pieces shown at once on the ready-made shelf. */
const SHELF_PAGE = 8;

/** Ask a wired hero one question and get its text back. The caller decides which hero, and pays for it. */
export type Guide = (prompt: string) => Promise<{ text: string; by: string }>;

export interface ForgePreview {
  kind: ForgeKind;
  mode: ForgeMode;
  name: string;
  description: string;
  message: string;
  hero?: HeroArt;
  enemy?: EnemyArt;
  /** Every version made, best guess first. `hero` or `enemy` is the first one. */
  takes: CustomArt[];
  fallback?: boolean;
}

export interface ForgeOptions {
  mode?: string;
  name?: string;
  seed?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  guide?: Guide;
}

function pickMode(mode: string | undefined, env: NodeJS.ProcessEnv, guide?: Guide): ForgeMode {
  if (mode === "ai" || mode === "guided" || mode === "remix") return mode;
  return guide ? "guided" : hasImageKey(env) ? "ai" : "remix";
}

function heroArt(spec: HeroRemix, mode: "ai" | "remix", face?: Sprite): HeroArt {
  const out = remixHero(spec);
  return {
    kind: "hero", id: makeId("hero", spec.name, spec.seed), name: spec.name, mode, description: spec.description, createdAt: new Date().toISOString(),
    remix: out.spec, sprite: out.sprite, portrait: face ?? out.portrait,
  };
}

function enemyArt(spec: EnemyRemix, mode: "ai" | "remix", painted?: [Sprite, Sprite, Sprite]): EnemyArt {
  return {
    kind: "enemy", id: makeId("enemy", spec.name, spec.seed), name: spec.name, mode, description: spec.description, createdAt: new Date().toISOString(),
    remix: spec, chassis: spec.chassis, folklore: spec.folklore, stages: painted ?? remixEnemy(spec).stages, unlock: unlockFor(spec.name, spec.seed),
  };
}

/** Three versions from the game's own parts. What was asked for stays the same in all of them; what was left open changes. */
function fromParts(kind: ForgeKind, description: string, opts: ForgeOptions, choices: Array<HeroChoice | EnemyChoice> = []): CustomArt[] {
  const takes: CustomArt[] = [];
  const first = kind === "hero" ? parseHeroRemix(description, opts.name, opts.seed) : parseEnemyRemix(description, opts.name, opts.seed);
  for (let i = 0; i < TAKES; i++) {
    // The first take keeps the caller's own seed: parsing with first.seed would roll everything a second time.
    const seed = i ? nextSeed(first.seed, i) : opts.seed, choice = choices[i];
    if (kind === "hero") {
      const was = { ...first, ...choices[0] } as HeroRemix;
      // The same person each time: only colours nobody asked for are rolled again.
      const keep: HeroChoice = i ? { race: was.race, job: was.job, build: was.build, skin: was.skin, companion: was.companion } : {};
      const spec = parseHeroRemix(description, i ? first.name : opts.name, seed, (choice as HeroChoice | undefined) ?? keep);
      // The first take wears the portrait as painted. The others may try the hair they rolled.
      takes.push(heroArt(i ? { ...spec, hairChosen: true } : spec, "remix"));
    } else {
      const was = { ...first, ...choices[0] } as EnemyRemix;
      takes.push(enemyArt(parseEnemyRemix(description, opts.name?.trim() || undefined, seed, (choice as EnemyChoice | undefined) ?? (i ? { chassis: was.chassis } : {})), "remix"));
    }
  }
  return takes;
}

function preview(kind: ForgeKind, mode: ForgeMode, description: string, takes: CustomArt[], message: string, fallback = false): ForgePreview {
  const art = takes[0]!;
  return {
    kind, mode, name: art.name, description, message, takes,
    ...(art.kind === "hero" ? { hero: art } : { enemy: art }), ...(fallback ? { fallback } : {}),
  };
}

/** Show a painted picture, or versions made from parts when there is none that fits. */
function painted(kind: ForgeKind, description: string, ai: AiResult, opts: ForgeOptions): ForgePreview {
  if (!ai.ok) return preview(kind, "remix", description, fromParts(kind, description, opts), `${ai.message} These were made from the game's own parts instead.`, true);
  const art = kind === "hero"
    ? heroArt(parseHeroRemix(description, opts.name, opts.seed), "ai", ai.portrait)
    : enemyArt(parseEnemyRemix(description, opts.name, opts.seed), "ai", ai.stages);
  return preview(kind, "ai", description, [art], ai.message);
}

/** The last step for a free online picture: the browser has turned it into a PNG, whatever the service sent. */
export function previewPicture(kind: ForgeKind, description: string, png: Buffer | undefined, painter: string, opts: ForgeOptions = {}): ForgePreview {
  let ai: AiResult;
  try { ai = png ? fitPicture(kind, png, painter) : { ok: false, message: painter }; }
  catch { ai = { ok: false, message: `The picture from ${painter} could not be read.` }; }
  return painted(kind, description, ai, opts);
}

export async function previewForge(kind: ForgeKind, description: string, opts: ForgeOptions = {}): Promise<ForgePreview> {
  const env = opts.env ?? process.env;
  const mode = pickMode(opts.mode, env, opts.guide);
  if (mode === "ai") {
    return painted(kind, description, await generateAiArt(kind, description, { env, fetch: opts.fetch }), opts);
  }
  if (mode === "guided") {
    let why = "No hero is wired to an AI yet.";
    if (opts.guide) {
      try {
        const reply = await opts.guide(recipePrompt(kind, description));
        const choices = kind === "hero" ? readRecipes("hero", reply.text) : readRecipes("enemy", reply.text);
        if (choices.length) return preview(kind, mode, description, fromParts(kind, description, opts, choices), `${reply.by} picked the parts.`);
        why = `${reply.by}'s answer had no parts the game knows.`;
      } catch (e) { why = e instanceof Error ? e.message : String(e); }
    }
    return preview(kind, "remix", description, fromParts(kind, description, opts), `${why} Your own words picked the parts instead.`, true);
  }
  return preview(kind, "remix", description, fromParts(kind, description, opts), "Made from the game's own parts.");
}

/** One page of the ready-made shelf, drawn on the spot. */
export function shelf(kind: ForgeKind, page = 0, language: "en" | "ja" = "en"): { arts: CustomArt[]; about: string[]; page: number; pages: number } {
  const all = kind === "hero" ? SHELF_HEROES : SHELF_FOES;
  const pages = Math.ceil(all.length / SHELF_PAGE), at = Math.min(pages - 1, Math.max(0, Math.floor(page) || 0));
  const some = all.slice(at * SHELF_PAGE, (at + 1) * SHELF_PAGE);
  const arts = some.map((s) => {
    const name = language === "ja" ? s.ja : s.name;
    const art = "race" in s ? heroArt(parseHeroRemix(s.about, name, s.id, s), "remix") : enemyArt(parseEnemyRemix(s.about, name, s.id, s), "remix");
    return { ...art, id: `${kind === "hero" ? "h" : "e"}-shelf-${s.id}` };
  });
  return { arts, about: some.map((s) => s.about), page: at, pages };
}

/** Why shared art might look out of place here, or nothing when it fits. A note, not a refusal: the choice is the player's. */
export function styleNote(art: CustomArt): string {
  const looks = art.kind === "hero" ? [checkStyle(art.sprite, "hero"), checkStyle(art.portrait, "portrait")] : art.stages.map((s) => checkStyle(s, "enemy"));
  return [...new Set(looks.flatMap((l) => l.reasons))].join("; ");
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
  opts: ForgeOptions & { world?: World } = {},
): Promise<ForgePreview> {
  const made = await previewForge(kind, description, opts);
  installArt(fcrpgRoot, made.takes[0]!, opts.world);
  return made;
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
