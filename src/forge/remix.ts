// Offline art from the game's own pieces: bodies, faces and monsters by race, job and colour.
// Works with no key and no connection. A description picks the pieces by its words; a wired hero can pick them better.

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NATIVE, type Sprite } from "./convert.ts";
import { loadPalette, RAMP_NAMES, type RampName } from "./palette.ts";
import { addRim, COMPANIONS, dressHero, fitSprite, growSpines, restyleHair, stripRim, tintFoe, type Companion } from "./parts.ts";

const require = createRequire(import.meta.url);
const GEN = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "generators");

type GridFn = (pr: Record<string, unknown>) => Sprite;

const hero2 = require(join(GEN, "hero.cjs")) as GridFn;
const portrait = require(join(GEN, "portrait.cjs")) as GridFn & { looks?: string[] };
const foe2 = require(join(GEN, "foe.cjs")) as GridFn;

export const RACES = ["human", "elf", "dwarf", "beastkin", "lizardfolk", "demonkin", "automaton", "fae"] as const;
export const JOBS = ["fighter", "mage", "cleric", "thief", "bard"] as const;
export const BUILDS = ["feminine", "masculine"] as const;
export const CHASSIS = [
  "slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon",
  "hydra", "kasa", "ouroboros", "wisp", "kitsune", "chimera", "phoenix", "sphinx", "nurikabe",
] as const;
/** Colours that suit cloth and monsters. Skin tones are for skin. */
export const DYES = ["ink", "night", "steel", "ember", "forest", "gold", "ocean", "arcane", "earth", "rose", "code"] as const satisfies readonly RampName[];
export { COMPANIONS };
/** What chance may pick. Neon green is only worn when somebody asks for it. */
const QUIET = DYES.filter((d) => d !== "code");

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
  hair: RampName;
  skin: RampName;
  outfit: RampName;
  cape: RampName;
  companion: Companion;
  /** True when somebody chose the hair, so the face should follow it if it can. */
  hairChosen?: boolean;
}

export interface EnemyRemix {
  name: string;
  description: string;
  seed: string;
  chassis: Chassis;
  palette: RampName;
  /** Colour of the last stage's spines and rim. */
  crest: RampName;
  /** Colour of the middle stage's spines and rim. */
  aura: RampName;
  folklore: string;
}

/** The pieces someone chose on purpose. Anything left out is filled in from the words, then by chance. */
export type HeroChoice = Partial<Pick<HeroRemix, "race" | "job" | "build" | "hair" | "skin" | "outfit" | "cape" | "companion">>;
export type EnemyChoice = Partial<Pick<EnemyRemix, "chassis" | "palette" | "crest" | "aura">>;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0 || 7;
}

function pick<T>(list: readonly T[], n: number): T {
  return list[n % list.length]!;
}

/** Everyday words for each piece, in English and Japanese. English matches whole words, so "remember" is not ember. */
type Words<T extends string> = ReadonlyArray<readonly [T, string]>;

const RACE_WORDS: Words<Race> = [
  ["elf", "elf elven elves エルフ"], ["dwarf", "dwarf dwarven ドワーフ"],
  ["beastkin", "beastkin cat catgirl fox wolf bear rabbit tiger lion beast 獣人 猫 狐 狼 熊 うさぎ 虎"],
  ["lizardfolk", "lizardfolk lizard reptile snake dragonborn frog リザード トカゲ 蛇 竜人"],
  ["demonkin", "demonkin demon devil tiefling horned oni vampire 悪魔 鬼 魔族 吸血鬼"],
  ["automaton", "automaton robot android machine clockwork golem construct ロボット 機械 からくり"],
  ["fae", "fae fairy pixie faerie sprite winged angel 妖精 天使"], ["human", "human 人間"],
];
const JOB_WORDS: Words<Job> = [
  ["fighter", "fighter knight warrior soldier guard paladin swordsman swordswoman samurai captain sword blade shield armor armour 戦士 騎士 侍 剣士 剣 兵士"],
  ["mage", "mage wizard witch sorcerer sorceress scholar professor librarian alchemist astronomer staff wand magic 魔法使い 魔女 魔術師 学者 博士 杖"],
  ["cleric", "cleric priest priestess healer nurse doctor monk nun shaman holy keeper 僧侶 神官 巫女 医者 看護師 癒し"],
  ["thief", "thief rogue ninja assassin scout ranger hunter archer pirate spy dagger bow hood hooded 盗賊 忍者 狩人 海賊 斥候 弓 短剣"],
  ["bard", "bard singer dancer musician minstrel poet dj lute guitar song music dance 吟遊詩人 歌手 踊り子 ダンサー 音楽家 歌 踊り"],
];
const BUILD_WORDS: Words<"feminine" | "masculine"> = [
  ["feminine", "feminine female heroine woman girl lady queen princess witch priestess sorceress swordswoman grandmother mother she her 女 女性 魔女 巫女 姫 お姉さん おばあさん"],
  ["masculine", "masculine male man boy guy king prince swordsman grandfather father he his bearded 男 男性 王子 おじさん おじいさん"],
];
const COMPANION_WORDS: Words<Companion> = [
  ["owl", "owl フクロウ 梟"], ["raven", "raven crow bird カラス 鳥"], ["bat", "bat コウモリ"], ["wisp", "wisp ghost spirit flame 火の玉 幽霊 精霊"],
  ["lantern", "lantern lamp light lighthouse torch ランタン 灯り 灯台"], ["crystal", "crystal gem jewel 水晶 宝石"],
  ["book", "book books tome scroll librarian scholar 本 魔導書"], ["star", "star stars astronomer 星"],
];
const COLOUR_WORDS: Words<RampName> = [
  ["ink", "ink black dark shadow 黒 闇"], ["night", "night navy indigo 紺 夜"], ["steel", "steel silver white grey gray platinum ice snow 銀 白 灰色 氷 雪"],
  ["ember", "ember red orange crimson scarlet fire lava 赤 橙 炎 紅"], ["forest", "forest green moss jungle 緑 森 苔"], ["gold", "gold golden yellow blonde blond sand 金 黄 黄金"],
  ["ocean", "ocean blue sea water sky azure 青 海 水 空"], ["arcane", "arcane purple violet lavender 紫"], ["earth", "earth brown wood leather mud 茶 土 木"],
  ["rose", "rose pink cherry sakura 桃 ピンク 桜"], ["code", "code neon emerald matrix 翠 エメラルド"], ["skin", "skin"], ["umber", "umber"],
];
const CHASSIS_WORDS: Words<Chassis> = [
  ["slime", "slime blob jelly trivial スライム"], ["goblin", "goblin imp gremlin bug ゴブリン 小鬼 バグ"], ["orc", "orc ogre troll brute オーク 鬼"],
  ["golem", "golem rock stone statue refactor ゴーレム 岩 石像"], ["wyvern", "wyvern slow performance ワイバーン 飛竜"], ["lich", "lich skeleton undead necromancer flaky リッチ 骸骨 死霊"],
  ["mimic", "mimic chest box docs ミミック 宝箱"], ["dragon", "dragon drake epic ドラゴン 竜 龍"], ["hydra", "hydra serpent heads recurring ヒドラ 大蛇"],
  ["kasa", "kasa umbrella legacy からかさ 傘"], ["ouroboros", "ouroboros loop circular circle cycle ウロボロス 循環"], ["wisp", "wisp ghost spirit intermittent ウィスプ 幽霊 火の玉"],
  ["kitsune", "kitsune fox disguise キツネ 狐 九尾"], ["chimera", "chimera lion キメラ 獅子"], ["phoenix", "phoenix bird crash restart フェニックス 不死鳥 鳥"],
  ["sphinx", "sphinx riddle unclear スフィンクス 謎"], ["nurikabe", "nurikabe wall blocked blocker ぬりかべ 壁"],
];

const isLatin = (w: string) => /^[a-z]+$/.test(w);

/** The first piece named in the text, by where it appears, so "an elf, not a dwarf" starts with elf. */
function named<T extends string>(text: string, words: Words<T>): T | undefined {
  const t = text.toLowerCase();
  let best: T | undefined, at = Infinity;
  for (const [piece, list] of words) for (const w of list.split(" ")) {
    const i = isLatin(w) ? t.search(new RegExp(`\\b${w}s?\\b`)) : t.indexOf(w);
    if (i >= 0 && i < at) { at = i; best = piece; }
  }
  return best;
}

/** The colour said of one thing: "red hair", "a long blue cloak", 赤い髪. */
function colourOf(text: string, things: string): RampName | undefined {
  const t = text.toLowerCase();
  for (const thing of things.split(" ")) {
    const i = isLatin(thing) ? t.search(new RegExp(`\\b${thing}(s|ed)?\\b`)) : t.indexOf(thing);
    if (i < 0) continue;
    // Only the words just before the thing, back to the last comma or "and".
    const before = t.slice(Math.max(0, i - 28), i).split(/[,.;、。]|\band\b|\bwith\b|と/).at(-1)!;
    const hit = named(before, COLOUR_WORDS);
    if (hit) return hit;
  }
  return undefined;
}

const FOLKLORE: Record<Chassis, string> = {
  hydra: "a bug that keeps coming back",
  nurikabe: "something blocking the work",
  kitsune: "a bug disguised as a different bug",
  phoenix: "something that keeps crashing and restarting",
  chimera: "one request that is really three",
  kasa: "old code that bites back",
  ouroboros: "going in circles",
  wisp: "a problem that only happens sometimes",
  sphinx: "nobody said exactly what is wanted",
  slime: "a trivial task",
  goblin: "a small bug",
  orc: "a feature",
  golem: "a refactor",
  wyvern: "a performance problem",
  lich: "a flaky test",
  mimic: "docs that look fine but lie",
  dragon: "an epic fought in phases",
};

export function parseHeroRemix(description: string, name?: string, seed?: string, choice: HeroChoice = {}): HeroRemix {
  const text = description.trim() || "hero";
  const h = hash(seed || `${name ?? ""}|${text}`);
  const race = choice.race ?? named(text, RACE_WORDS) ?? (h % 3 ? "human" : pick(RACES, h >>> 2));
  const job = choice.job ?? named(text, JOB_WORDS) ?? pick(JOBS, h >>> 3);
  const build = choice.build ?? named(text, BUILD_WORDS) ?? pick(BUILDS, h >>> 4);
  const askedHair = choice.hair ?? colourOf(text, "hair haired beard fur 髪 毛 ひげ");
  const hair = askedHair ?? pick(QUIET, h >>> 12);
  const skin: RampName = choice.skin ?? (race === "lizardfolk" ? "forest" : race === "automaton" ? "steel" : race === "demonkin" ? "arcane" : pick(["skin", "umber", "earth"] as const, h >>> 18));
  const saidCape = colourOf(text, "cloak cape scarf wing マント 羽 スカーフ");
  const saidOutfit = colourOf(text, "robe armor armour tunic dress coat clothes jacket outfit uniform kimono hood hat ローブ 鎧 服 着物 帽子 コート");
  // A colour that belongs to nothing in particular ("a blue mage") dyes the outfit.
  const loose = named(text, COLOUR_WORDS);
  const outfit = choice.outfit ?? saidOutfit ?? (loose && loose !== saidCape && loose !== hair && loose !== "skin" && loose !== "umber" ? loose : pick(QUIET, h >>> 15));
  const cape = choice.cape ?? saidCape ?? pick(QUIET.filter((d) => d !== outfit), h >>> 9);
  const companion = choice.companion ?? named(text, COMPANION_WORDS) ?? "none";
  const given = (name ?? "").trim() || text.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ") || "Hero";
  return { name: given.slice(0, 24), description: text, seed: seed || String(h), race, job, build, hair, skin, outfit, cape, companion, ...(askedHair ? { hairChosen: true } : {}) };
}

export function parseEnemyRemix(description: string, name?: string, seed?: string, choice: EnemyChoice = {}): EnemyRemix {
  const text = description.trim() || "foe";
  const h = hash(seed || `${name ?? ""}|${text}`);
  const chassis = choice.chassis ?? named(text, CHASSIS_WORDS) ?? pick(CHASSIS, h);
  const said = named(text, COLOUR_WORDS);
  const palette = choice.palette ?? (said && said !== "skin" ? said : pick(QUIET, h >>> 5));
  const aura = choice.aura ?? pick((["ember", "arcane", "ocean", "rose"] as const).filter((c) => c !== palette), h >>> 11);
  const crest = choice.crest ?? pick((["gold", "steel", "code"] as const).filter((c) => c !== palette), h >>> 8);
  const given = (name ?? "").trim() || (chassis[0]!.toUpperCase() + chassis.slice(1));
  return { name: given.slice(0, 40), description: text, seed: seed || String(h), chassis, palette, crest, aura, folklore: FOLKLORE[chassis] };
}

/** A different roll of the same idea: what was asked for stays, what was left open changes. */
export function nextSeed(seed: string, turn: number): string {
  return turn ? String(hash(`${seed}|${turn}`)) : seed;
}

/** Monsters whose later stages are drawn by the game itself. The others grow spines and a rim here. */
const OWN_STAGES = new Set<Chassis>(["slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon", "nurikabe"]);

/** The closest finished portrait, with its hair changed only when someone chose it and the art allows it. The body follows the face. */
function faceFor(spec: HeroRemix): { portrait: Sprite; hair: RampName; skin: RampName } {
  const art = portrait({ job: spec.job, tier: 2, seed: "", adapter: "mock", race: spec.race, build: spec.build, hair: spec.hair, skin: spec.skin, mood: "determined" });
  const prefix = `${spec.race}|${spec.build}|${spec.job}|`;
  const keys = (portrait.looks ?? []).filter((k) => k.startsWith(prefix));
  const key = keys.find((k) => k === `${prefix}${spec.hair}|${spec.skin}`) ?? keys.find((k) => k.split("|")[3] === spec.hair) ?? keys[0];
  const [, , , hair, skin] = (key ?? "").split("|");
  // The 66 px art carries a one-pixel margin for its outline; the game's portrait box is 64.
  const grid = art.grid.slice(1, 65).map((row) => row.slice(1, 65));
  dropFrame(grid);
  const own = oneRamp(hair) ?? spec.hair, face = { W: 64, H: 64, grid };
  const restyled = spec.hairChosen && own !== spec.hair ? restyleHair(face, own, spec.hair, spec.race, spec.build, spec.job) : undefined;
  return {
    portrait: restyled ?? face,
    hair: restyled ? spec.hair : own,
    skin: skin === "demon" ? "arcane" : oneRamp(skin) ?? spec.skin,
  };
}

/**
 * Some portraits still carry a dark line along the edge, from the picture they were made from. An outline always has
 * a lit pixel beside it, so dark pixels near the edge with nothing lit around them are that line. Take them off.
 */
function dropFrame(grid: Array<Array<string | null>>): void {
  const dark = new Set(["#08081c", "#1a1428", "#0a3a1e"]), was = grid.map((r) => r.slice()), edge = 7;
  const lit = (x: number, y: number) => { const c = was[y]?.[x]; return !!c && !dark.has(c); };
  for (let y = 0; y < 60; y++) for (let x = 0; x < 64; x++) {
    if ((x >= edge && x < 64 - edge && y >= edge) || !dark.has(was[y]![x] ?? "")) continue;
    let near = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near ||= lit(x + dx, y + dy);
    if (!near) grid[y]![x] = null;
  }
}

function oneRamp(name: string | undefined): RampName | undefined {
  return RAMP_NAMES.find((r) => r === name);
}

export function remixHero(spec: HeroRemix): { sprite: Sprite; portrait: Sprite; spec: HeroRemix } {
  const face = faceFor(spec);
  const body = hero2({ job: spec.job, pose: "idle" });
  const sprite = dressHero(body, spec.job, { hair: face.hair, skin: face.skin, outfit: spec.outfit, cape: spec.cape }, spec.race, spec.companion);
  return { sprite, portrait: face.portrait, spec: { ...spec, hair: face.hair, skin: face.skin } };
}

export function remixEnemy(spec: EnemyRemix): { stages: [Sprite, Sprite, Sprite]; spec: EnemyRemix } {
  const pal = loadPalette();
  const own = OWN_STAGES.has(spec.chassis);
  const stages = [0, 1, 2].map((stage) => {
    const raw = foe2({ kind: spec.chassis, stage: own ? stage : 0, biome: "ui", seed: spec.seed });
    const body = tintFoe(own && stage ? stripRim(raw) : raw, spec.palette, own && stage > 0);
    // Room at the edge for the rim, and more for spines, so nothing is cut off.
    let spr = fitSprite(body, NATIVE.enemy.w, NATIVE.enemy.h, own ? 1 : 5);
    if (!stage) return spr;
    const glow = stage === 1 ? spec.aura : spec.crest;
    if (!own) spr = growSpines(spr, stage === 1 ? 9 : 6, stage === 1 ? 4 : 7, glow);
    return addRim(spr, (pal.ramps[glow] ?? pal.ramps.gold!)[stage === 1 ? 1 : 2]!);
  }) as [Sprite, Sprite, Sprite];
  return { stages, spec };
}
