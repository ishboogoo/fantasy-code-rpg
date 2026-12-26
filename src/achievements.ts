// Achievement & Trophy engine.
// Progress is a reading of the guild's real world: battles, quests, party,
// relics, card art and knowledge. Unlocks and counters persist in
// `.fcrpg/achievements.json` so a trophy stays earned even if later play
// would no longer show the same numbers. Every trophy checks the deed its
// description names: nothing unlocks from asking for a quest or changing a setting.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { keptVictory } from "./enemies.ts";
import { loadCatalog } from "./forge/persist.ts";
import { knowledgeOf } from "./knowledge.ts";
import { questTypeOf } from "./quests.ts";
import type { BattleReport, QuestType, World } from "./types.ts";
import { clearedLands } from "./world-map.ts";
import { writeIfChanged } from "./write-if-changed.ts";

export type TrophyTier = "bronze" | "silver" | "gold" | "mythic";
export type AchievementCategory = "combat" | "bestiary" | "exploration" | "party" | "craft";
export type TrophySprite = "chalice" | "crown" | "skull" | "compass" | "anvil" | "shield" | "banner" | "gem";

export interface Localized {
  en: string;
  ja: string;
}

export interface AchievementDef {
  id: string;
  category: AchievementCategory;
  tier: TrophyTier;
  sprite: TrophySprite;
  target: number;
  title: Localized;
  description: Localized;
}

export interface UnlockRecord {
  at: string;
  progress: number;
}

export interface AchievementSave {
  version: 1;
  unlocked: Record<string, UnlockRecord>;
  progress: Record<string, number>;
  /** Knowledge level stamped the first time a battle is seen, so later switches cannot rewrite history. */
  battleKnowledge: Record<string, string>;
  /** Every World Map land cleared so far. A new quest can reopen a land; the deed still counts. */
  clearedLands: string[];
  /** Which set of trophy rules counted `progress`. Missing = the first set, which counted a few deeds that hadn't happened. */
  rules: number;
}

const RULES = 2;

export interface AchievementView {
  id: string;
  category: AchievementCategory;
  tier: TrophyTier;
  sprite: TrophySprite;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
  title: Localized;
  description: Localized;
}

export interface AchievementBoard {
  unlocked: number;
  total: number;
  percent: number;
  categories: AchievementCategory[];
  trophies: AchievementView[];
  newly: AchievementView[];
}

export const CATEGORIES: AchievementCategory[] = ["combat", "bestiary", "exploration", "party", "craft"];

export const CATALOG: AchievementDef[] = [
  {
    id: "first-blood", category: "combat", tier: "bronze", sprite: "chalice", target: 1,
    title: { en: "First Blood", ja: "はじめての勝利" },
    description: { en: "Clear your first quest.", ja: "最初のクエストを達成する。" },
  },
  {
    id: "flawless-clear", category: "combat", tier: "silver", sprite: "shield", target: 1,
    title: { en: "Flawless Clear", ja: "無傷の達成" },
    description: { en: "Win a quest without a retry.", ja: "やり直しなしでクエストに勝つ。" },
  },
  {
    id: "quest-hunter", category: "combat", tier: "silver", sprite: "banner", target: 5,
    title: { en: "Quest Hunter", ja: "クエストハンター" },
    description: { en: "Clear 5 quests.", ja: "クエストを5件達成する。" },
  },
  {
    id: "vault-keeper", category: "combat", tier: "bronze", sprite: "gem", target: 1,
    title: { en: "Vault Keeper", ja: "宝物庫の番人" },
    description: { en: "Keep a result at the Treasure Vault.", ja: "宝物庫で成果を受け取る。" },
  },
  {
    id: "giant-slayer", category: "bestiary", tier: "gold", sprite: "skull", target: 1,
    title: { en: "Giant Slayer", ja: "巨人殺し" },
    description: { en: "Win a quest that had beaten you twice.", ja: "2回負けたクエストに勝つ。" },
  },
  {
    id: "dragonbane", category: "bestiary", tier: "gold", sprite: "skull", target: 1,
    title: { en: "Dragonbane", ja: "ドラゴンベイン" },
    description: { en: "Slay a Dragon.", ja: "ドラゴンを討伐する。" },
  },
  {
    id: "bestiary-scout", category: "bestiary", tier: "bronze", sprite: "banner", target: 3,
    title: { en: "Bestiary Scout", ja: "魔物図鑑の斥候" },
    description: { en: "Defeat 3 different kinds of monster.", ja: "3種類の魔物を倒す。" },
  },
  {
    id: "hydra-hunter", category: "bestiary", tier: "silver", sprite: "skull", target: 1,
    title: { en: "Hydra Hunter", ja: "ヒドラハンター" },
    description: { en: "Win a quest that came back after beating you.", ja: "一度負けて、よみがえったクエストに勝つ。" },
  },
  {
    id: "cartographer", category: "exploration", tier: "silver", sprite: "compass", target: 3,
    title: { en: "Cartographer", ja: "地図作り" },
    description: { en: "Clear 3 lands on the World Map.", ja: "ワールドマップの土地を3つクリアする。" },
  },
  {
    id: "frontier-pioneer", category: "exploration", tier: "gold", sprite: "compass", target: 1,
    title: { en: "Frontier Pioneer", ja: "辺境の開拓者" },
    description: { en: "Win a quest in a frontier land, where forged monsters live.", ja: "アート工房の魔物がすむ、辺境の土地でクエストに勝つ。" },
  },
  {
    id: "pathfinder", category: "exploration", tier: "bronze", sprite: "compass", target: 1,
    title: { en: "Pathfinder", ja: "道しるべ" },
    description: { en: "Clear an Explore quest.", ja: "調査クエストを達成する。" },
  },
  {
    id: "full-party", category: "party", tier: "silver", sprite: "shield", target: 4,
    title: { en: "Full Party", ja: "フルパーティ" },
    description: { en: "Battle with 4 heroes.", ja: "4人の仲間で戦う。" },
  },
  {
    id: "overdrive-master", category: "party", tier: "gold", sprite: "crown", target: 1,
    title: { en: "Rally Master", ja: "総がかりの達人" },
    description: { en: "Trigger a Rally.", ja: "総がかりを発動する。" },
  },
  {
    id: "combo-artist", category: "party", tier: "silver", sprite: "gem", target: 1,
    title: { en: "Combo Artist", ja: "コンボ職人" },
    description: { en: "Land a combo tech.", ja: "コンボ技を決める。" },
  },
  {
    id: "hardcore-tactician", category: "party", tier: "mythic", sprite: "crown", target: 1,
    title: { en: "Hardcore Tactician", ja: "ハードコア戦術家" },
    description: { en: "Win a quest at Veteran or Hardcore knowledge.", ja: "知識レベルがベテランかハードコアのとき、クエストに勝つ。" },
  },
  {
    id: "master-blacksmith", category: "craft", tier: "gold", sprite: "anvil", target: 1,
    title: { en: "Master Blacksmith", ja: "鍛冶の名人" },
    description: { en: "Add a hero or monster from the Art Forge.", ja: "アート工房から仲間か魔物を加える。" },
  },
  {
    id: "artisan", category: "craft", tier: "silver", sprite: "anvil", target: 1,
    title: { en: "Artisan", ja: "職人" },
    description: { en: "Set your own artwork on a hero's card.", ja: "仲間のカードに自分の絵を飾る。" },
  },
  {
    id: "relic-hunter", category: "craft", tier: "gold", sprite: "gem", target: 1,
    title: { en: "Relic Hunter", ja: "レリックハンター" },
    description: { en: "Earn a relic.", ja: "レリックを手に入れる。" },
  },
  {
    id: "guild-founder", category: "craft", tier: "bronze", sprite: "banner", target: 1,
    title: { en: "Guild Founder", ja: "ギルドの創設者" },
    description: { en: "Recruit your first hero.", ja: "最初の仲間を迎える。" },
  },
];

const BY_ID = new Map(CATALOG.map((a) => [a.id, a]));

export function emptySave(): AchievementSave {
  return { version: 1, unlocked: {}, progress: {}, battleKnowledge: {}, clearedLands: [], rules: RULES };
}

export function achievementsFile(root: string): string {
  return join(root, "achievements.json");
}

export function loadSave(root: string): AchievementSave {
  const file = achievementsFile(root);
  if (!existsSync(file)) return emptySave();
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<AchievementSave>;
    return {
      version: 1,
      unlocked: raw.unlocked && typeof raw.unlocked === "object" ? raw.unlocked : {},
      // Trophies already won stay won. Part-way counts from older rules start again from what really happened.
      progress: raw.rules === RULES && raw.progress && typeof raw.progress === "object" ? raw.progress : {},
      battleKnowledge: raw.battleKnowledge && typeof raw.battleKnowledge === "object" ? raw.battleKnowledge : {},
      clearedLands: Array.isArray(raw.clearedLands) ? raw.clearedLands.filter((x) => typeof x === "string") : [],
      rules: RULES,
    };
  } catch {
    return emptySave();
  }
}

export function writeSave(root: string, save: AchievementSave): void {
  mkdirSync(root, { recursive: true });
  writeIfChanged(achievementsFile(root), JSON.stringify(save, null, 2) + "\n");
}

function battleKind(world: World, b: BattleReport): string {
  if (b.kind) return b.kind;
  return world.enemies.find((e) => e.id === b.enemyId)?.kind ?? "";
}

function battleQuestType(world: World, b: BattleReport): QuestType | "" {
  if (b.questType) return b.questType;
  const enemy = world.enemies.find((e) => e.id === b.enemyId);
  return enemy ? questTypeOf(enemy) : "";
}

function failedBefore(world: World, battle: BattleReport): number {
  const idx = world.battles.indexOf(battle);
  const prior = world.battles.slice(0, idx < 0 ? world.battles.length : idx).filter((b) => b.enemyId === battle.enemyId);
  return prior.filter((b) => b.review !== "pending" && !keptVictory(b)).length;
}

function forgedCount(root?: string): { heroes: number; enemies: number } {
  if (!root) return { heroes: 0, enemies: 0 };
  const catalog = loadCatalog(root);
  return { heroes: catalog.heroes.length, enemies: catalog.enemies.length };
}

function stampKnowledge(world: World, save: AchievementSave): void {
  const now = knowledgeOf(world.settings);
  for (const b of world.battles) {
    if (b.knowledge) save.battleKnowledge[b.id] = b.knowledge;
    else if (!save.battleKnowledge[b.id]) save.battleKnowledge[b.id] = now;
  }
}

/** Measure live counters from the world. Unlocks themselves stay sticky in the save. */
export function measureProgress(world: World, save: AchievementSave, root?: string): Record<string, number> {
  stampKnowledge(world, save);
  const wins = world.battles.filter(keptVictory);
  const kinds = new Set(wins.map((b) => battleKind(world, b)).filter(Boolean));
  const maxParty = world.battles.reduce((n, b) => Math.max(n, b.party.length), 0);
  const forgedArt = forgedCount(root);
  const questOf = (b: BattleReport) => world.enemies.find((e) => e.id === b.enemyId);
  for (const land of clearedLands(world)) if (!save.clearedLands.includes(land)) save.clearedLands.push(land);
  const hardcoreWin = wins.some((b) => {
    const k = save.battleKnowledge[b.id];
    return k === "veteran" || k === "hardcore";
  });

  return {
    "first-blood": wins.length,
    "flawless-clear": wins.filter((b) => failedBefore(world, b) === 0).length,
    "quest-hunter": new Set(wins.map((b) => b.enemyId)).size,
    "vault-keeper": world.battles.filter((b) => b.review === "kept").length,
    "giant-slayer": wins.filter((b) => failedBefore(world, b) >= 2).length,
    dragonbane: wins.filter((b) => battleKind(world, b) === "dragon").length,
    "bestiary-scout": kinds.size,
    "hydra-hunter": wins.filter((b) => failedBefore(world, b) >= 1).length,
    cartographer: save.clearedLands.length,
    "frontier-pioneer": wins.filter((b) => !!questOf(b)?.custom).length,
    pathfinder: wins.filter((b) => battleQuestType(world, b) === "explore").length,
    "full-party": maxParty,
    "overdrive-master": world.battles.filter((b) => b.overdrive?.spent).length,
    "combo-artist": world.battles.filter((b) => (b.combos ?? []).some((c) => c.ok)).length,
    "hardcore-tactician": hardcoreWin ? 1 : 0,
    "master-blacksmith": forgedArt.heroes + forgedArt.enemies,
    artisan: world.party.filter((c) => !!c.art).length,
    "relic-hunter": (world.relics ?? []).length,
    "guild-founder": world.party.length,
  };
}

function viewOf(def: AchievementDef, save: AchievementSave, live: number): AchievementView {
  const unlocked = !!save.unlocked[def.id];
  const stored = save.progress[def.id] ?? 0;
  const progress = Math.max(live, stored, unlocked ? def.target : 0);
  return {
    id: def.id,
    category: def.category,
    tier: def.tier,
    sprite: def.sprite,
    target: def.target,
    progress: Math.min(progress, def.target),
    unlocked,
    unlockedAt: save.unlocked[def.id]?.at ?? null,
    title: def.title,
    description: def.description,
  };
}

export function summarize(save: AchievementSave, live: Record<string, number>, newly: AchievementView[] = []): AchievementBoard {
  const trophies = CATALOG.map((def) => viewOf(def, save, live[def.id] ?? 0));
  const unlocked = trophies.filter((t) => t.unlocked).length;
  const total = trophies.length;
  return {
    unlocked,
    total,
    percent: total ? Math.round((unlocked / total) * 100) : 0,
    categories: CATEGORIES.slice(),
    trophies,
    newly,
  };
}

export function tierCounts(board: AchievementBoard): Record<TrophyTier, { unlocked: number; total: number }> {
  const out: Record<TrophyTier, { unlocked: number; total: number }> = {
    bronze: { unlocked: 0, total: 0 },
    silver: { unlocked: 0, total: 0 },
    gold: { unlocked: 0, total: 0 },
    mythic: { unlocked: 0, total: 0 },
  };
  for (const t of board.trophies) {
    out[t.tier].total++;
    if (t.unlocked) out[t.tier].unlocked++;
  }
  return out;
}

export function categoryCounts(board: AchievementBoard): Record<AchievementCategory, { unlocked: number; total: number }> {
  const out = {
    combat: { unlocked: 0, total: 0 },
    bestiary: { unlocked: 0, total: 0 },
    exploration: { unlocked: 0, total: 0 },
    party: { unlocked: 0, total: 0 },
    craft: { unlocked: 0, total: 0 },
  };
  for (const t of board.trophies) {
    out[t.category].total++;
    if (t.unlocked) out[t.category].unlocked++;
  }
  return out;
}

/**
 * Re-read the world, raise counters, unlock anything that crossed its target,
 * and persist. Unlocking is idempotent: a second pass never rewrites the timestamp.
 */
export function evaluateAchievements(world: World, root: string, now = new Date().toISOString()): AchievementBoard {
  const save = loadSave(root);
  const live = measureProgress(world, save, root);
  const newly: AchievementView[] = [];
  for (const def of CATALOG) {
    const value = live[def.id] ?? 0;
    const prev = save.progress[def.id] ?? 0;
    save.progress[def.id] = Math.max(prev, value);
    if (!save.unlocked[def.id] && save.progress[def.id] >= def.target) {
      save.unlocked[def.id] = { at: now, progress: save.progress[def.id] };
      newly.push(viewOf(def, save, save.progress[def.id]));
    }
  }
  writeSave(root, save);
  return summarize(save, live, newly);
}

export function readBoard(world: World, root: string): AchievementBoard {
  return evaluateAchievements(world, root);
}

/** After a result is kept in the terminal: remember what it cleared and won, as the browser does, and say what is new. */
export function trophyLines(world: World, store: { root: string; event(e: Record<string, unknown>): void }): string[] {
  const { newly } = evaluateAchievements(world, store.root);
  for (const t of newly) store.event({ type: "achievement", id: t.id, title: t.title.en, titleJa: t.title.ja, tier: t.tier, sprite: t.sprite });
  const ja = world.settings?.language === "ja";
  return newly.map((t) => ja ? `🏆 トロフィー獲得：${t.title.ja}（${t.description.ja}）` : `🏆 Trophy won: ${t.title.en} (${t.description.en})`);
}

export function achievementById(id: string): AchievementDef | undefined {
  return BY_ID.get(id);
}
