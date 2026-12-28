// Ready-made heroes and monsters that come with the game: no key, no connection, nothing to type.
// Each entry is a recipe, not a picture, so the whole shelf is a few kilobytes and always matches the current art.

import type { EnemyChoice, HeroChoice } from "./remix.ts";

export interface ShelfHero extends Required<HeroChoice> { id: string; name: string; ja: string; about: string }
export interface ShelfFoe extends Required<EnemyChoice> { id: string; name: string; ja: string; about: string }

type HeroRow = [string, string, string, string, HeroChoice["race"], HeroChoice["job"], HeroChoice["build"], HeroChoice["hair"], HeroChoice["skin"], HeroChoice["outfit"], HeroChoice["cape"], HeroChoice["companion"]];
type FoeRow = [string, string, string, string, EnemyChoice["chassis"], EnemyChoice["palette"], EnemyChoice["aura"], EnemyChoice["crest"]];

const HEROES: HeroRow[] = [
  // id, name, Japanese name, about, race, job, build, hair, skin, outfit, cape, companion
  ["lighthouse-keeper", "Lamplight Hale", "灯台守ヘイル", "Keeps watch over long night jobs", "human", "cleric", "masculine", "gold", "skin", "night", "gold", "lantern"],
  ["tide-knight", "Marin", "マリン", "A knight of the harbour gate", "human", "fighter", "feminine", "rose", "earth", "ocean", "night", "none"],
  ["ink-scribe", "Quill", "クイル", "Writes the docs nobody else will", "elf", "mage", "feminine", "steel", "skin", "ink", "gold", "book"],
  ["moss-ranger", "Fern", "ファーン", "Finds the path through old code", "elf", "thief", "masculine", "ocean", "skin", "forest", "earth", "owl"],
  ["forge-smith", "Brannoc", "ブラノック", "Hammers builds until they hold", "dwarf", "fighter", "masculine", "ember", "skin", "steel", "ember", "none"],
  ["snow-seer", "Ysolde", "イゾルデ", "Reads tomorrow's outages in frost", "human", "mage", "feminine", "gold", "skin", "steel", "ocean", "crystal"],
  ["drum-dancer", "Rikka", "リッカ", "Keeps the whole party on the beat", "human", "bard", "feminine", "ember", "skin", "rose", "arcane", "star"],
  ["night-courier", "Sable", "セーブル", "Delivers before anyone asks", "beastkin", "thief", "feminine", "gold", "skin", "ink", "arcane", "bat"],
  ["gear-monk", "Unit Nine", "九号機", "Runs the same test a thousand times", "automaton", "cleric", "masculine", "steel", "steel", "gold", "ocean", "none"],
  ["ember-duelist", "Cinder", "シンダー", "Quick, bright and hard to stop", "demonkin", "fighter", "feminine", "ink", "arcane", "ember", "gold", "none"],
  ["reef-singer", "Coral", "コーラル", "Sings the errors into order", "lizardfolk", "bard", "feminine", "rose", "forest", "ocean", "rose", "none"],
  ["garden-fae", "Petal", "ペタル", "Tends small things until they bloom", "fae", "cleric", "feminine", "rose", "skin", "forest", "rose", "none"],
  ["star-charter", "Orrin", "オリン", "Plans the route before the first step", "human", "mage", "masculine", "ocean", "skin", "night", "gold", "star"],
  ["iron-warden", "Bastion", "バスチオン", "Nothing gets past the gate", "automaton", "fighter", "masculine", "steel", "steel", "ink", "ember", "none"],
  ["crow-spy", "Wren", "レン", "Hears about the bug before it lands", "elf", "thief", "feminine", "steel", "skin", "night", "ink", "raven"],
  ["harvest-bard", "Barley", "バーリー", "Tells the release notes as a story", "dwarf", "bard", "masculine", "earth", "umber", "gold", "forest", "none"],
  ["storm-elf", "Tempest", "テンペスト", "Moves fast and still tidies up", "elf", "fighter", "feminine", "rose", "skin", "arcane", "ocean", "none"],
  ["bone-doctor", "Mercy Vale", "マーシー", "Finds what hurts and mends it", "demonkin", "cleric", "feminine", "rose", "arcane", "steel", "ember", "none"],
  ["clock-thief", "Tick", "ティック", "Steals back wasted minutes", "automaton", "thief", "feminine", "steel", "steel", "gold", "ink", "none"],
  ["river-mage", "Bram", "ブラム", "Lets the data flow", "lizardfolk", "mage", "masculine", "steel", "forest", "ocean", "code", "wisp"],
  ["sun-lion", "Leoric", "レオリック", "First in, last out", "beastkin", "fighter", "masculine", "gold", "skin", "gold", "ember", "none"],
  ["moth-bard", "Lumi", "ルミ", "Drawn to every green light", "fae", "bard", "masculine", "gold", "skin", "code", "night", "lantern"],
  ["desert-scout", "Sahar", "サハル", "Travels light and maps everything", "human", "thief", "feminine", "ocean", "earth", "earth", "gold", "none"],
  ["library-cat", "Tome", "トーム", "Knows which shelf it is on", "beastkin", "mage", "feminine", "rose", "skin", "arcane", "gold", "book"],
];

const FOES: FoeRow[] = [
  // id, name, Japanese name, about, chassis, body, middle glow, last glow
  ["typo-slime", "Typo Slime", "誤字スライム", "One wrong letter, everywhere", "slime", "rose", "arcane", "gold"],
  ["cache-slime", "Stale Slime", "古びスライム", "Yesterday's answer, served again", "slime", "ocean", "ember", "steel"],
  ["off-by-one", "Off-by-One Imp", "一つ違いの小鬼", "Always one step too far", "goblin", "ember", "arcane", "gold"],
  ["null-imp", "Null Imp", "ヌルの小鬼", "There is nothing in its bag", "goblin", "night", "ocean", "steel"],
  ["scope-orc", "Scope Orc", "膨らむオーク", "Grows with every meeting", "orc", "ember", "rose", "gold"],
  ["monolith", "Monolith Golem", "一枚岩のゴーレム", "Everything depends on it", "golem", "arcane", "ocean", "code"],
  ["moss-golem", "Moss Golem", "苔ゴーレム", "Nobody has touched it for years", "golem", "forest", "ember", "gold"],
  ["slow-wyvern", "Molasses Wyvern", "のろま飛竜", "Eight seconds to first paint", "wyvern", "ember", "arcane", "gold"],
  ["leak-wyvern", "Leak Wyvern", "漏れる飛竜", "Eats a little more memory each hour", "wyvern", "ocean", "rose", "steel"],
  ["flake-lich", "Flake Lich", "気まぐれリッチ", "Passes when you watch it", "lich", "ocean", "arcane", "code"],
  ["doc-mimic", "Manual Mimic", "嘘つき説明書", "Reads well and lies", "mimic", "ember", "arcane", "gold"],
  ["vault-mimic", "Vault Mimic", "金庫ミミック", "Looks like a quick win", "mimic", "gold", "ocean", "code"],
  ["deadline-dragon", "Deadline Dragon", "締切竜", "Lands on Friday", "dragon", "ember", "rose", "gold"],
  ["migration-dragon", "Migration Dragon", "大移行竜", "Fought in phases or not at all", "dragon", "gold", "ember", "code"],
  ["regress-hydra", "Regression Hydra", "再発ヒドラ", "Two bugs for every one you cut", "hydra", "forest", "ember", "gold"],
  ["legacy-kasa", "Legacy Umbrella", "古傘のからかさ", "Old code that bites back", "kasa", "rose", "arcane", "gold"],
  ["import-loop", "Import Serpent", "循環する蛇", "Needs itself to start", "ouroboros", "ember", "arcane", "gold"],
  ["ghost-report", "Can't-Reproduce", "再現できない火", "Works on my machine", "wisp", "code", "arcane", "gold"],
  ["mask-fox", "Masked Fox", "化け狐", "A bug wearing another bug's face", "kitsune", "steel", "ember", "gold"],
  ["ember-fox", "Ember Fox", "火狐の化身", "Nine symptoms, one cause", "kitsune", "ember", "arcane", "gold"],
  ["three-asks", "Three-Ask Chimera", "三願キメラ", "One request that is really three", "chimera", "steel", "ember", "gold"],
  ["restart-bird", "Restart Phoenix", "再起動の鳳凰", "Falls over, gets up, falls over", "phoenix", "arcane", "rose", "gold"],
  ["vague-sphinx", "Vague Sphinx", "曖昧スフィンクス", "Asks what you really meant", "sphinx", "ocean", "arcane", "gold"],
  ["blocker-wall", "Blocker Wall", "通せんぼの壁", "Waiting on somebody else", "nurikabe", "earth", "ember", "gold"],
];

export const SHELF_HEROES: ShelfHero[] = HEROES.map(([id, name, ja, about, race, job, build, hair, skin, outfit, cape, companion]) =>
  ({ id, name, ja, about, race: race!, job: job!, build: build!, hair: hair!, skin: skin!, outfit: outfit!, cape: cape!, companion: companion! }));
export const SHELF_FOES: ShelfFoe[] = FOES.map(([id, name, ja, about, chassis, palette, aura, crest]) =>
  ({ id, name, ja, about, chassis: chassis!, palette: palette!, aura: aura!, crest: crest! }));
