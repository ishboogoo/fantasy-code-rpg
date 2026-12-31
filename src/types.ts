// Core data types for Fantasy Code RPG. Plain JSON-serializable shapes only,
// so the whole world state can live in .fcrpg/world.json.

export type Tier = 0 | 1 | 2 | 3 | 4;
export type JobLine = "fighter" | "mage" | "cleric" | "thief" | "bard";
/** Optional practice specialty for planning and in-battle tactics. Permissions and combat still use the base job. */
export type Specialty = "cartographer" | "mason" | "tracker" | "sentinel" | "herald" | "navigator";
export type Synergy = "regression" | "blueprint" | "launch";
export interface Pairing {
  first: string;
  second: string;
  state: "waiting" | "delivered" | "unconfirmed" | "missing" | "stale" | "interrupted";
}
export type EnemyKind = "slime" | "goblin" | "orc" | "golem" | "wyvern" | "lich" | "mimic" | "dragon";
/** The six kinds of work. Sets default party, formation, budget and what counts as proof. See src/quests.ts. */
export type QuestType = "build" | "fix" | "improve" | "explore" | "maintain" | "write";
export type AdapterKind =
  | "claude-code" | "codex" | "gemini-cli"
  | "anthropic-api" | "openai-compatible"
  | "shell" | "mock";

/** Weighted trial counts for one job line. REL is derived from these. */
export interface TrackRecord {
  successes: number;
  failures: number;
  battles: number;
}

export interface Character {
  id: string;
  name: string;
  adapter: AdapterKind;
  model?: string;
  /** Extra adapter config: command for shell, baseUrl for openai-compatible, etc. */
  adapterConfig?: Record<string, string>;
  job: JobLine;
  specialty?: Specialty;
  tier: Tier;
  level: number;
  xp: number;           // XP accumulated toward the next level
  totalXp: number;
  records: Partial<Record<JobLine, TrackRecord>>;
  status: Array<"cursed" | "resting">;
  /** Subscription quota, for CLI adapters. */
  mp?: { max: number; current: number; refillHours: number; lastRefill: string };
  recruitedAt: string;
  /** How the hero looks. Missing fields are chosen from the hero's id, so a look never changes by itself. */
  look?: { race?: string; build?: "feminine" | "masculine"; custom?: string };
  /** General working habits learned in battle; they travel with the hero to other guilds. */
  skills?: string[];
  /** Spells the master wizard taught this hero, and the ones ready for battle (three at most). See src/spells.ts. */
  spells?: { known: string[]; ready: string[] };
  /** Kept work: the commits behind this hero's record, for the hero card. */
  proof?: ProofEntry[];
  /** A hero brought in from another guild: their career there, and the head start it gives them here. */
  veteran?: { career: Career; prior: TrackRecord; importedAt: string };
  /** File name of the hero's card art in .fcrpg/art/, if the player set one. */
  art?: string;
  /** Equipped weapon, armor and accessory ids. */
  gear?: GearSlots;
}

export interface ProofEntry { quest: string; commit: string; repo?: string; at: string }

/** A hero's whole career, as shown on the card and carried between guilds. */
export interface Career {
  battles: number; wins: number; losses: number;
  /** Highest rank earned in any guild. */
  bestTier: Tier;
  byType: Partial<Record<QuestType, { won: number; lost: number }>>;
  guilds: number;
}

export interface Criterion {
  id: string;
  /** Chosen by the player. The owner still needs a seat in the fighting party. */
  owner?: string;
  description: string;
  /** Optional shell command whose exit code 0 proves the criterion. */
  check?: string;
  /** How this condition is proven: a runnable check, an independent judge, or you. Defaults: check → "command", else "judge". */
  proof?: "command" | "judge" | "human";
  met: boolean;
}

export interface Enemy {
  id: string;
  name: string;
  kind: EnemyKind;
  /** Forged enemy art id in .fcrpg/custom-art/, if this quest uses a custom monster. */
  custom?: string;
  /** Which kind of work this is. Classified by the Council when missing. */
  questType?: QuestType;
  level: number;
  description: string;
  criteria: Criterion[];      // HP bars
  budget: { gold?: number; mp?: number; maxTurns?: number };
  phases?: Enemy[];           // bosses only
  /** Regression guard: a command that must still pass after the battle (e.g. the full test suite). Failing it = critical. */
  guard?: string;
  /**
   * File globs this battle may change, relative to the project (for example `src/**`, `test/*.ts`).
   * When set, an edit outside them is a violation. Missing means the whole project, as before.
   */
  battlefield?: string[];
  /** What the quest needs a hero to be allowed to do. Defaults to "write". Drives party recommendations. */
  needs?: "read" | "write" | "exec";
  /**
   * Where the enemy stands. Derived from battles, the Treasure Vault, retries and closes
   * (see src/enemies.ts). `fled` is the old name for a dropped quest; it now reads as escaped.
   */
  status: EnemyStatus | "fled";
  /** While a battle works through your notes on a page: those notes. */
  notes?: PageNote[];
  /** You closed the quest without a winning battle: done, or dropped. */
  closed?: "done" | "dropped";
  /** Quest IDs whose kept victories must be available before dispatch. */
  requires?: string[];
  /** A reviewed Tavern chain. Only an opaque deduplication key and position survive. */
  expedition?: { key: string; step: number; count: number };
  /** The request in your own words, as given at the Guild Counter. */
  request?: string;
  /** Where the quest came from, such as a GitHub issue URL. */
  source?: string;
  /** Text from outside that the quest is about, such as a log. Shown to heroes as material, never as the request. */
  outside?: { from: string; text: string };
  /** The hero whose work this quest came back to. Suggested as the lead; the player still chooses. */
  sentBackTo?: string;
  /** Questions the Clerk or a Scout needs answered before anyone fights (a Sphinx blocks the road). */
  questions?: string[];
  /** You approved the victory conditions (and the plan, once there is one). Story mode approves automatically. */
  approved?: boolean;
  /** The War Room's read-only scouting report and plan, handed to the party. */
  scouting?: string;
  plan?: string;
  /** The Council's view of how costly a mistake here would be. Risky quests need your nod and suggest a Pincer. */
  risk?: { risky: boolean; reasons: string[]; seat: string };
  /** You approved this quest after it was marked risky. */
  riskApproved?: boolean;
  /** Siege: the quest split into parts fought at the same time, each in its own copy. */
  parts?: SiegePart[];
  /** Mechanical traits derived from repository signals (tests, coupling, types, size). */
  affinities?: Affinity[];
  /** The level this quest was given. Scaling starts from it and XP is paid on it, so a harder-looking fight never pays more. */
  baseLevel?: number;
  /** Task-size score used to scale species, level, ATK and fleet. */
  might?: number;
  /** Attack rating derived from task size. */
  atk?: number;
  /** Live enemy fleet: vanguard, flankers, and the boss. */
  fleet?: Array<{ id: string; name: string; kind: EnemyKind; stage: 0 | 1 | 2; role: "vanguard" | "flanker" | "boss" }>;
  /** Live evolution form. Raised by a mid-battle Next Form, on top of settled losses and task size. */
  stage?: 0 | 1 | 2;
  /** Extra HP from a recovery spell, on top of unmet victory conditions. */
  bonusHp?: number;
  /** Defense rating. Raised when the enemy enrages. */
  def?: number;
  /** Mid-battle Power-Up: glowing aura and ATK/DEF buff. */
  rage?: boolean;
}

/** lurking → engaged → review → defeated, or enraged (retrying) / escaped. */
export type EnemyStatus = "lurking" | "engaged" | "review" | "defeated" | "enraged" | "escaped";

export type Outcome = "victory" | "retreat" | "defeat" | "critical";

/** What a judge produces. Never filled in by the character that fought. */
export interface Verdict {
  outcome: Outcome;
  correctness: number;  // 0..1
  quality: number;      // 0..1
  notes: string;
  judgedBy: string;     // "tests", "human", or a character id
}

/** A private copy of the project for one battle: a git worktree on its own branch. */
export interface InstanceInfo {
  branch: string;
  /** Worktree root for Git operations. The selected project may be inside it. */
  path: string;
  /** Repository-relative folder, using Git '/' separators. Omitted for the root. */
  project?: string;
  /** The commit the battle started from (the first save point). */
  base: string;
  /** Commits made after each hero's turn, oldest first. */
  savePoints: string[];
}

/** Something wrong with a page that a browser can see by itself. `detail` may hold the page's own words. */
export interface PageProblem { kind: "error" | "missing" | "blank" | "wide" | "slow"; detail: string }

export interface PageLook {
  page: string;
  /** File name in .fcrpg/pages, while the result waits at the Treasure Vault. */
  picture?: string;
  problems: PageProblem[];
  /** Addresses on the internet the page wanted and didn't get. */
  outside?: string[];
  /** The picture's size in page pixels, so a spot on it is a spot on the page. */
  size?: { width: number; height: number };
  /** Why there is no picture. */
  skipped?: "no-browser" | "needs-build" | "failed";
}

/** What you wrote on a page's picture. `x` and `y` are page pixels; without them the note is about the whole page. */
export interface PageNote { page: string; text: string; x?: number; y?: number; near?: string; picture?: string }

export interface BattleReport {
  /** The player’s choice for this fight only. It has no bearing on proof. */
  tactic?: Specialty;
  synergy?: Synergy;
  pairing?: Pairing;
  /** Optional for saves made before turn handoffs. */
  handoff?: import("./memory.ts").Handoff;
  proposed?: import("./memory.ts").Debrief;
  id: string;
  enemyId: string;
  /** The monster fought, so repeat Slime kills can pay less. */
  kind?: EnemyKind;
  questType?: QuestType;
  /** Present when the battle ran in its own copy of the project. */
  instance?: InstanceInfo;
  /** Pincer only: the other approach, kept when the judges couldn't agree so you can choose it instead. */
  alternate?: InstanceInfo;
  /** Whose work is in the kept copy (Pincer: the chosen approach; Siege: the parts that joined). Missing = the whole party. */
  contributors?: string[];
  /** Everyone who worked on this result across revisions, including cleanup
   * and alternative approaches. They cannot judge, regardless of XP shares. */
  participants?: string[];
  /** Pincer: whose work is in the other approach. */
  alternateBy?: string[];
  formation?: Formation;
  /** Siege: parts whose changes clashed with earlier parts and were set aside. */
  clashes?: string[];
  /** Treasure Vault state: changes wait for you to keep or undo them. */
  review?: "pending" | "kept" | "undone" | "nothing";
  /** Victory conditions this battle newly met, so an undo can reopen exactly those. */
  newlyMet?: string[];
  /** Command checks that passed before this draft and its revisions. Undo restores them. */
  previouslyPassed?: string[];
  /** The player's individual answers and, if needed, an isolated combined draft. */
  vault?: import("./vault.ts").VaultRecord;
  /** Goals requiring a separate answer before this work counts as finished. */
  awaitingYou?: string[];
  party: Array<{ characterId: string; share: number }>;
  costGold: number;
  costMp: number;
  turns: number;
  verdict: Verdict;
  xpAwarded: Record<string, number>;
  promotions: string[];
  curses: string[];
  at: string;
  combos?: Array<{ id: string; name: string; ok: boolean; detail: string }>;
  statuses?: string[];
  /** Web pages this battle made or changed, as a browser showed them. */
  pages?: PageLook[];
  /** The notes this result answers, when you sent an earlier one back with changes. It took that result's place. */
  notes?: PageNote[];
  /** 2 for the first result after notes, 3 for the next, and so on. */
  round?: number;
  /** What this result added to each hero's trust, so a later round can take its place exactly. */
  counted?: Record<string, { s: number; f: number }>;
  /** True once any round of this piece of work has already been celebrated as a victory. */
  celebrated?: boolean;
  overdrive?: { before: number; after: number; spent?: boolean };
  /** Knowledge level when the battle report was written, so later setting changes cannot rewrite it. */
  knowledge?: KnowledgeLevel;
  /** Spells that the heroes behind this work had ready, by hero. */
  spells?: Record<string, SpellUse[]>;
  /** Real work with a check that ran: not a simulated hero, a judge's opinion or a trivial Slime. Only these count toward a spell's record. */
  fairTrial?: boolean;
}

/** One exact spell as it was in a battle. `text` names the wording, so a reworded spell starts a record of its own. */
export interface SpellUse { key: string; version: string; text: string }

export interface SpellTrouble extends SpellUse { at: string; why: string }

export type PlayStyle = "story" | "adventurer" | "tactician";

/** How much jargon the game uses when it explains itself. */
export type KnowledgeLevel = "beginner" | "apprentice" | "adventurer" | "veteran" | "hardcore";

export interface GearSlots {
  weapon?: string;
  armor?: string;
  accessory?: string;
}

export interface Affinity {
  id: string;
  label: string;
  vars: Record<string, string | number>;
}

export interface RelicDrop {
  id: string;
  earnedAt: string;
  quest: string;
  item: {
    id: string;
    slot: "weapon" | "armor" | "accessory";
    name: string;
    plain: string;
    tech: string;
    check?: string;
    maxLoc?: number;
    maxFiles?: number;
    checklist?: string[];
    relic?: boolean;
  };
}

export interface Settings {
  /** How much of the loop you see and approve. New players start in Story. */
  playStyle: PlayStyle;
  /** Set once the game has offered to move you from Story to Adventurer, so it only asks once. */
  offeredAdventurer?: boolean;
  /** Every word in the game's screens. Your heroes still work in whatever language you write to them. */
  language?: "en" | "ja";
  /** How long a hero waits for your answer in Wait mode before taking "no" for an answer. Default 300 seconds. */
  askTimeoutSec?: number;
  /** The hero who sits in the Council's third seat: a cheap, fast model asked three times, unanimous answers only. */
  seer?: string;
  /** Explanation depth, from Beginner to Hardcore. Default Adventurer. */
  knowledge?: KnowledgeLevel;
  /** Pause at save points so the player can Tag-In, Guard, Rewind, or Foresight. */
  checkpoints?: boolean;
  /** Where the project lives: a private home on GitHub that the game made, or only this computer. Unset until asked. */
  home?: { on: "github" | "here"; url?: string };
}

export interface World {
  version: 1;
  /** Made with the guild. Matched with a record in the player's own folder (trust.ts). */
  id?: string;
  /** The practice guild of `fcrpg play --demo`, where bosses and lands can be changed for show. Never set in a real guild. */
  practice?: boolean;
  settings?: Settings;
  party: Character[];
  enemies: Enemy[];
  treasury: { gold: number; spent: number };
  battles: BattleReport[];
  /** Unfinished work is never a verdict or a Vault approval. */
  recoveries?: import("./recovery.ts").Interrupted[];
  /** Times you chose a different lead than the Council suggested. The Ledger learns your preferences from them. */
  choices?: Array<{ questType: QuestType; chosen: string; over: string; at: string }>;
  /** Party Rally gauge, 0–100. */
  overdrive?: number;
  /** Gear ids the guild owns (starters plus earned relics). */
  inventory?: string[];
  /** Relics dropped by tough quest wins. */
  relics?: RelicDrop[];
  /** Times you said a spell caused trouble. Each counts as a lost battle for that exact spell. */
  spellTrouble?: SpellTrouble[];
}

/** What the harness lets an adapter do. Derived from tier, enforced by adapters. */
export interface Permissions {
  read: boolean;
  write: boolean;
  exec: boolean;
  network: boolean;
  openPr: boolean;
  merge: boolean;
  /** Putting something out in the world: a deploy, a published package, a release. No rank has it, so it is always the player's call. */
  publish: boolean;
  recruit: boolean;
  maxGoldPerBattle: number;
}

export type Formation = "relay" | "pincer" | "siege";

/** One part of a Siege: a name, the victory conditions it covers, and optionally the hero who takes it. */
export interface SiegePart {
  id: string;
  after?: string[];
  name: string;
  criteria: string[];
  hero?: string;
}
