// A recipe is a short list of the game's own parts. The player's wired AI reads a description and picks them;
// the game draws the result. The AI's reply is data from outside: only known parts are read, everything else is ignored.

import { DYES, BUILDS, CHASSIS, COMPANIONS, JOBS, RACES, type EnemyChoice, type HeroChoice } from "./remix.ts";
import type { RampName } from "./palette.ts";

/** What the colour names look like, for a model that has never seen the palette. */
const LOOKS: Record<string, string> = {
  ink: "near black", night: "deep navy", steel: "silver to white", ember: "red to orange", forest: "green", gold: "gold to yellow", ocean: "blue to sky blue",
  arcane: "purple", earth: "brown", rose: "pink", code: "neon green", skin: "light skin", umber: "tan skin",
};
const SKINS = ["skin", "umber", "earth", "forest", "steel", "arcane"] as const satisfies readonly RampName[];
export const TAKES = 3;

const colours = (list: readonly string[]) => list.map((c) => `${c} (${LOOKS[c]})`).join(", ");

export function recipePrompt(kind: "hero" | "enemy", description: string): string {
  const parts = kind === "hero"
    ? [
      `"race": one of ${RACES.join(", ")}`,
      `"job": one of fighter (sword and armour), mage (robe, pointed hat, staff), cleric (long robe, mace), thief (hood, dagger), bard (lute, long dress coat)`,
      `"build": ${BUILDS.join(" or ")}`,
      `"hair", "outfit", "cape": each one of ${colours(DYES)}`,
      `"skin": one of ${SKINS.map((c) => (c === "earth" ? "earth (dark brown skin)" : c === "forest" ? "forest (green scales)" : c === "steel" ? "steel (metal)" : c === "arcane" ? "arcane (purple)" : `${c} (${LOOKS[c]})`)).join(", ")}`,
      `"companion": one of ${COMPANIONS.join(", ")}`,
    ]
    : [
      `"chassis": one of slime, goblin, orc, golem (stone giant), wyvern, lich (robed skeleton), mimic (toothed chest), dragon, hydra (three heads), kasa (one-eyed umbrella), ouroboros (snake ring), wisp (ghost flame), kitsune (nine-tailed fox), chimera (lion, goat, snake), phoenix, sphinx, nurikabe (living wall)`,
      `"palette" (its body), "aura" (glow of its second stage), "crest" (glow of its last stage): each one of ${colours(DYES)}`,
    ];
  return [
    `[ARTIST] You pick parts for a ${kind === "hero" ? "hero" : "monster"} in a 16-bit role-playing game. The game draws it from your picks. Do not open files, run commands or write code.`,
    `The player's description, between the lines:`,
    "---",
    description.trim().slice(0, 600),
    "---",
    "Choose the closest parts:",
    ...parts.map((p) => `- ${p}`),
    `Give ${TAKES} takes. The first is the most faithful. The other two keep everything the player said and change only what they left open.`,
    "Pick colours that stand apart from each other and from a dark battlefield.",
    `Reply with JSON only: {"takes": [{...}, {...}, {...}]}`,
  ].join("\n");
}

function known<T extends string>(list: readonly T[], value: unknown): T | undefined {
  return typeof value === "string" ? list.find((x) => x === value.trim().toLowerCase()) : undefined;
}

/** Drop the undefined entries, so a missing part falls back to the player's words. */
function said<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function heroChoice(r: Record<string, unknown>): HeroChoice {
  return said({
    race: known(RACES, r.race), job: known(JOBS, r.job), build: known(BUILDS, r.build), hair: known(DYES, r.hair), skin: known(SKINS, r.skin),
    outfit: known(DYES, r.outfit), cape: known(DYES, r.cape), companion: known(COMPANIONS, r.companion),
  });
}

function enemyChoice(r: Record<string, unknown>): EnemyChoice {
  return said({ chassis: known(CHASSIS, r.chassis), palette: known(DYES, r.palette), crest: known(DYES, r.crest), aura: known(DYES, r.aura) });
}

/** The outermost JSON object in a reply, whatever chatter or code fence is around it. */
function outerJson(text: string): unknown {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end < start) return undefined;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return undefined; }
}

/** Read an AI's reply. Returns nothing unless at least one take names the main part, so chatter never counts as a recipe. */
export function readRecipes(kind: "hero", reply: string): HeroChoice[];
export function readRecipes(kind: "enemy", reply: string): EnemyChoice[];
export function readRecipes(kind: "hero" | "enemy", reply: string): Array<HeroChoice | EnemyChoice> {
  const raw = outerJson(reply.slice(0, 20_000));
  if (!raw || typeof raw !== "object") return [];
  const takes = (raw as { takes?: unknown }).takes;
  const list = Array.isArray(takes) ? takes : [raw];
  return list.slice(0, TAKES)
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r))
    .map((r) => (kind === "hero" ? heroChoice(r) : enemyChoice(r)))
    .filter((c) => (kind === "hero" ? "job" in c || "race" in c : "chassis" in c));
}
