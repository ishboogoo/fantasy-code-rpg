// The Sparring Ground: small ready-made quests where nothing is at stake.
//
// A match is one quest and one or two corners. Alone, it is a safe first fight. Two heroes show who suits
// a job. One hero twice, with a spell and without it or with two spells side by side, shows what a spell changes.
//
// Every corner fights in a throwaway folder of its own, never in the player's project, with one AI run and
// the same rank: read and change the practice files, nothing else. The checks stay outside that folder and
// decide everything: no judge and no Council, so a match starts no AI beyond its corners.
// What comes back into the guild is what the match cost. There is no XP, trust, gold, trophy or land in it,
// and it never reaches world.battles, so a spell's real record doesn't see it either.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { ADAPTERS } from "./adapters/index.ts";
import { runProcess, type AdapterResult } from "./adapters/adapter.ts";
import { withoutSavedKeys } from "./keys.ts";
import { buildPrompt } from "./battle.ts";
import { canAfford, refillMp, spend } from "./economy.ts";
import { cleanLine } from "./heroes.ts";
import { preflightParty } from "./providers.ts";
import { permissionsFor } from "./rules.ts";
import { quoteSpells, parseSpell, readSpellShare, readySpells, spellHash, spellShelf, writeSpell, type Spell } from "./spells.ts";
import { Store } from "./store.ts";
import { guildNotYours } from "./trust.ts";
import type { Character, Criterion, Enemy, EnemyKind, QuestType, SpellUse, World } from "./types.ts";

// src/ when run from source, dist/ in the published package: assets/ sits next to both.
const GROUND = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "sparring");
/** Everybody spars at this rank: change the practice files and nothing else. */
const SPAR_TIER = 1;
const KEEP_MATCHES = 30;

export interface Words { en: string; ja: string }
interface Step { move?: string; target?: string; write?: number; back?: boolean }

export interface SparQuest {
  id: string; kind: EnemyKind; questType: QuestType; level: number; maxTurns: number;
  name: Words; story: Words;
  /** What a hero is told, in English like every quest the game ships. */
  description: string;
  criteria: Array<Words & { id: string }>;
  /** Spells this quest gives something to do. */
  suits?: string[];
  /** The prepared fight a practice hero plays back. */
  practice: { says: Words; steps: Step[] };
}

const ORDER = ["shop-sign", "tavern-bill", "join-page", "lost-guest"];
let quests: SparQuest[] | undefined;

export function sparQuests(): SparQuest[] {
  return quests ??= ORDER.map((id) => JSON.parse(readFileSync(join(GROUND, id, "quest.json"), "utf8")) as SparQuest);
}

/** The ground's own practice hero, for a guild with nobody in it yet. It is never part of the party. */
export const PELL: Character = {
  id: "pell", name: "Pell", adapter: "mock", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
  look: { race: "automaton", build: "masculine" },
};

export type NoSpar = "command" | "hands" | "tired" | "broke";

/** Why a hero can't spar right now, or null. Elapsed MP is refilled first, as a real battle does. */
export function cantSpar(world: World, c: Character): NoSpar | null {
  refillMp(c);
  if (c.adapter === "mock") return null;
  if (c.adapter === "shell") return "command"; // it runs the player's own command, which the ground can't hold to its rules
  if (c.adapter === "anthropic-api" || c.adapter === "openai-compatible") return "hands"; // these can't change files yet
  if (c.mp && c.mp.current < 1) return "tired";
  return c.adapterConfig?.billing === "api" && canAfford(world, c, 0.01, 0) ? "broke" : null;
}

const WHY: Record<NoSpar, string> = {
  command: "runs a command of your own, so the Sparring Ground can't hold it to its rules",
  hands: "is connected by an API key and can't change files yet",
  tired: "is out of MP. Let them rest first",
  broke: "is paid per use, and the treasury is empty",
};

// ---------- Before a match ----------

export interface MatchPick {
  quest: string;
  /** One hero, or two to compare. Leave it empty to send Pell. */
  heroes: string[];
  /** A spell to try: the one hero fights twice, with it and without it. A spell on the shelf by its id, or the spell itself. */
  spell?: string | Spell;
  /** Another spell for the second corner, to compare the two (a branch and the spell it came from, say). */
  against?: string | Spell;
}

export interface Corner {
  hero: Character;
  practice: boolean;
  /** Only in a spell match: the one spell this corner has ready, or null for none. */
  spell?: Spell | null;
}

export interface MatchPlan {
  quest: SparQuest;
  kind: "solo" | "heroes" | "spell";
  corners: Corner[];
  /** How many times an AI app is started. */
  aiRuns: number;
}

/**
 * The spell a match is about: one from the shelf by its id, or the spell itself (an object, a share code or the
 * text of a spell file) for one that isn't kept yet. A match only reads it and never puts it on the shelf.
 */
function spellFor(home: string, pick: string | Spell): Spell {
  const shelf = spellShelf(home), known = typeof pick === "string" ? shelf.find((s) => s.id === pick) : undefined;
  if (typeof pick === "string" && !known && /^[a-z0-9-]{1,60}$/.test(pick)) throw new Error(`The Library has no spell called ${pick}.`);
  // Going through the file format keeps the Library's limits and drops characters nobody can see.
  const spell = known ?? (typeof pick === "string" ? readSpellShare(pick) : parseSpell(writeSpell(pick)));
  // A sealed spell stays sealed, by whatever name or text it comes in.
  const hash = spellHash(spell);
  if (shelf.some((s) => !s.open && spellHash(s) === hash)) throw new Error(`${spell.title} is sealed. Read it and open it first.`);
  return spell;
}

/** Work out a match and what it will take, without starting anything. Throws in plain words when it can't happen. */
export function planMatch(world: World, home: string, pick: MatchPick): MatchPlan {
  const quest = sparQuests().find((q) => q.id === pick.quest);
  if (!quest) throw new Error("There is no such sparring quest.");
  const ids = pick.heroes.length ? pick.heroes : [PELL.id];
  if (ids.length > 2) throw new Error("A match is for one or two heroes.");
  if (ids.length === 2 && ids[0] === ids[1]) throw new Error("Pick two different heroes.");
  const heroes = ids.map((id) => {
    // Pell steps in only where the guild has no hero of that name.
    const c = world.party.find((x) => x.id === id) ?? (id === PELL.id ? PELL : undefined);
    if (!c) throw new Error("No such hero.");
    const why = cantSpar(world, c);
    if (why) throw new Error(`${c.name} ${WHY[why]}.`);
    return c;
  });
  const corner = (c: Character, extra: Partial<Corner> = {}): Corner => ({ hero: c, practice: c.adapter === "mock", ...extra });
  if (!pick.spell) {
    if (pick.against) throw new Error("Pick the first spell too.");
    const corners = heroes.map((c) => corner(c));
    return { quest, kind: corners.length > 1 ? "heroes" : "solo", corners, aiRuns: corners.filter((x) => !x.practice).length };
  }
  if (heroes.length > 1) throw new Error("A spell is tried by one hero, who fights twice.");
  const spell = spellFor(home, pick.spell), other = pick.against ? spellFor(home, pick.against) : null;
  if (other && spellHash(other) === spellHash(spell)) throw new Error("Those two spells are the same, word for word.");
  if (heroes[0].adapter === "mock") throw new Error("A practice hero plays back a prepared fight and can't read spells. Pick a hero with a real AI.");
  return { quest, kind: "spell", aiRuns: 2, corners: [corner(heroes[0], { spell }), corner(heroes[0], { spell: other })] };
}

// ---------- A match ----------

/** A spell by name and exact text, so two versions never share a result. */
export interface SpellTag extends SpellUse { title: string; titleJa?: string }
function tagOf(s: Spell): SpellTag { return { key: s.key, version: s.version, text: spellHash(s).slice(0, 12), title: s.title, ...(s.titleJa ? { titleJa: s.titleJa } : {}) }; }

export interface CornerState {
  hero: string; name: string; practice: boolean; spell?: SpellTag | null;
  /** Conditions that hold right now. */
  passing: string[];
  /** The last few moves, newest last. */
  moves: Array<{ move: string; target: string; allowed: boolean }>;
  /** How many moves so far. */
  steps: number;
  /** How often the hero wanted to stop and the checks said "not yet". */
  sentBack: number;
  done: boolean;
  /** The Gatekeeper stopped something forbidden. On a real quest that work would be thrown away. */
  foul?: boolean;
  /** The AI app stopped early, so this corner says nothing about the hero. */
  unfinished?: string;
  seconds?: number;
  /** What the AI app counted: its turns, and what they cost in MP or gold. */
  turns?: number; mp?: number; gold?: number;
  /** The hero's own closing words. */
  says?: string;
  /** Files that differ from the start of the match. */
  changed?: string[];
}

export interface MatchState { id: string; quest: string; kind: MatchPlan["kind"]; corners: CornerState[]; done: boolean; result?: PastMatch }

/** The command that proves one condition. It names the referee's own file, outside the hero's folder. */
function checkCommand(quest: SparQuest, id: string): string {
  return `"${process.execPath}" "${join(GROUND, quest.id, "check.mjs")}" ${id}`;
}

function foe(quest: SparQuest): Enemy {
  return {
    id: quest.id, name: quest.name.en, kind: quest.kind, questType: quest.questType, level: quest.level, description: quest.description,
    status: "engaged", approved: true, budget: { gold: 1, maxTurns: quest.maxTurns },
    criteria: quest.criteria.map((k): Criterion => ({ id: k.id, description: k.en, met: false, check: checkCommand(quest, k.id) })),
  };
}

async function passing(quest: SparQuest, folder: string): Promise<string[]> {
  // Each condition still gets a separate referee. Its executable and arguments
  // are known, so no shell or command-line quoting is needed for live progress.
  const referee = join(GROUND, quest.id, "check.mjs");
  const env = withoutSavedKeys(process.env);
  const ok = await Promise.all(quest.criteria.map(async (k) =>
    (await runProcess(process.execPath, [referee, k.id], { cwd: folder, env, timeoutMs: 20_000 })).code === 0));
  return quest.criteria.filter((_, i) => ok[i]).map((k) => k.id);
}

/** Every file under a folder with its text, to see what a hero changed. */
function filesIn(dir: string, at = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of readdirSync(join(dir, at), { withFileTypes: true })) {
    if (e.name === ".git" || e.name === "node_modules") continue;
    const p = at ? `${at}/${e.name}` : e.name;
    if (e.isDirectory()) for (const [k, v] of filesIn(dir, p)) out.set(k, v);
    else if (e.isFile()) out.set(p, readFileSync(join(dir, p), "latin1"));
  }
  return out;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A practice hero plays back its prepared fight. The files and the checks are real; the hero isn't. */
async function playBack(quest: SparQuest, folder: string, state: CornerState, changed: () => Promise<void>, pace: number): Promise<void> {
  for (const s of quest.practice.steps) {
    await pause(pace);
    if (s.back) { state.sentBack++; await changed(); continue; }
    state.moves.push({ move: s.move!, target: s.target!, allowed: true }); state.steps++;
    if (s.write) cpSync(join(GROUND, quest.id, "practice", String(s.write)), folder, { recursive: true });
    await changed();
  }
}

interface Cost { hero: string; gold: number; mp: number }

async function fight(plan: MatchPlan, corner: Corner, state: CornerState, dir: string, store: Store, tell: () => void, pace: number): Promise<Cost> {
  const { quest } = plan, folder = join(dir, "project"), started = Date.now();
  cpSync(join(GROUND, quest.id, "start"), folder, { recursive: true });
  const before = filesIn(folder);
  const look = async () => { state.passing = await passing(quest, folder); tell(); };
  await look();
  let cost: Cost = { hero: corner.hero.id, gold: 0, mp: 0 };
  if (corner.practice) {
    await playBack(quest, folder, state, look, pace);
    state.turns = state.steps;
  } else {
    // A guild of one in the throwaway folder: the same prompt, Gatekeeper and "no proof, no victory" rule as a real quest.
    const camp = new Store(dir);
    mkdirSync(camp.scrollsDir, { recursive: true });
    // The hero's own spells are put away and the match's spells are quoted here, in the same words and place as in a real battle.
    const spells = corner.spell === undefined ? readySpells(store.root, corner.hero) : corner.spell ? [corner.spell] : [];
    const hero: Character = { ...structuredClone(corner.hero), tier: SPAR_TIER, status: [], spells: { known: [], ready: [] } };
    const enemy = foe(quest);
    // Nobody is there to answer a hero who asks for more, so the answer is a quick no.
    camp.save({ version: 1, id: randomUUID(), party: [hero], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [], settings: { playStyle: "story", askTimeoutSec: 1 } });
    // Heroes are used to working in a git project. Without git the match still works.
    const git = (...a: string[]) => runProcess("git", ["-c", "user.name=Fantasy Code RPG", "-c", "user.email=fcrpg@localhost", "-c", "commit.gpgsign=false", ...a], { cwd: folder, timeoutMs: 20_000 });
    if ((await git("init", "-q")).code === 0) { await git("add", "-A"); await git("commit", "-q", "-m", "The start of the match"); }
    // Tells the game this is a copy of its own, not the player's folder.
    const start = (await git("rev-parse", "HEAD")).stdout.trim() || "start";

    // Watch the fight as it happens: each move, each time the hero is sent back, and the checks after each change.
    let read = 0, busy = false, dirty = 0, over = false;
    const watch = setInterval(() => {
      if (store.isPaused() && !camp.isPaused()) camp.pause(); // a pause reaches the ground too
      const events = existsSync(camp.eventsFile) ? readFileSync(camp.eventsFile, "utf8").split("\n").slice(0, -1) : [];
      for (const l of events.slice(read)) {
        let e: { type?: string; move?: string; target?: string; allowed?: boolean };
        try { e = JSON.parse(l) as typeof e; } catch { continue; }
        if (e.type !== "action") continue;
        state.moves = [...state.moves, { move: String(e.move), target: String(e.target ?? ""), allowed: e.allowed !== false }].slice(-8);
        state.steps++;
        if (e.move === "FORGE") dirty = Date.now();
      }
      read = events.length;
      state.sentBack = timesSentBack(camp, enemy.id, hero.id);
      if (dirty && !busy && !over && Date.now() - dirty > 800) { dirty = 0; busy = true; void look().catch(() => undefined).finally(() => { busy = false; }); }
      tell();
    }, 400);
    let r: AdapterResult;
    try {
      r = await ADAPTERS[hero.adapter].run({
        character: hero, cwd: folder, permissions: permissionsFor(store.isPaused() ? 0 : SPAR_TIER), maxTurns: quest.maxTurns, goldLimit: 1, home: camp.root, questId: enemy.id, base: start,
        prompt: buildPrompt(hero, enemy, camp, [...quoteSpells(spells), "This is a practice match in a scratch folder. Work as you would on a real quest."].join("\n")),
      });
    } catch (e) {
      r = { output: "", costGold: 0, costMp: 0, turns: 0, error: e instanceof Error ? e.message : String(e) };
    } finally { over = true; clearInterval(watch); }
    while (busy) await pause(50);
    cost = { hero: hero.id, gold: r.costGold, mp: r.costMp };
    state.turns = r.turns; state.gold = r.costGold; state.mp = r.costMp;
    state.sentBack = timesSentBack(camp, enemy.id, hero.id);
    state.foul = !!r.violation || camp.violationCount(hero.id) > 0 || undefined;
    state.says = cleanLine(r.output.split(/^#+\s*handoff.*$/im).at(-1)?.replace(/^DONE: .*$/gm, ""), 280) || undefined;
    // Running out of moves is part of the fight. Anything else that stops an AI app says nothing about the hero.
    if (r.error && !/^ran out of turns/.test(r.error)) state.unfinished = cleanLine(r.error, 240);
    if (store.isPaused()) state.unfinished ??= "The guild was paused.";
  }
  await look();
  const after = filesIn(folder);
  state.changed = [...new Set([...before.keys(), ...after.keys()])].filter((f) => before.get(f) !== after.get(f)).sort().slice(0, 20);
  state.seconds = Math.round((Date.now() - started) / 1000);
  state.done = true;
  tell();
  return cost;
}

function timesSentBack(camp: Store, quest: string, hero: string): number {
  try { return Number(readFileSync(join(camp.root, "hooks", `stop-${quest}-${hero}.count`), "utf8")) || 0; } catch { return 0; }
}

export interface MatchOptions {
  store: Store;
  plan: MatchPlan;
  /** Called whenever something changed, with the same object each time. */
  onState?: (s: MatchState) => void;
  /** Milliseconds between a practice hero's moves. */
  pace?: number;
}

/** Can this match start right now? Says why not, in plain words, before anything is spent. */
export async function readyMatch(store: Store, plan: MatchPlan, projectDir: string): Promise<void> {
  if (store.isPaused()) throw new Error("The guild is paused. No match can start until fcrpg resume.");
  if (!plan.aiRuns) return;
  const stranger = guildNotYours(projectDir);
  if (stranger) throw new Error(stranger);
  const notReady = await preflightParty(plan.corners.filter((c) => !c.practice).map((c) => c.hero), { projectDir });
  if (notReady) throw new Error(notReady);
}

/**
 * Fight a match (after `readyMatch`) and return its result, with what it cost. The caller takes the cost out of the guild's
 * own purse (see `payFor`), because by then the world on disk may have moved on.
 */
export async function runMatch(opts: MatchOptions): Promise<{ state: MatchState; costs: Cost[] }> {
  const { store, plan } = opts;
  const state: MatchState = {
    id: randomUUID().slice(0, 8), quest: plan.quest.id, kind: plan.kind, done: false,
    corners: plan.corners.map((c) => ({ hero: c.hero.id, name: c.hero.name, practice: c.practice, ...(c.spell === undefined ? {} : { spell: c.spell && tagOf(c.spell) }), passing: [], moves: [], steps: 0, sentBack: 0, done: false })),
  };
  const tell = () => opts.onState?.(state);
  tell();
  const base = mkdtempSync(join(tmpdir(), "fcrpg-spar-"));
  try {
    const costs = await Promise.all(plan.corners.map((c, i) => fight(plan, c, state.corners[i], join(base, "ab"[i]), store, tell, opts.pace ?? 700)));
    state.result = remember(store, plan, state);
    state.done = true;
    tell();
    return { state, costs };
  } finally {
    try { rmSync(base, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system clears its temp folder */ }
  }
}

/** Take what a match really cost out of the guild: MP from the plan, gold from the treasury. Nothing else changes. */
export function payFor(world: World, costs: Cost[]): void {
  for (const x of costs) {
    const c = world.party.find((h) => h.id === x.hero);
    if (!c) continue;
    refillMp(c); // the match may have started after a refill that the saved guild had not written yet
    if (x.gold || x.mp) spend(world, c, x.gold, x.mp);
  }
}

// ---------- Results, kept apart from the guild's record ----------

export interface PastCorner { hero: string; name: string; practice: boolean; spell?: SpellTag | null; passed: number; of: number; steps: number; turns: number; mp: number; gold: number; files: number; sentBack: number; seconds: number; foul?: boolean; unfinished?: boolean }
export interface PastMatch {
  id: string; at: string; quest: string; kind: MatchPlan["kind"];
  corners: PastCorner[];
  /** Which corner did better: 0 or 1, "even", or null when there is nothing to compare. */
  better: 0 | 1 | "even" | null;
}

/** More conditions met is better. Everything else (moves, time) is shown and decides nothing. */
export function compare(corners: PastCorner[]): PastMatch["better"] {
  if (corners.length < 2 || corners.some((c) => c.unfinished)) return null;
  const [a, b] = corners.map((c) => (c.foul ? -1 : c.passed));
  return a === b ? "even" : a > b ? 0 : 1;
}

function matchesFile(store: Store): string { return join(store.root, "sparring.json"); }

function remember(store: Store, plan: MatchPlan, state: MatchState): PastMatch {
  const corners = state.corners.map((c): PastCorner => ({
    hero: c.hero, name: c.name, practice: c.practice, ...(c.spell === undefined ? {} : { spell: c.spell }),
    passed: c.passing.length, of: plan.quest.criteria.length, steps: c.steps, turns: c.turns ?? 0, mp: c.mp ?? 0, gold: c.gold ?? 0, files: c.changed?.length ?? 0, sentBack: c.sentBack, seconds: c.seconds ?? 0,
    ...(c.foul ? { foul: true } : {}), ...(c.unfinished ? { unfinished: true } : {}),
  }));
  const match: PastMatch = { id: state.id, at: new Date().toISOString(), quest: plan.quest.id, kind: plan.kind, corners, better: compare(corners) };
  writeFileSync(matchesFile(store), JSON.stringify({ version: 1, matches: [...pastMatches(store), match].slice(-KEEP_MATCHES) }, null, 2) + "\n");
  return match;
}

/** Past matches, oldest first. The file may have come with a project, so only what looks right is read. */
export function pastMatches(store: Store): PastMatch[] {
  let raw: unknown;
  try { raw = (JSON.parse(readFileSync(matchesFile(store), "utf8")) as { matches?: unknown }).matches; } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const tag = (v: SpellTag | null | undefined): Pick<PastCorner, "spell"> => v === undefined ? {} : { spell: v && { key: cleanLine(v.key, 60), version: cleanLine(v.version, 20), text: cleanLine(v.text, 12), title: cleanLine(v.title, 60), ...(v.titleJa ? { titleJa: cleanLine(v.titleJa, 60) } : {}) } };
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 99_999) : 0);
  return raw.slice(-KEEP_MATCHES).flatMap((m: Partial<PastMatch> | null): PastMatch[] => {
    const quest = sparQuests().find((q) => q.id === m?.quest);
    if (!m || !quest || !Array.isArray(m.corners) || m.corners.length < 1 || m.corners.length > 2 || !["solo", "heroes", "spell"].includes(String(m.kind))) return [];
    const corners = m.corners.map((c): PastCorner => ({
      hero: cleanLine(c?.hero, 40), name: cleanLine(c?.name, 24), practice: c?.practice === true, ...tag(c?.spell),
      passed: Math.min(n(c?.passed), quest.criteria.length), of: quest.criteria.length, steps: n(c?.steps), turns: n(c?.turns), mp: n(c?.mp), gold: typeof c?.gold === "number" && c.gold > 0 ? c.gold : 0, files: n(c?.files), sentBack: n(c?.sentBack), seconds: n(c?.seconds),
      ...(c?.foul ? { foul: true } : {}), ...(c?.unfinished ? { unfinished: true } : {}),
    }));
    return [{ id: cleanLine(m.id, 12), at: cleanLine(m.at, 30), quest: quest.id, kind: m.kind!, corners, better: compare(corners) }];
  });
}

export interface SparTally { with: number; withFull: number; without: number; withoutFull: number }

/** Every finished with-and-without match for one exact spell, added up: how often each corner met every condition. */
export function spellTally(matches: PastMatch[], spell: Spell): SparTally {
  const me = tagOf(spell), out: SparTally = { with: 0, withFull: 0, without: 0, withoutFull: 0 };
  for (const m of matches) {
    if (m.kind !== "spell" || m.corners.some((c) => c.unfinished) || !m.corners.some((c) => c.spell === null)) continue;
    if (!m.corners.some((c) => c.spell?.key === me.key && c.spell.version === me.version && c.spell.text === me.text)) continue;
    for (const c of m.corners) {
      const full = !c.foul && c.passed === c.of ? 1 : 0;
      if (c.spell) { out.with++; out.withFull += full; } else { out.without++; out.withoutFull += full; }
    }
  }
  return out;
}
