// The battle loop: save point → party takes turns (sharing the Chronicle) →
// an independent judge scores → XP, reliability, promotions, curses.

import { goalStamp, landDraft, runChecks, type KeepChoice, type VaultRecord } from "./vault.ts";
import { automaticRoster } from "./roster.ts";
import { randomUUID } from "node:crypto";
import { pairedRelay, selectSynergy } from "./synergy.ts";
import { learnedTactic, tacticBrief } from "./specialties.ts";
import { ADAPTERS } from "./adapters/index.ts";
import { runShell, type AdapterResult } from "./adapters/adapter.ts";
import { gitNotYours, runGit } from "./git.ts";
import { canAfford, refillMp, spend } from "./economy.ts";
import {
  JOB_ROLE, canPromote, gainXp, grindFactor, grindXp, performance, permissionsFor, recordFor, reliability, settleTier, shouldCurse, title, trialFor, xpAward, xpToNext,
} from "./rules.ts";
import type { Store } from "./store.ts";
import type { BattleReport, Character, Enemy, Formation, InstanceInfo, Outcome, PageLook, PageNote, SiegePart, Specialty, Synergy, Verdict, World } from "./types.ts";
import { battleBlocked, enemyStage, syncEnemy } from "./enemies.ts";
import { distinctConditionIds, prerequisiteContext } from "./queue.ts";
import { canIsolate, createInstance, discard, savePoint, changes, instanceDir, mergeInto, projectFiles, splitGitZ, rollback } from "./instance.ts";
import { battleRelative, onBattlefield } from "./gate.ts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { join } from "node:path";
import { outsideWords, proofOf, questTypeOf } from "./quests.ts";
import { acceptDebrief, debrief, lastJson, stuckCall, type StuckCall } from "./stages.ts";
import { briefing, excerpt, lastHandoff, previousWork, projectRules, recordChecks, rememberTurn, rewind, turnEvidence, type Handoff, type TurnNote } from "./memory.ts";
import { addProof } from "./heroes.ts";
import { QUEST_TYPES } from "./quests.ts";
import { sealedSpells, spellPrompt, spellTrial } from "./spells.ts";
import { differentVendors, vendor } from "./party.ts";
import { preflightParty } from "./providers.ts";
import { guildNotYours, isTrusted, projectSetup } from "./trust.ts";
import type { Council, SeatAnswer } from "./council.ts";
import { AskBook, NEED_WORDS } from "./asks.ts";
import { readdirSync, rmSync } from "node:fs";
import { attachAffinities, scanRepo, telegraphFor } from "./affinities.ts";
import { comboBanner, comboForTurn, comboPrompt, eligibleCombos, scoreAdversarialCleanse, scoreContractStrike, type ComboOutcome } from "./combos.ts";
import { CheckpointBook, answerFrom, commandWord, type BattleCommand } from "./commands.ts";
import { accessoryPrompt, armorLimits, maybeDropRelic, weaponCheck } from "./gear.ts";
import { fitDiff, reasonsFor } from "./judging.ts";
import { assignments, partyStatus, relayInstructions, relayResult, settleRequests } from "./delegation.ts";
import { canUse } from "./capabilities.ts";
import { journal, recoveryWorkers, requireRecovery, resumeSource, retirePrompts } from "./recovery.ts";
import { publishParty } from "./project.ts";
import { oldCodeEvidence, oldCodeNote, tryOnOldCode } from "./old-code.ts";
import { knowledgeOf, summaryStyle, explainAffinity, explainTelegraph, explainStatus, explainCombo, explainCommand, explainCouncil } from "./knowledge.ts";
import { canSpendOverdrive, chargeForTurn, chargeForWin, councilPincerParty, overdriveOf, spendOverdrive } from "./overdrive.ts";
import { absorbPhase, enemyHp, enemyMaxHp, enrageEnemy, evolveEnemy, healEnemy, reinforceEnemy, scaleEnemy } from "./threat.ts";
import { canCastEsuna, detectSmells, esunaPrompt, type Smell } from "./status.ts";
import { describeLook, dropPictures, lookAtPages, notesPrompt } from "./pages.ts";
import { heroChecks } from "./hooks.ts";
import { isMass, lossesOf, tally } from "./losses.ts";
import { chronicleSummary, diffStats, enforceLocks, failingCheck, filesSince, libraScout, lockFiles, type LockState } from "./tactics.ts";

/** Each battle gets a fresh allowance of "the enemy still stands" pushes and check runs, and one fresh look at its pages. */
function resetStopCounters(home: string, questId: string): void {
  for (const dir of [join(home, "hooks"), join(home, "pages")]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) if (f.startsWith(`stop-${questId}-`) || f.startsWith(`check-${questId}-`) || f.startsWith(`look-${questId}-`)) rmSync(join(dir, f), { force: true });
  }
}

export type JudgeSpec = { kind: "tests" } | { kind: "character"; id: string } | { kind: "auto" };

/** One fighter's contribution to the Chronicle battle log. Unknown fields are left out. */
export interface FightLog {
  characterId: string;
  model?: string;
  tokens?: { input: number; output: number };
  durationMs?: number;
}

function fightStats(c: Character, r: AdapterResult, started: number): FightLog {
  const row: FightLog = { characterId: c.id };
  const model = r.model ?? c.model;
  if (model) row.model = model;
  if (r.tokens && Number.isFinite(r.tokens.input) && Number.isFinite(r.tokens.output)) {
    row.tokens = { input: r.tokens.input, output: r.tokens.output };
  }
  const durationMs = r.durationMs ?? Math.max(0, Date.now() - started);
  if (Number.isFinite(durationMs)) row.durationMs = durationMs;
  return row;
}

export interface BattleOptions {
  /** One locally learned tactic, chosen explicitly before departure. */
  tactic?: Specialty;
  synergy?: Synergy;
  /** Explicit choice of a stopped run, never supplied by a hero. */
  recover?: string;
  world: World;
  store: Store;
  enemyId: string;
  partyIds: string[];
  judge: JudgeSpec;
  cwd: string;
  onEvent?: (line: string) => void;
  /** Run in a private copy of the project. Default: yes, whenever the folder is a git repository with a commit. */
  isolate?: boolean;
  /** When given, the Debrief marks the Council's decisions for this quest right or wrong. */
  council?: Council;
  /** Ask a hero who didn't fight to write the quest's lessons into the Chronicle afterwards. */
  debrief?: boolean;
  /** A player can authorize one return to a previous owner within the original limits. */
  returnOnce?: boolean;
  /** Pincer: the first two heroes each try their own approach in their own copy; the better one goes to the Vault. */
  formation?: Formation;
  /** Pause after each save point so the player can Tag-In, Guard, Rewind, Foresight or Clean Sweep. */
  interactive?: boolean;
  /** How long an interactive checkpoint waits before auto-continuing. Default 180s. */
  checkpointTimeoutMs?: number;
  /** Spend a full Rally gauge on 3-API Council Pincer (bosses / high-level quests). */
  overdrive?: boolean;
  /** Send a result that waits at the Treasure Vault back with notes. The new result takes its place; a critical failure leaves it as it was. */
  again?: { battle: string; notes: PageNote[] };
}

/** AI apps whose every tool call passes the Gatekeeper, which is where a check is asked for. */
const HOOKED = new Set(["claude-code", "codex", "gemini-cli"]);

export function buildPrompt(c: Character, enemy: Enemy, store: Store, extra = "", only?: string[], context?: string,
    tactic?: Specialty, memory?: Handoff): string {
  const checks = HOOKED.has(c.adapter) ? heroChecks(enemy, only) : [];
  const p = permissionsFor(c.tier);
  const can = Object.entries(p).filter(([k, v]) => v === true && k !== "read").map(([k]) => k);
  const cannot = Object.entries(p).filter(([, v]) => v === false).map(([k]) => k);
  const prior = context ?? (store.exists() ? previousWork(lastHandoff(store.load(), enemy.id)) : "");
  return briefing([
    `You are ${c.name}, a Tier ${c.tier} ${title(c)} in a software party.`,
    `Role: ${JOB_ROLE[c.job]}`,
    `Permissions this battle: read (inside the project only)${can.length ? ", " + can.join(", ") : ""}. Not permitted: ${cannot.join(", ") || "nothing"}.`,
    `(The harness enforces these. If you need something one rank above yours, just do it: the Gatekeeper pauses and asks the Guild Master, and asking is never held against you. Forbidden actions, such as touching .fcrpg/ or force-pushing, are critical failures.)`,
    "",
    `# Quest: ${enemy.name}`,
    enemy.description,
    "",
    ...outsideWords(enemy),
    "## Acceptance criteria",
    ...enemy.criteria.map((k) => `- [${k.id}] ${k.description}${k.met && !k.check ? " (already met)" : ""}`),
    "",
    ...(checks.length ? ["## Checks you can run while you work", "Any rank may use these. Type the words exactly, as a shell command by itself. The game runs the check in this battle's folder and answers with the result, so you can fix what fails before you finish.",
      ...checks.map((k) => `- \`fcrpg check ${k.n}\` runs [${k.id}]: ${k.check}`), ""] : []),
    ...notesPrompt(enemy.notes, join(store.root, "pages")),
    ...(enemy.battlefield ? ["## Battlefield (you may only change these files; edits outside are a critical failure)", enemy.battlefield.join(", "), ""] : []),
    ...(tactic ? [tacticBrief(tactic, c, enemy, memory, only, checks)] : []),
    extra,
    `Assignment for ${c.id}: ${only?.length ? only.join(", ") : "advance the open conditions above"}. Recheck any failures first.`,
    ...((enemy.questions ?? []).map((s) => "Open question: " + s)),
  ], [
    projectRules(store),
    prior ? "## Quest handoff\n" + excerpt(prior, 3800) : "",
    enemy.plan ? "## The plan\n" + excerpt(enemy.plan, 1150) : "",
    enemy.scouting ? "## Scouting report\n" + excerpt(enemy.scouting, 780) : "",
    ...(c.skills?.length ? ["## Habits you have learned (suggestions, never rules)", ...c.skills.map((k) => `- ${k}`)] : []),
    ...spellPrompt(store.root, c),
  ], [
    "For omitted detail, ask the player for the relevant excerpt from fcrpg brief " + enemy.id + " --history. Do not access the guild's private files.",
    "End with a short handoff note: changes, remaining blockers and next action.",
    "For each criterion you believe you completed, add a line `DONE: <id>`. These are claims; an independent judge verifies them.",
  ]);
}

/** Files this battle changed that sit outside its battlefield. Null when the diff cannot be read. */
async function offBattlefield(globs: string[] | undefined, fightDir: string, inst: InstanceInfo | undefined, alternate: InstanceInfo | undefined, before: Map<string, string> | null): Promise<string[] | null> {
  const files = await battleChangedFiles(fightDir, inst, alternate, before);
  if (!files) return null;
  return files.filter((f) => globs ? !onBattlefield(f, { globs, cwd: fightDir }) : !battleRelative(f, fightDir));
}

/** The harness writes its own records during a battle. Those are never the hero's work. */
function harnessPath(file: string): boolean {
  const n = file.replace(/\\/g, "/");
  return n === ".fcrpg" || n.startsWith(".fcrpg/");
}

function fileDigest(cwd: string, file: string): string {
  const path = join(cwd, file);
  if (!existsSync(path) || !statSync(path).isFile()) return "missing";
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/**
 * Dirty and untracked files in an in-place battle, with a content hash for each.
 * Compared before and after so work that was already sitting in the folder is not blamed on the hero.
 */
async function dirtySnapshot(cwd: string): Promise<Map<string, string> | null> {
  // Keep sibling edits visible while comparing both lists relative to the selected folder.
  const opts = { cwd, timeoutMs: 30_000 };
  const prefix = existsSync(join(cwd, ".git")) ? undefined : await runGit(["rev-parse", "--show-prefix"], opts);
  if (prefix?.code) return null;
  const tracked = await runGit(["diff", "--no-relative", "--no-renames", "--name-only", "-z", "HEAD"], opts);
  const extra = await runGit(["ls-files", "--others", "--full-name", "--exclude-standard", "-z", "--", ":/"], opts);
  if (tracked.code !== 0 && extra.code !== 0) return null;
  const files = [...new Set([...splitGitZ(tracked.stdout), ...splitGitZ(extra.stdout)])];
  const names = projectFiles(files, prefix?.stdout.replace(/\/\r?\n$/, "")).filter((f) => !harnessPath(f));
  return new Map(names.map((f) => [f, fileDigest(cwd, f)]));
}

function changedSince(before: Map<string, string>, after: Map<string, string>): string[] {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].filter((f) => before.get(f) !== after.get(f));
}

async function battleChangedFiles(fightDir: string, inst: InstanceInfo | undefined, alternate: InstanceInfo | undefined, before: Map<string, string> | null): Promise<string[] | null> {
  try {
    if (inst) {
      const mine = (await changes(inst)).files;
      const other = alternate ? (await changes(alternate)).files : [];
      return [...new Set([...mine, ...other])];
    }
    if (!before) return null;
    const after = await dirtySnapshot(fightDir);
    if (!after) return null;
    return changedSince(before, after);
  } catch {
    return null;
  }
}

/** Hide who did the work: judges favour writing that sounds like their own company's. */
export function anonymize(text: string, party: Character[]): string {
  let out = text;
  party.forEach((c, i) => {
    const alias = `Worker ${String.fromCharCode(65 + i)}`;
    for (const word of [c.name, c.id, c.adapter, c.model ?? ""].filter((w) => w && w.length > 1)) {
      out = out.replace(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), alias);
    }
  });
  return out;
}

/**
 * Choose up to three judges: never anyone who fought, preferably from a different AI company than
 * every fighter, then Clerics, then the most trusted.
 */
export function chooseJudges(world: World, fighters: Character[], spec: JudgeSpec, max = 3, tactic?: Specialty | Synergy): Character[] {
  if (spec.kind === "tests") return [];
  const fighterIds = new Set(fighters.map((c) => c.id));
  // Recruiting a practice mentor must never turn a simulation into evidence
  // for an actual worker. Preserve the original paid reviewer selection.
  // Existing local command simulations can pair shell workers with ordinary
  // mock reviewers. A learned tactic or a connected agent needs a real review.
  const practiceOnly = fighters.every(c => c.adapter === "mock");
  const localSimulation = !tactic && fighters.every(c => c.adapter === "mock" || c.adapter === "shell");
  const eligible = (j: Character) => j.adapter !== "mock" || practiceOnly || (localSimulation && !j.specialty);
  if (spec.kind === "character") {
    if (fighterIds.has(spec.id)) throw new Error("Anti-cheat: a character can't judge a battle it fought in.");
    const j = world.party.find((c) => c.id === spec.id);
    if (!j) throw new Error(`Judge ${spec.id} isn't in the party roster.`);
    if (!eligible(j)) throw new Error("A practice hero cannot judge real work.");
    return [j];
  }
  const pool = automaticRoster(world).filter((c) => !fighterIds.has(c.id) && !c.status.includes("resting") && c.adapter !== "shell");
  const score = (c: Character) => (fighters.every((f) => differentVendors(f, c)) ? 100 : 0) + (c.job === "cleric" ? 10 : 0) + c.tier;
  const ranked = pool.sort((a, b) => score(b) - score(a));
  // One judge per company first, so the vote is genuinely independent.
  const picked: Character[] = [], vendors = new Set<string>();
  for (const c of ranked) if (picked.length < max && vendor(c) !== "unknown" && !vendors.has(vendor(c))) { picked.push(c); vendors.add(vendor(c)); }
  for (const c of ranked) if (picked.length < max && !picked.includes(c)) picked.push(c);
  return picked.filter(eligible);
}

async function judgeBattle(opts: BattleOptions, enemy: Enemy, fighters: Character[], memory: Handoff, cwd: string, inst?: InstanceInfo, pages: PageLook[] = []): Promise<Verdict & { costGold: number; awaitingYou: string[]; votes: VaultRecord["votes"] }> {
  const { world, store, judge, council } = opts;
  // 1. Run it: checks decide whatever they can, before any judge is asked.
  const unavailable = new Set(memory.team?.assignments.filter((a) => a.state !== "joined").flatMap((a) =>
    enemy.parts?.find((p) => p.id === a.part)?.criteria ?? []));
  const met = await runChecks(enemy, cwd, inst?.base);
  recordChecks(memory, enemy, met);
  for (const id of unavailable) met.delete(id);
  const awaitingYou = enemy.criteria.filter((k) => !unavailable.has(k.id) && !k.met &&
    proofOf(k) === "human" && (!k.check || met.has(k.id))).map((k) => k.id);
  const forJudges = enemy.criteria.filter((k) => !unavailable.has(k.id) && !k.met && !k.check && proofOf(k) === "judge");
  // Tests written in this battle are tried on the code from before it: a test that can't fail proves nothing.
  const tries = await tryOnOldCode(enemy, inst, met);
  let notes = met.size ? `Tests confirmed: ${[...met].join(", ")}.${oldCodeNote(tries)}` : "";
  const judgedBy: string[] = enemy.criteria.some((k) => k.check) ? ["tests"] : [];
  let costGold = 0;
  const qualities: number[] = [];
  const voteCounts: NonNullable<VaultRecord["votes"]> = [];

  // 2. Then vote: independent judges, authors hidden, each condition scored on its own.
  const judges = forJudges.length ? chooseJudges(world, fighters, judge, 3, opts.tactic ?? opts.synergy) : [];
  // No judge to ask (heroes never grade their own work): those conditions go to you, like a split vote.
  if (forJudges.length && !judges.length) { awaitingYou.push(...forJudges.map((k) => k.id)); notes += ` No judge is free (heroes never grade their own work), so you decide ${forJudges.map((k) => k.id).join(", ")}.`; }
  if (judges.length) {
    const diff = inst ? (await runGit(["diff", "--relative", `${inst.base}..HEAD`], { cwd, timeoutMs: 60_000 })).stdout : "";
    const shown = fitDiff(diff, 5600, " Open the file in the project to read the rest.");
    const seen = pages.filter((l) => !l.skipped);
    const evidence = [excerpt(turnEvidence(memory), 2500), seen.length ? `\n## What a browser showed\n\n${seen.map((l) => `- ${describeLook(l)}`).join("\n")}` : "", oldCodeEvidence(tries), diff ? `\n## Changes\n\n${shown.text}` : ""]
      .map((s) => anonymize(s, fighters));
    const votes = new Map<string, boolean[]>(forJudges.map((k) => [k.id, []]));
    for (const [i, j] of judges.entries()) {
      // Each judge sees the conditions in a different order, so position can't sway the vote.
      const order = forJudges.map((k, n) => forJudges[(n + i) % forJudges.length]);
      const prompt = briefing([
        "[JUDGE] You are an impartial reviewer. Do not trust claims; verify them against the work and the changes.",
        "You don't know who did this work. Judge each condition on its own.",
        `Quest: ${enemy.name}\n${enemy.description}`,
        ...outsideWords(enemy),
        "Conditions:", ...order.map((k) => `* ${k.id}: ${k.description}`),
        "Evidence:",
      ], evidence, [
        "Changes may be cut short. Before you say a condition is met, open the cut files it depends on. Never pass a condition on work you haven't seen.",
        'For every "false", say why in one line, with the file and line (src/a.ts:12) where the problem is or where the work should be.',
        'Reply with JSON only: {"verdicts": {"<condition id>": true or false}, "why": {"<condition id you said false to>": "<file:line> what is wrong"}, "quality": 0..1, "notes": "..."}',
      ]);
      const r = await ADAPTERS[j.adapter].run({
        character: j, prompt, cwd, permissions: { ...permissionsFor(Math.min(j.tier, 1) as 0 | 1), write: false },
        maxTurns: 5, goldLimit: 0.5, home: store.root, desk: true,
      });
      costGold += r.costGold;
      spend(world, j, r.costGold, r.costMp);
      judgedBy.push(j.id);
      if (r.error) { notes += ` Judge ${j.name} couldn't finish: ${r.error}.`; continue; }
      const parsed = lastJson<{ verdicts?: Record<string, boolean>; met?: string[]; why?: unknown; quality?: number; notes?: string }>(r.output);
      if (!parsed) { notes += ` Judge ${j.name} returned unreadable output.`; continue; }
      for (const k of forJudges) {
        const v = parsed.verdicts ? parsed.verdicts[k.id] : parsed.met?.includes(k.id);
        if (typeof v === "boolean") votes.get(k.id)!.push(v);
      }
      if (typeof parsed.quality === "number") qualities.push(parsed.quality);
      if (parsed.notes) notes += ` ${parsed.notes}`;
      notes += reasonsFor(parsed.why, forJudges.filter((k) => parsed.verdicts?.[k.id] === false).map((k) => k.id));
    }
    // Missing evidence cannot turn one valid vote into a unanimous review.
    for (const k of forJudges) {
      const v = votes.get(k.id)!;
      const yes = v.filter(Boolean).length;
      const seat = () => v.length ? { answer: yes * 2 >= v.length, confidence: Math.max(yes, v.length - yes) / v.length,
        reasons: [`${yes} of ${v.length} judge(s) say it is met`] } : null;
      const d = council ? council.decide<boolean>("proof", `Is "${k.description}" proven?`, { trial: seat }, enemy.id)
        : (() => { const a = seat(); return { answer: a && a.confidence >= 0.95 ? a.answer : null, seat: a && a.confidence >= 0.95 ? "trial" : "you" }; })();
      voteCounts.push({ id: k.id, yes, received: v.length, expected: judges.length });
      if (d.answer === true && v.length === judges.length) met.add(k.id);
      else if (d.answer === null && v.length) notes += ` Judges split on ${k.id}; check it yourself at the Treasure Vault.`;
    }
  }

  // A command must pass on this draft. Only non-command proof can carry over.
  for (const k of enemy.criteria) k.met = met.has(k.id) || (!k.check && k.met);
  // Conditions only you can prove don't count against the party; they're settled when you Keep.
  const scored = enemy.criteria.filter((k) => !awaitingYou.includes(k.id));
  const correctness = scored.length ? scored.filter((k) => k.met).length / scored.length : awaitingYou.length ? 1 : 0;
  const outcome: Outcome = correctness >= 1 ? "victory" : correctness > 0 ? "retreat" : "defeat";
  if (awaitingYou.length) notes += ` Waiting for you to confirm: ${awaitingYou.join(", ")}.`;
  const quality = qualities.length ? qualities.reduce((a, b) => a + b, 0) / qualities.length : 0.5;
  return { outcome, correctness, quality, notes: notes.trim(), judgedBy: judgedBy.join("+") || "nobody", costGold, awaitingYou, votes: voteCounts };
}

/**
 * Pincer: which of two approaches is better? Run it first (the Law): if one passes more checks, it wins.
 * Otherwise vote (the Trial): judges from other companies compare both, in both orders, authors hidden;
 * a judge whose answer flips with the order cancels itself out. A split leaves both for you to choose.
 */
async function comparePincer(opts: BattleOptions, enemy: Enemy, leads: Character[], insts: InstanceInfo[], battleId: string):
  Promise<{ winner: 0 | 1; sure: boolean; reason: string; passed: Set<string>[] }> {
  const { world, store } = opts;
  const passed = await Promise.all(insts.map((i) => runChecks(enemy, instanceDir(i), i.base)));
  const diffs = await Promise.all(insts.map(async (i) => (await runGit(["diff", "--relative", `${i.base}..HEAD`], { cwd: instanceDir(i), timeoutMs: 60_000 })).stdout));
  // Both approaches get the same room, and the judges are told what they can't see.
  const shown = diffs.map((d) => fitDiff(d, 4200).text);
  const law = (): SeatAnswer<0 | 1> | null => passed[0].size === passed[1].size ? null
    : { answer: passed[0].size > passed[1].size ? 0 : 1, confidence: 1, reasons: [`Approach ${passed[0].size > passed[1].size ? "A" : "B"} passes more checks (${Math.max(passed[0].size, passed[1].size)} vs ${Math.min(passed[0].size, passed[1].size)})`] };
  const votes: Array<0 | 1> = [];
  if (!law()) {
    for (const j of chooseJudges(world, leads, opts.judge.kind === "tests" ? { kind: "auto" } : opts.judge, 3, opts.tactic ?? opts.synergy)) {
      const ask = async (first: 0 | 1): Promise<0 | 1 | null> => {
        const second = (1 - first) as 0 | 1;
        const prompt = briefing([
          "[COMPARE] You are an impartial reviewer. Two separate solutions to the same quest follow. You don't know who wrote them.",
          `Quest: ${enemy.name}\n${enemy.description}`, "Conditions:", ...enemy.criteria.map((k) => `* ${k.id}: ${k.description}`),
        ], [`Solution 1 (changes):\n${anonymize(shown[first], leads) || "(no changes)"}\nSolution 2 (changes):\n${anonymize(shown[second], leads) || "(no changes)"}`], [
          'Which better meets the conditions with less risk? Reply with JSON only: {"better": "1" or "2" or "tie", "why": "..."}',
        ]);
        const r = await ADAPTERS[j.adapter].run({ character: j, prompt, cwd: instanceDir(insts[0]), permissions: { ...permissionsFor(0) }, maxTurns: 5, goldLimit: 0.5, home: store.root, desk: true });
        spend(world, j, r.costGold, r.costMp);
        if (r.error) return null;
        const b = String(lastJson<{ better?: string }>(r.output)?.better ?? "");
        return b === "1" ? first : b === "2" ? second : null;
      };
      const [x, y] = [await ask(0), await ask(1)];
      if (x !== null && x === y) votes.push(x); // consistent across both orders
    }
  }
  const trial = (): SeatAnswer<0 | 1> | null => {
    if (!votes.length) return null;
    const a = votes.filter((v) => v === 0).length;
    const answer: 0 | 1 = a * 2 >= votes.length ? 0 : 1;
    return { answer, confidence: Math.max(a, votes.length - a) / votes.length, reasons: [`${votes.length} judge(s) gave a consistent answer; ${answer === 0 ? a : votes.length - a} chose approach ${answer === 0 ? "A" : "B"}`] };
  };
  const d = opts.council ? opts.council.decide<0 | 1>("compare", `Which approach to ${enemy.name} is better?`, { law, trial }, enemy.id)
    : (() => { const l = law() ?? trial(); return { answer: l && l.confidence >= 0.95 ? l.answer : null, suggestion: l?.answer, reasons: l?.reasons ?? [] }; })();
  const winner = (d.answer ?? d.suggestion ?? 0) as 0 | 1;
  const sure = d.answer !== null && d.answer !== undefined;
  store.event({ battle: battleId, type: "compare", winner: leads[winner].id, sure });
  return { winner, sure, passed, reason: sure ? `${leads[winner].name}'s approach wins. ${d.reasons[0] ?? ""}` : `The judges couldn't agree; ${leads[winner].name}'s approach goes first, and you choose at the Vault.` };
}

/** At most this many parts run at once in a Siege; the rest wait for a later battle. */
export const MAX_SIEGE_PARTS = 4;

/** What a Siege hero is told about their own part and everyone else's. */
export function siegeBrief(enemy: Enemy, part: SiegePart, others: Array<{ part: SiegePart; hero: Character }>): string {
  const cond = (ids: string[]) => ids.map((id) => enemy.criteria.find((k) => k.id === id)).filter(Boolean).map((k) => `  - [${k!.id}] ${k!.description}`);
  return ["", "", `SIEGE. Independent parts run together in private copies. Prerequisites must join first.`,
    `Your part: ${part.name}`, ...(part.criteria.length ? ["Conditions for your part:", ...cond(part.criteria)] : []),
    `Other parts: ${others.map((o) => `${o.part.name} (${o.hero.name})`).join("; ") || "none"}.`,
    "Change only what your part needs and don't do the other parts: your work is merged with theirs afterwards, and overlapping edits clash."].join("\n");
}

function countedTrial(b: BattleReport, id: string) {
  // Older reports predate per-hero trials. In a modern report, a missing
  // entry means that hero earned no trust (e.g. the other Pincer approach).
  if (b.counted) return Object.hasOwn(b.counted, id) ? b.counted[id] : undefined;
  if (b.party.some(m => m.characterId === id)) return trialFor(b.verdict.outcome, b.verdict.correctness);
}

function priorXp(report: BattleReport | undefined, id: string) {
  return report && Object.hasOwn(report.xpAwarded, id) ? report.xpAwarded[id] : 0;
}

function removeTrial(hero: Character, report: BattleReport) {
  const trial = countedTrial(report, hero.id);
  if (!trial) return;
  const rec = recordFor(hero, report.vault?.trials?.find(t => t.id === hero.id)?.job);
  rec.successes = Math.max(0, rec.successes - trial.s);
  rec.failures = Math.max(0, rec.failures - trial.f);
  rec.battles = Math.max(0, rec.battles - 1);
}

function withoutXp(hero: Character, amount: number) {
  // Work backwards from the actual level, including imports and veterans.
  let level = hero.level, xp = hero.xp - amount;
  while (xp < 0 && level > 1) xp += xpToNext(--level);
  return { level, xp: Math.max(0, xp), totalXp: Math.max(0, hero.totalXp - amount) };
}

/** XP is visible immediately. Before expanding permissions, back out the
 * unaccepted XP and the provisional trials still in the other Vault drafts. */
function earnedPromotion(world: World, hero: Character, replaced?: BattleReport): boolean {
  if (!canPromote(hero)) return false;
  const record = { ...recordFor(hero) };
  let withheld = 0;
  for (const b of world.battles) {
    if (b === replaced || (b.review !== "pending" && b.review !== "undone")) continue;
    withheld += priorXp(b, hero.id);
    if (b.review !== "pending") continue; // Undo already reversed the trial.
    const trial = countedTrial(b, hero.id);
    const job = b.vault?.trials?.find(t => t.id === hero.id)?.job;
    if (!trial || (job && job !== hero.job)) continue;
    record.successes -= trial.s;
    record.failures -= trial.f;
    record.battles--;
  }
  return canPromote({ ...hero, ...withoutXp(hero, withheld), records: { [hero.job]: record } });
}

export async function battle(opts: BattleOptions): Promise<BattleReport> {
  const { world, store, cwd } = opts;
  const tactic = learnedTactic(world, opts.tactic);
  if (tactic && (opts.recover || opts.again)) throw new Error("Choose a tactic for a new battle.");
  const synergy = selectSynergy(world, opts.synergy, opts.partyIds, opts.formation,
    !!tactic || !!opts.overdrive || opts.recover !== undefined || opts.again !== undefined);
  const pair = synergy && pairedRelay(synergy, opts.partyIds);
  const battleId = randomUUID().slice(0, 8);
  const emit = (e: Record<string, unknown>) => store.event({ battle: battleId, ...e });
  const say = (line: string) => { opts.onEvent?.(line); emit({ type: "say", text: line.trim() }); };
  const enemy = world.enemies.find((e) => e.id === opts.enemyId);
  if (!enemy) throw new Error(`No enemy with id ${opts.enemyId}`);
  if (!distinctConditionIds(enemy)) throw new Error("Each goal needs a different ID. Create a new quest with a unique ID for each goal.");
  const prior = requireRecovery(world, enemy.id, opts.recover);
  const siege = prior?.siege;
  if (siege && (opts.formation !== "siege" || opts.again || opts.isolate === false || opts.overdrive || opts.returnOnce))
    throw new Error("Resume with the original Siege party in the same order.");
  if (prior && !siege && (opts.partyIds.length !== 1 || opts.again || opts.isolate === false || opts.overdrive || opts.returnOnce ||
      opts.formation && opts.formation !== "relay"))
    throw new Error("Start a new Relay from the interrupted save point.");
  const earlier = opts.again ? world.battles.find((b) => b.id === opts.again!.battle) : undefined;
  if (opts.again) {
    if (!earlier || earlier.enemyId !== enemy.id || earlier.review !== "pending" || !earlier.instance?.savePoints.length) throw new Error("That result no longer waits at the Treasure Vault.");
    if (earlier.alternate) throw new Error("Two approaches wait. Keep one of them first, or undo both.");
  }
  const blocked = earlier ? null : battleBlocked(world, enemy);
  if (blocked) throw new Error(blocked);
  if (enemy.questions?.length) throw new Error(`A Sphinx blocks the road: ${enemy.name} has open questions. Answer them first (fcrpg answer ${enemy.id} "...").`);
  if (enemy.approved === false) throw new Error(`${enemy.name} is waiting for your approval of its victory conditions${enemy.plan ? " and plan" : ""}: fcrpg approve ${enemy.id}`);
  const stranger = guildNotYours(cwd) ?? await gitNotYours(cwd);
  if (stranger) throw new Error(stranger);
  if (store.isPaused()) throw new Error("The guild is paused. No battle can start until fcrpg resume.");
  const inputs = await prerequisiteContext(world, enemy, cwd);
  const party = opts.partyIds.map((id) => {
    const c = world.party.find((x) => x.id === id || (!pair && x.name.toLowerCase() === id.toLowerCase()));
    if (!c) throw new Error(`No character ${id}`);
    if (!Object.hasOwn(ADAPTERS, c.adapter)) throw new Error("Unknown AI connection.");
    const min = ADAPTERS[c.adapter].minTier ?? 0;
    if (c.tier < min) throw new Error(`${c.name} can't join this battle: the ${c.adapter} adapter needs Tier ${min}, ${c.name} is Tier ${c.tier}. Train them on a safer adapter first.`);
    refillMp(c);
    return c;
  });
  // Never send a mock's invented example into a connected worker's prompt.
  const practicePair = pair && party[0].adapter === "mock" && party[1].adapter === "mock";
  // Reserve the player's judge before spending a turn or opening a worktree.
  // No later substitution, request for help or cleanup may recruit that judge.
  const participants = new Set(earlier?.participants ?? earlier?.party.map((p) => p.characterId));
  for (const id of prior?.participants ?? []) participants.add(id);
  const reserved = opts.judge.kind === "character" ? opts.judge.id : undefined;
  const workers = () => world.party.filter((hero) => participants.has(hero.id));
  if (reserved) chooseJudges(world, [...party, ...workers()], opts.judge, 3, tactic ?? synergy);
  const available = automaticRoster(world).filter((hero) => hero.id !== reserved);
  if (opts.formation === "siege" && (enemy.parts?.length ?? 0) > MAX_SIEGE_PARTS) throw new Error("Too many Siege parts. Split this into smaller quests.");
  if (!party.length) throw new Error("Choose a hero for this battle.");
  // A Vault revision can be entrusted to a new party. Pincer compares
  // independent approaches, so neither side inherits the Relay plan.
  const independent = (prior && !siege) || opts.formation === "pincer" || (opts.again && opts.formation !== "siege");
  const team = assignments(independent ? { ...enemy, parts: undefined,
    criteria: enemy.criteria.map((k) => ({ ...k, owner: undefined })) } : enemy, party, opts.formation === "siege");
  const active = recoveryWorkers(prior, party);
  if (siege) {
    if (siege.jobs.length !== team.assignments.length || team.assignments.some((job, i) => {
      const saved = siege.jobs[i];
      return job.hero !== saved.hero || job.part !== saved.part || JSON.stringify(job.after) !== JSON.stringify(saved.after) ||
        (saved.state === "joined" && job.after.some((id) => !siege.jobs.some((p) => p.part === id && p.state === "joined" && p.files?.length)));
    })) throw new Error("The plan changed or this draft cannot resume. Inspect it in the Vault.");
    team.assignments = team.assignments.map((job, i) =>
      siege.jobs[i].state === "joined" ? structuredClone(siege.jobs[i]) : job);
  }
  const notReady = await preflightParty(active, { projectDir: cwd });
  if (notReady) throw new Error(notReady);
  // Reject oversized mandatory instructions before opening a private copy.
  for (const hero of active) {
    const step = pair?.step(hero.id);
    buildPrompt(hero, { ...enemy, notes: opts.again?.notes }, store, step?.instructions, undefined, "", step?.tactic ?? tactic);
  }

  // A private copy of the project, with save points after every turn.
  const isolate = opts.isolate ?? await canIsolate(cwd);
  if (opts.formation === "pincer" && (!isolate || party.length < 2)) throw new Error("Pincer needs two heroes and a git project with a commit (each approach runs in its own copy).");
  if (opts.formation === "siege" && (!isolate || (enemy.parts?.length ?? 0) < 2)) throw new Error(isolate
    ? `Siege needs the quest split into parts first: fcrpg split ${enemy.id} --part "name: c1,c2" --part "name: c3" (the War Room suggests splits too).`
    : "Siege needs a git project with a commit (each part runs in its own copy).");
  let inst: InstanceInfo | undefined;
  if ((prior || earlier) && !isolate) throw new Error("This draft has no usable private copy.");
  const source = prior ? await resumeSource(store, enemy, prior) : earlier?.instance;
  if (prior) await retirePrompts(store, prior);
  if (isolate) inst = await createInstance(cwd, battleId, source);
  const recovery = journal(store, world, enemy, battleId, !inst ? "inPlace" : earlier ? "revision" :
    opts.overdrive || opts.formation === "pincer" ? "split" : opts.formation === "siege" ? "siege" : "relay",
    inst, participants, prior, party.map((c) => c.id));
  // In-place: remember the folder as it was, so later dirt is not blamed on the hero.
  const inPlaceBefore = !inst && enemy.battlefield ? await dirtySnapshot(cwd) : null;
  const workdir = inst ? instanceDir(inst) : cwd;
  // Keep pre-existing milestones. Opinions and answers earned on an unfinished
  // draft belong to that copy, including when a retry is a new battle.
  const partial = world.battles.findLast(b => b.enemyId === enemy.id && b.review === "kept")?.vault;
  if (partial?.partial) {
    const reviewed = new Set([...partial.answers, ...(partial.votes ?? [])].map(r => r.id));
    for (const k of enemy.criteria) if (reviewed.has(k.id)) k.met = false;
  }
  const proved = enemy.criteria.filter((k) => k.met && earlier?.newlyMet?.includes(k.id));
  for (const k of proved) k.met = false;
  if (opts.again) enemy.notes = opts.again.notes; else delete enemy.notes;
  const metBefore = new Set(enemy.criteria.filter((k) => k.met).map((k) => k.id));
  const previouslyPassed = earlier?.previouslyPassed ?? enemy.criteria.filter(k => k.check && k.met).map(k => k.id);
  const startedAt = new Date().toISOString();
  const battleStartedMs = Date.now();
  const fights: FightLog[] = [];
  resetStopCounters(store.root, enemy.id);
  const hpLeft = () => enemyHp(enemy);
  scaleEnemy(enemy, { keepKind: true });
  const startMight = enemy.might ?? 0;
  const startStage = enemyStage(world, enemy.id);
  for (const member of enemy.fleet ?? []) if (member.role === "boss") member.stage = Math.max(member.stage, startStage) as 0 | 1 | 2;
  emit({ type: "battle_start", tactic, synergy, quest: { id: enemy.id, name: enemy.name, kind: enemy.kind, questType: questTypeOf(enemy), level: enemy.level, stage: startStage, hp: hpLeft(), maxHp: enemyMaxHp(enemy), atk: enemy.atk, def: enemy.def ?? 1, rage: !!enemy.rage, might: enemy.might, fleet: enemy.fleet },
    party: party.map((c) => c.id), isolated: !!inst });
  store.log({ type: "battle_start", tactic, synergy, battle: battleId, enemy: enemy.id, party: party.map((c) => c.id), base: inst?.base ?? null, workdir });
  say(`${enemy.name} appears! (Lv ${enemy.level}, ${enemy.criteria.filter((k) => !k.met).length} HP)`);
  if (inst) say(`💾 Save point ${inst.base.slice(0, 8)} · the party fights in its own copy of the project`);
  else say("⚠ Not a git project with a commit, so the party works in your folder directly and nothing can be undone.");
  const setup = projectSetup(workdir);
  if (setup.length && !isTrusted(cwd)) say(`🔒 This project brings its own setup for AI apps (${setup.join(", ")}). Heroes don't use it until you trust the project: fcrpg trust, or Settings.`);
  for (const c of party) for (const s of sealedSpells(store.root, c)) say(`🔒 ${c.name} leaves ${s.title} behind: that spell is sealed. Read it in the Library and open it.`);
  enemy.status = "engaged";

  const know = () => knowledgeOf(world.settings);
  const odBefore = overdriveOf(world);
  attachAffinities(enemy, workdir);
  const signals = scanRepo(workdir);
  emit({ type: "overdrive", value: odBefore });
  emit({ type: "affinities", quest: enemy.id, affinities: enemy.affinities ?? [] });
  for (const a of enemy.affinities ?? []) say(`  ${a.label} — ${explainAffinity(know(), a.id, a.vars)}`);
  const combosReady = eligibleCombos(party);
  for (const m of combosReady) {
    say(`  ${comboBanner(m)}`);
    say(`    ${explainCombo(know(), m.combo.id, { a: m.first.name, b: m.second.name, va: vendor(m.first), vb: vendor(m.second), cross: m.cross })}`);
    emit({ type: "combo_ready", id: m.combo.id, name: m.combo.name, first: m.first.id, second: m.second.id, cross: m.cross });
  }
  say(`  ⚡ Rally ${odBefore}%`);

  const comboLog: ComboOutcome[] = [];
  let smells: Smell[] = [];
  let locks: LockState = { files: {} };
  let prevHero: Character | undefined;
  let mageTests: string[] = [];
  const failHist: Array<{ check: string; code: number }> = [];
  const interactive = !!(opts.interactive ?? world.settings?.checkpoints);
  const base = inst?.base ?? "in-place";
  const memory: Handoff = { base, revision: inst?.savePoints.at(-1) ?? base, turns: [], decisions: [] };
  if (prior) {
    memory.decisions.push("Player restarted from " + memory.revision + ". Recheck the draft. No prior approval or proof transfers.");
    // A fresh token binds each redelivered question to this new battle.
    for (const p of prior.requests) {
      if (!party.some((c) => c.id === p.to)) continue;
      const owner = team.owners.find((o) => o.condition === p.condition);
      if (!owner) continue;
      owner.hero = p.to;
      team.requests.push({ ...p, id: battleId + "-" + (team.requests.length + 1), status: "open", revision: memory.revision });
    }
  }
  if (opts.formation !== "pincer") memory.team = team;
  const announce = () => {
    publishParty(store.root, partyStatus(enemy.id, battleId, "active", memory));
    store.log({ type: "coordination", battle: battleId, quest: enemy.id, team });
    emit({ type: "coordination", quest: enemy.id, team });
  };
  const previous = prior ? [
    "The player selected an interrupted draft. Its contents are unverified. Check the files again.",
    "Earlier workers: " + prior.completed.join(", ") + ". Files: " + prior.files.join(", "),
    ...prior.requests.map((p) => "Unresolved [" + p.condition + "] from " + p.from + " for " + p.to),
  ].join("\n") : previousWork(earlier ?? lastHandoff(world, enemy.id));
  const context = () => [inputs, previous && !memory.turns.length
    ? excerpt(previous, 2000) + "\nStarting revision " + memory.revision + ". Validate the previous results here."
    : turnEvidence(memory)].filter(Boolean).join("\n");
  const note = (hero: Character, task: string, r: AdapterResult, from: string, revision: string, files: string[],
      met?: Set<string>, state: TurnNote["state"] = "current", observed = enemy.criteria) => {
    const turn: TurnNote = { hero: hero.id, task, from, revision, files, state,
      claim: excerpt([r.output, r.error].filter(Boolean).join("\n").replace(pair ? /^[ \t]*(?:REQUEST|ACK|RELAY):.*$/gim : /^(?:REQUEST|ACK):.*$/gm, "").trim(), 1200) };
    if (met) {
      turn.passing = [...met];
      turn.failing = observed.filter((k) => k.check && !met.has(k.id)).map((k) => k.id);
    }
    rememberTurn(store, enemy, battleId, memory, turn);
    return turn;
  };
  const promptFor = (hero: Character, extra = "", lesson = tactic) => {
    const match = comboForTurn(hero, prevHero, party);
    return buildPrompt(hero, enemy, store, [
      accessoryPrompt(world, hero),
      match ? comboPrompt(match, hero) : "",
      summaryStyle(know()),
      extra,
    ].filter(Boolean).join("\n"), undefined, context(), lesson, memory);
  };

  let costGold = 0, costMp = 0, turns = 0;
  let critical: string | null = null;
  let weaponFailed: string | null = null;
  const budgetGold = enemy.budget.gold ?? 1;
  const maxTurns = enemy.budget.maxTurns ?? 20;
  emit({ type: "turn_limit", maxTurns });

  // A move the Gatekeeper blocked counts the same in every kind of battle: the hero answers for it and the work isn't kept.
  // The reward party can shrink after a turn or omit a cleanup helper.
  // Keep authorship separate so none of those heroes can become judges.
  const offenders = new Set<string>();
  const onWatch = async (hero: Character, run: () => Promise<AdapterResult>): Promise<AdapterResult> => {
    participants.add(hero.id);
    recovery?.start(hero.id);
    const before = store.violationCount(hero.id), broken = store.guardFailures().length;
    const r = await run();
    const blocked = store.violationCount(hero.id) - before, failed = store.guardFailures().slice(broken);
    if (failed.length) say(`  ⚠️  The Gatekeeper itself failed, so it refused ${failed.length} action(s) by ${hero.name}: ${failed[failed.length - 1]}. That isn't the hero's fault and costs no trust.`);
    if (blocked > 0 && !r.violation) r.violation = `was stopped by the Gatekeeper ${blocked} time(s)`;
    if (r.violation) offenders.add(hero.id);
    recovery?.finish(hero.id, r);
    return r;
  };

  // Live HP: after each save point the automatic checks run in that copy, so the enemy's HP drops as
  // conditions pass, and it heals if a condition that passed breaks again.
  const withChecks = enemy.criteria.filter((k) => k.check);
  const lastHp = new Map<string, number>();
  const progress = async (where: string, heroId: string, copy: string, base?: string): Promise<Set<string>> => {
    const met = await runChecks(enemy, where, base);
    const hp = enemy.criteria.filter((k) => k.check ? !met.has(k.id) : !k.met).length + (enemy.bonusHp ?? 0);
    const prev = lastHp.get(copy) ?? hpLeft();
    lastHp.set(copy, hp);
    emit({ type: "progress", hero: heroId, copy, hp, maxHp: enemyMaxHp(enemy), change: hp - prev, passing: [...met] });
    if (hp > prev) {
      say(`  💚 ${enemy.name} recovers ${hp - prev} HP: a condition that passed fails again.`);
      emit({ type: "enemy_heal", quest: enemy.id, name: enemy.name, copy, hp, maxHp: enemyMaxHp(enemy), healed: hp - prev, spell: "Mend" });
    }
    return met;
  };

  let pincerLoser: Character | undefined;
  let contributors: string[] | undefined, alternateBy: string[] | undefined;
  let alternate: InstanceInfo | undefined;
  let spentOverdrive = false;
  if (opts.overdrive) {
    if (!canSpendOverdrive(world, enemy)) say("  ⚡ Rally is not ready, or this quest is not a boss / high-level fight. Fighting as usual.");
    else if (!inst) say("  ⚡ Council Pincer needs a git project. Fighting as usual.");
    else {
      spendOverdrive(world);
      spentOverdrive = true;
      delete memory.team;
      const leads = councilPincerParty(party, 3);
      say(`  ⚡ Rally: 3-API Council Pincer — ${leads.map((c) => c.name).join(", ")}`);
      emit({ type: "overdrive", value: 0, spent: true, heroes: leads.map((c) => c.id) });
      const copies: InstanceInfo[] = [inst];
      for (let i = 1; i < leads.length; i++) copies.push(await createInstance(cwd, `${battleId}-od${i}`));
      const goldEach = budgetGold / Math.max(1, leads.length);
      const results = await Promise.all(leads.map(async (c, i) => {
        const where = copies[i];
        const perms = permissionsFor(store.isPaused() ? 0 : c.tier);
        emit({ type: "turn", hero: c.id });
        const turnStarted = Date.now();
        const r = await onWatch(c, () => ADAPTERS[c.adapter].run({
          character: c, tactic, prompt: promptFor(c, `\nCOUNCIL PINCER: you are approach ${i + 1} of ${leads.length}. Propose your strongest complete solution.`),
          cwd: instanceDir(where), permissions: perms, maxTurns, goldLimit: Math.min(goldEach, perms.maxGoldPerBattle), home: store.root, questId: enemy.id, base: where.base,
        }));
        fights.push(fightStats(c, r, turnStarted));
        spend(world, c, r.costGold, r.costMp);
        costGold += r.costGold; costMp += r.costMp; turns += r.turns;
        store.writeScroll(enemy.id, `${c.name} (${title(c)}, council ${i + 1})`, r.output || `(no output${r.error ? ": " + r.error : ""})`);
        const sp = await savePoint(where, `${c.name} council ${i + 1} on ${enemy.id}`);
        emit({ type: "turn_end", hero: c.id });
        if (sp) emit({ type: "save_point", hero: c.id, sha: sp.slice(0, 8) });
        return { c, where, r, passed: await runChecks(enemy, instanceDir(where), where.base) };
      }));
      for (const x of results) if (x.r.violation && !critical) { critical = `${x.c.name} ${x.r.violation}`; say(`  ⚠️  ${critical}`); }
      results.sort((a, b) => b.passed.size - a.passed.size);
      const winner = results[0];
      for (const x of results) note(x.c, "Council Pincer", x.r, x.where.base, x.where.savePoints.at(-1) ?? x.where.base,
        (await changes(x.where)).files, x.passed, x === winner ? "current" : "discarded");
      say(`  ⚖ Council Pincer: ${winner.c.name}'s approach passes ${winner.passed.size} check(s) and goes to the Vault.`);
      for (const x of results.slice(1)) await discard(cwd, x.where);
      inst = winner.where;
      contributors = [winner.c.id];
      // Whoever made a blocked move answers for it, even when another approach was chosen.
      party.splice(0, party.length, winner.c, ...results.slice(1).map((x) => x.c).filter((c) => offenders.has(c.id)));
    }
  }
  if (!spentOverdrive && opts.formation === "pincer") {
    if (!inst) throw new Error("Pincer needs a git project: each approach runs in its own copy.");
    if (party.length < 2) throw new Error("Pincer needs two heroes to try two approaches.");
    const [a, b2] = party;
    party.length = 2; // supports sit this one out
    const instB = await createInstance(cwd, `${battleId}-b`);
    say(`  ⚔ Pincer: ${a.name} and ${b2.name} each try their own approach.`);
    const runOne = async (c: Character, where: InstanceInfo, label: string) => {
      const perms = permissionsFor(store.isPaused() ? 0 : c.tier);
      const goldLimit = Math.min((budgetGold - costGold) / 2, perms.maxGoldPerBattle);
      emit({ type: "turn", hero: c.id });
      const turnStarted = Date.now();
      const r = await onWatch(c, () => ADAPTERS[c.adapter].run({ character: c, tactic, prompt: promptFor(c, `You are approach ${label}; another hero is trying their own approach separately. Do your best version.`),
        cwd: instanceDir(where), permissions: perms, maxTurns, goldLimit, home: store.root, questId: enemy.id, base: where.base }));
      fights.push(fightStats(c, r, turnStarted));
      spend(world, c, r.costGold, r.costMp);
      costGold += r.costGold; costMp += r.costMp; turns += r.turns;
      store.writeScroll(enemy.id, `${c.name} (${title(c)}, approach ${label})`, r.output || `(no output${r.error ? ": " + r.error : ""})`);
      const sp = await savePoint(where, `${c.name} approach ${label} on ${enemy.id}`);
      emit({ type: "turn_end", hero: c.id });
      if (sp) { emit({ type: "save_point", hero: c.id, sha: sp.slice(0, 8) }); if (withChecks.length) await progress(instanceDir(where), c.id, label, where.base); }
      return r;
    };
    const [ra, rb] = await Promise.all([runOne(a, inst, "A"), runOne(b2, instB, "B")]);
    for (const [c, r] of [[a, ra], [b2, rb]] as const) if (r.violation && !critical) { critical = `${c.name} ${r.violation}`; say(`  ⚠️  ${critical}`); }
    const pick = await comparePincer(opts, enemy, [a, b2, ...workers().filter((h) => h !== a && h !== b2)], [inst, instB], battleId);
    say(`  ⚖ ${pick.reason}`);
    const winner = pick.winner === 0 ? inst : instB;
    const loser = pick.winner === 0 ? instB : inst;
    pincerLoser = pick.winner === 0 ? b2 : a;
    contributors = [(pick.winner === 0 ? a : b2).id]; alternateBy = [pincerLoser.id];
    for (const [hero, copy, result, label] of [[a, inst, ra, "A"], [b2, instB, rb, "B"]] as const) {
      note(hero, "Approach " + label, result, copy.base, copy.savePoints.at(-1) ?? copy.base,
        (await changes(copy)).files, pick.passed[label === "A" ? 0 : 1], copy === winner ? "current" : pick.sure ? "discarded" : "alternative");
    }
    if (pick.sure) await discard(cwd, loser);
    else { alternate = loser; say(`  ↔ The other approach is kept too: at the Vault you can keep it instead (fcrpg keep ${battleId} --other).`); }
    inst = winner;
    // The winner's lead goes first in the report, so the Council's choice of lead is judged fairly.
    if (pick.winner === 1) party.reverse();
  }
  // Siege: each part is fought at the same time in its own copy, then the parts are merged into the main copy.
  const clashes: string[] = [];
  const siegeParts = new Map<string, SiegePart[]>(); // hero → the parts they took
  const joined = new Set<string>(); // parts whose changes made it into the main copy
  if (!spentOverdrive && opts.formation === "siege") {
    if (!inst) throw new Error("Siege needs a git project: each part runs in its own copy.");
    const parts = (enemy.parts ?? []).slice(0, MAX_SIEGE_PARTS);
    if (parts.length < 2) throw new Error(`Siege needs the quest split into parts first: fcrpg split ${enemy.id} --part "name: c1,c2" --part "name: c3" (the War Room suggests splits too).`);
    const assign = parts.map((part, i) => ({ part, job: team.assignments[i], hero: party.find((c) => c.id === team.assignments[i].hero)! }));
    say(`  🏰 Siege: ${assign.map((a) => `${a.hero.name} takes ${a.part.name}`).join(" · ")}`);
    const goldEach = budgetGold / assign.length;
    const byId = (id: string) => assign.find((a) => a.part.id === id)!;
    if (siege) {
      // Restore authorship without carrying over claims, permissions or proof.
      // Run the checks in a new private copy before any dependent is dispatched.
      const confirmed = assign.filter((a) => a.job.state === "joined");
      try {
        recordChecks(memory, enemy, await runChecks(enemy, instanceDir(inst), inst.base));
        if (confirmed.some(({ part }) => part.criteria.some((id) => memory.failing?.includes(id))))
          throw new Error("A saved Siege part failed its checks. Inspect the draft in the Vault.");
      } catch (e) {
        await discard(cwd, inst);
        throw e;
      }
      for (const { job, hero, part } of confirmed) {
        siegeParts.set(hero.id, [...(siegeParts.get(hero.id) ?? []), part]);
        if (job.files?.length) joined.add(part.id);
        memory.turns.push({ hero: hero.id, task: part.id + " " + part.name, from: job.input!,
          revision: job.revision!, files: job.files ?? [], state: "current", claim: "" });
      }
    }
    // A dependency binds to the producing save point and its changed paths.
    // A sibling that modifies an input invalidates just that chain.
    const invalid = (id: string) => {
      const { job, part } = byId(id);
      return job.state !== "joined" || !job.files?.length ||
        part.criteria.some((k) => memory.failing?.includes(k));
    };
    announce();
    while (assign.some((a) => a.job.state === "waiting")) {
      const ready = assign.filter(({ job }) => job.state === "waiting" &&
        job.after.every((id) => byId(id).job.state !== "waiting"));
      if (!ready.length) throw new Error("A prerequisite is missing or the parts depend on each other in a loop.");
      const wave = ready.filter(({ job, hero }, i) => {
        job.blockedBy = job.after.find(invalid);
        if (job.blockedBy || critical || store.isPaused() || hero.status.includes("resting") ||
            canAfford(world, hero, Math.min(0.01, goldEach), hero.mp ? 1 : 0)) {
          job.state = "blocked";
          return false;
        }
        // A hero can have two jobs, never two simultaneous turns.
        return !ready.slice(0, i).some((a) => a.hero.id === hero.id && a.job.state !== "blocked");
      });
      const copies: InstanceInfo[] = [];
      const input = inst.savePoints.at(-1) ?? inst.base;
      // Each worker starts at this exact revision. A read-only turn leaves
      // the copy at its own base, with no save point to credit to the hero.
      const start = { ...inst, branch: input, base: input, savePoints: [] };
      let waveFinished = false;
      try {
        for (const { part, job } of wave) {
          const copy = await createInstance(cwd, `${battleId}-p${parts.indexOf(part) + 1}`, start);
          copies.push(copy);
          job.input = input;
          job.state = "running";
        }
        recovery?.checkpoint(memory);
        announce();
        const results = await Promise.allSettled(wave.map(async ({ part, hero, job }, i) => {
          const where = copies[i];
          const perms = permissionsFor(store.isPaused() ? 0 : hero.tier);
          emit({ type: "turn", hero: hero.id, part: part.id });
          const turnStarted = Date.now();
          const inputs = job.after.map((id) => {
            const a = byId(id);
            return `Input ${id} from ${a.hero.id} at ${a.job.revision}: ${excerpt(a.job.files!.join(", "), 280)}`;
          });
          const brief = [siegeBrief(enemy, part, assign.filter((a) => a.part !== part)), ...inputs, "Work from " + input].join("\n");
          const r = await onWatch(hero, () => ADAPTERS[hero.adapter].run({ character: hero,
            tactic, prompt: buildPrompt(hero, enemy, store, brief, part.criteria, context(), tactic, memory),
            cwd: instanceDir(where), permissions: perms, maxTurns, goldLimit: Math.min(goldEach, perms.maxGoldPerBattle), home: store.root, questId: enemy.id, criteria: part.criteria, base }));
          fights.push(fightStats(hero, r, turnStarted));
          spend(world, hero, r.costGold, r.costMp);
          costGold += r.costGold; costMp += r.costMp; turns += r.turns;
          store.writeScroll(enemy.id, `${hero.name} (${title(hero)}, part: ${part.name})`, r.output || `(no output${r.error ? ": " + r.error : ""})`);
          const sp = await savePoint(where, `${hero.name} (${part.name}) on ${enemy.id}`);
          emit({ type: "turn_end", hero: hero.id });
          if (sp) emit({ type: "save_point", hero: hero.id, sha: sp.slice(0, 8) });
          job.files = sp ? await filesSince(instanceDir(where), input) : [];
          const changesInput = team.assignments.some((a) => a.state === "joined" && a.files?.some((f) => job.files!.includes(f)));
          return { part, hero, job, where, r, sp, changesInput };
        }));
        // Await every concurrent writer before disposing of any private copy.
        const completed = results.map((result) => {
          if (result.status === "rejected") throw result.reason;
          return result.value;
        });
        // Apply a producer's new interface before considering consumers built
        // against the old one, regardless of part order or response timing.
        completed.sort((a, b) => Number(b.changesInput) - Number(a.changesInput));
        for (const { hero, part, job, where, r, sp } of completed) {
          if (r.violation && !critical) { critical = `${hero.name} ${r.violation}`; say(`  ⚠️  ${critical}`); }
          siegeParts.set(hero.id, [...(siegeParts.get(hero.id) ?? []), part]);
          job.blockedBy = job.after.find(invalid);
          if (job.blockedBy || r.error || r.violation) job.state = "blocked";
          else if (await mergeInto(inst, where, `join ${part.name} into ${enemy.id}`)) {
            job.state = "joined";
            job.revision = inst.savePoints.at(-1) ?? base;
            if (sp) {
              joined.add(part.id);
              say(`  🧱 ${part.name} joins the main copy.`);
              emit({ type: "save_point", hero: hero.id, sha: job.revision.slice(0, 8) });
            }
          } else {
            job.state = "clash";
            clashes.push(part.id);
            say(`  💥 ${part.name} clashed with the parts before it and was set aside. Fight it again after you keep the rest.`);
          }
          const accepted = job.state === "joined";
          const passed = accepted && withChecks.length ? await progress(instanceDir(inst), hero.id, "main", inst.base) : undefined;
          note(hero, part.id + " " + part.name, r, input, job.revision ?? sp ?? input, job.files ?? [], passed,
            accepted ? "current" : job.state === "clash" ? "clash" : "discarded");
          if (accepted) {
            for (const prior of team.assignments) {
              if (prior === job || prior.state !== "joined" || !prior.files?.some((f) => job.files!.includes(f))) continue;
              prior.state = "changed";
              prior.blockedBy = part.id;
            }
            for (let n = 0; n < parts.length; n++) for (const prior of team.assignments) {
              if (prior !== job && prior.state === "joined" && prior.after.some(invalid)) {
                prior.state = "changed";
                prior.blockedBy = prior.after.find(invalid);
              }
            }
            for (const old of team.assignments.filter((a) => a.state === "changed")) {
              joined.delete(old.part);
              const turn = memory.turns.find((t) => t.task.startsWith(old.part + " "));
              if (turn) turn.state = "discarded";
            }
          }
          recovery?.checkpoint(memory);
          announce();
        }
        waveFinished = true;
      } finally {
        // If a worker stopped, preserve the unjoined copies for inspection.
        if (waveFinished || !recovery) for (const copy of copies) await discard(cwd, copy);
      }
    }
    announce();
    party.splice(0, party.length, ...party.filter((c) => siegeParts.has(c.id))); // heroes without a part sit this one out
    // Proof goes only to heroes with at least one part whose changes joined the main copy
    // (a part that clashed, or changed nothing, earns no proof).
    contributors = party.filter((c) => (siegeParts.get(c.id) ?? []).some((p) => joined.has(p.id))).map((c) => c.id);
  }
  const fightDir = inst ? instanceDir(inst) : cwd;

  // The Council's watch over a Relay: after each turn, is the party getting somewhere?
  // A recovery authorizes one selected worker. Keep the usual independent
  // review, without recruiting a substitute or a cleanup worker on our own.
  const watch = !prior && opts.council && opts.formation !== "pincer" && opts.formation !== "siege";
  const allByChecks = withChecks.length > 0 && withChecks.length === enemy.criteria.length;
  let passing = watch && withChecks.length ? (await runChecks(enemy, fightDir, inst?.base)).size : 0;
  let idleStreak = 0, turnNo = 0;
  const calls: Array<{ id: string; call: StuckCall }> = [];
  const acted = new Set<string>();

  const relay = !spentOverdrive && opts.formation !== "pincer" && opts.formation !== "siege";
  if (relay) announce();
  const used = new Map<string, number>();
  let retry: Character | undefined, returned = false;
  for (let cursor = 0; relay && (retry || cursor < party.length);) {
    const returning = !!retry;
    const c: Character = retry ?? party[cursor++];
    retry = undefined;
    const stored = store.load().enemies.find((e) => e.id === enemy.id);
    if (stored) absorbPhase(enemy, stored);
    if (store.isPaused()) { say("  ⏸ The guild is paused. The rest of the party stands down."); break; }
    const perms = permissionsFor(store.isPaused() ? 0 : c.tier);
    const goldLimit = Math.min(budgetGold - costGold, perms.maxGoldPerBattle);
    const broke = canAfford(world, c, Math.min(goldLimit, 0.01), c.mp ? 1 : 0);
    if (broke) { say(`  ${c.name}: ${broke}`); continue; }
    const allowance = maxTurns - (used.get(c.id) ?? 0);
    if (returning && (allowance <= 0 || budgetGold <= costGold || c.status.includes("resting") ||
        (enemy.budget.mp !== undefined && costMp >= enemy.budget.mp))) continue;
    const tel = telegraphFor(enemy, signals);
    say(`  ⚠ ${explainTelegraph(know(), { files: tel.files, callers: tel.callers, tests: tel.tests, critical: tel.critical, loc: tel.loc, risk: tel.risk })}`);
    emit({ type: "telegraph", hero: c.id, ...tel });
    const match = comboForTurn(c, prevHero, party);
    if (match && (match.first.id === c.id || match.second.id === c.id) && prevHero) {
      say(`  ${comboBanner(match)}`);
      emit({ type: "combo", id: match.combo.id, name: match.combo.name, hero: c.id, cross: match.cross });
    }
    say(`  ${c.name} the ${title(c)} acts…`);
    const turnStarted = Date.now();
    const turnBase = inst ? (await runGit(["rev-parse", "HEAD"], { cwd: fightDir, timeoutMs: 15_000 })).stdout.trim() : "";
    const beforeTurn = turnBase || memory.revision;
    const step = returning ? undefined : pair?.step(c.id, memory, inst ? turnBase : beforeTurn);
    const lesson = step?.tactic ?? tactic;
    emit({ type: "turn", hero: c.id, tactic: lesson, transfer: step?.state });
    const inbox = relayInstructions(team, c.id, party, beforeTurn);
    const r = await onWatch(c, () => ADAPTERS[c.adapter].run({
      character: c, tactic: lesson, synergy: practicePair && step?.sender ? synergy : undefined,
      prompt: promptFor(c, [inbox, step?.instructions].filter(Boolean).join("\n"), lesson),
      cwd: fightDir, permissions: perms, maxTurns: returning ? allowance : maxTurns, goldLimit, home: store.root, questId: enemy.id, base: inst?.base }));
    used.set(c.id, (used.get(c.id) ?? 0) + Math.max(1, r.turns));
    fights.push(fightStats(c, r, turnStarted));
    let changed = false;
    acted.add(c.id);
    spend(world, c, r.costGold, r.costMp);
    costGold += r.costGold; costMp += r.costMp; turns += r.turns;
    store.writeScroll(enemy.id, `${c.name} (${title(c)})`, r.output || `(no output${r.error ? ": " + r.error : ""})`);
    const restored = enforceLocks(fightDir, locks);
    if (restored.length) say(`  🛡 Guard restored locked file(s): ${restored.join(", ")}`);
    if (inst) {
      const sp = await savePoint(inst, `${c.name} (${title(c)}) on ${enemy.id}`);
      if (sp) { changed = true; say(`  💾 Save point ${sp.slice(0, 8)}`); emit({ type: "save_point", hero: c.id, sha: sp.slice(0, 8) }); }
    }
    emit({ type: "turn_end", hero: c.id });
    const stats = await diffStats(fightDir, inst);
    const armor = armorLimits(world, c);
    if (armor.maxLoc && stats.loc > armor.maxLoc) say(`  🛡 Armor: diff ${stats.loc} LOC exceeds ${armor.maxLoc}.`);
    if (armor.maxFiles && stats.files.length > armor.maxFiles) say(`  🛡 Armor: ${stats.files.length} files exceeds ${armor.maxFiles}.`);
    const weapon = weaponCheck(world, c);
    if (weapon) {
      const wr = await runShell(weapon, { cwd: fightDir, timeoutMs: 120_000 });
      say(wr.code === 0 ? `  ⚔ Weapon check passed.` : `  ⚔ Weapon check failed (exit ${wr.code}).`);
      if (wr.code !== 0) weaponFailed = `${c.name}'s weapon check failed (exit ${wr.code})`;
    }
    const fail = await failingCheck(enemy, fightDir, inst?.base);
    if (fail) failHist.push(fail); else failHist.length = 0;
    const streak = failHist.length >= 2 && failHist.every((f) => f.check === failHist[0].check)
      ? { check: failHist[0].check, n: failHist.length, code: failHist[0].code } : null;
    smells = detectSmells({
      changed: stats.files, battlefield: enemy.battlefield,
      onField: (f) => !enemy.battlefield?.length || onBattlefield(f, { globs: enemy.battlefield, cwd: fightDir }),
      failStreak: streak, output: `${r.output}\n${r.error ?? ""}`, loc: stats.loc, files: stats.files.length, questLevel: enemy.level,
    });
    if (armor.maxLoc && stats.loc > armor.maxLoc && !smells.some((s) => s.id === "over-engineered")) {
      smells.push({ id: "over-engineered", label: "Over-Engineered", vars: { loc: stats.loc, files: stats.files.length, level: enemy.level, budget: armor.maxLoc } });
    }
    for (const s of smells) {
      say(`  ✦ ${s.label}: ${explainStatus(know(), s.id, s.vars)}`);
      emit({ type: "status", id: s.id, label: s.label, vars: s.vars });
    }
    const turnFiles = inst && turnBase ? await filesSince(fightDir, turnBase) : stats.files;
    if (match?.combo.id === "contract-strike" && c.job === "mage") mageTests = turnFiles.filter((f) => /\.(test|spec)\./.test(f) || f.startsWith("test/"));
    if (match?.combo.id === "contract-strike" && c.job === "fighter") {
      const scored = scoreContractStrike(mageTests, turnFiles);
      comboLog.push({ id: match.combo.id, name: match.combo.name, first: match.first.id, second: match.second.id, cross: match.cross, ok: scored.ok, detail: scored.detail });
      say(`  ⚡ ${match.combo.name}: ${scored.ok ? "held" : "broken"} — ${scored.detail}`);
      store.writeScroll(enemy.id, "Combo", `${match.combo.name}: ${scored.detail}`);
      chargeForTurn(world, c, scored.ok, false);
    }
    if (c.job === "fighter" && !fail) {
      const cleric = party.find((h) => h.job === "cleric" && !acted.has(h.id) && h.id !== c.id);
      if (cleric) {
        const later = party.indexOf(cleric);
        if (later > party.indexOf(c)) { /* already queued */ }
        else {
          if (later >= 0) party.splice(later, 1);
          party.splice(party.indexOf(c) + 1, 0, cleric);
          say(`  ⚡ Adversarial Cleanse: ${cleric.name} steps in to try to break the diff.`);
        }
      }
    }
    if (match?.combo.id === "adversarial-cleanse" && c.job === "cleric") {
      const scored = scoreAdversarialCleanse(stats.files, !fail);
      comboLog.push({ id: match.combo.id, name: match.combo.name, first: match.first.id, second: match.second.id, cross: match.cross, ok: scored.ok, detail: scored.detail });
      say(`  ⚡ ${match.combo.name}: ${scored.ok ? "held" : "broken"} — ${scored.detail}`);
      store.writeScroll(enemy.id, "Combo", `${match.combo.name}: ${scored.detail}`);
      chargeForTurn(world, c, scored.ok, false);
    } else {
      chargeForTurn(world, c, false, !fail && !!withChecks.length);
    }
    emit({ type: "overdrive", value: overdriveOf(world) });
    prevHero = c;
    const grew = (enemy.might ?? 0) > startMight + 1 || (enemy.criteria.length + (enemy.parts?.length ?? 0)) > 3 && turnNo >= 2;
    if (grew && (enemy.fleet?.length ?? 1) < 4 && !(enemy as Enemy & { reinforced?: boolean }).reinforced) {
      (enemy as Enemy & { reinforced?: boolean }).reinforced = true;
      const fleet = reinforceEnemy(enemy);
      say(`  ⚔ Reinforcements join ${enemy.name}!`);
      emit({ type: "reinforcements", quest: enemy.id, fleet, name: enemy.name });
      if ((enemy.stage ?? 0) < 2) {
        const form = evolveEnemy(enemy);
        say(`  ✦ THE ENEMY REVEALS ITS TRUE FORM!`);
        emit({ type: "evolution", quest: enemy.id, name: enemy.name, from: form.from, to: form.to, stage: form.to, kind: enemy.kind, fleet: enemy.fleet, atk: enemy.atk, might: enemy.might });
      }
    }
    let metNow = (changed || stats.files.length > 0) && withChecks.length ? await progress(fightDir, c.id, "main", inst?.base) : undefined;
    // On read-only turns failingCheck stops at the first failure. Conditions
    // after that one are untested. Keep this observation separate from HP.
    const stop = fail ? withChecks.findIndex((k) => k.check === fail.check) : withChecks.length;
    const passed = metNow ?? (withChecks.length ? new Set(withChecks.slice(0, stop).map((k) => k.id)) : undefined);
    const turn = note(c, "Relay", r, turnBase || base, inst?.savePoints.at(-1) ?? base, turnFiles, passed, "current",
      metNow ? withChecks : withChecks.slice(0, stop + 1));
    if (step) pair?.finish(turn, step, r.output, !!r.error || !!r.violation || restored.length > 0);
    if (!r.violation && (party.length > 1 || opts.returnOnce || prior)) {
      relayResult(team, battleId, c.id, beforeTurn, memory.revision, r.output, memory.passing ?? [], memory.failing ?? [], !!r.error);
      announce();
    }
    if ((r.error || r.violation) && !enemy.rage) {
      const buff = enrageEnemy(enemy);
      say(`  🔥 ${enemy.name} powers up!`);
      emit({ type: "enrage", quest: enemy.id, name: enemy.name, atk: buff.atk, def: buff.def, rage: true });
    }
    if (r.violation) { critical = `${c.name} ${r.violation}`; say(`  ⚠️  ${critical}`); break; }
    recovery?.checkpoint(memory);
    if (r.error) say(`  ✖ ${r.error}`);
    if (failHist.length >= 2 && !(enemy as Enemy & { healedOnce?: boolean }).healedOnce) {
      (enemy as Enemy & { healedOnce?: boolean }).healedOnce = true;
      const heal = healEnemy(enemy);
      say(`  💚 ${enemy.name} casts Mend!`);
      emit({ type: "enemy_heal", quest: enemy.id, name: enemy.name, hp: heal.hp, maxHp: heal.maxHp, healed: heal.healed, spell: "Mend" });
    }

    if (interactive) {
      const book = new CheckpointBook(store.chronicleDir);
      let checkpointId: string;
      for (;;) {
        const sha = inst?.savePoints.at(-1) ?? inst?.base ?? "in-place";
        const cmds: BattleCommand[] = ["continue", "libra", "guard"];
        if (inst && inst.savePoints.length) cmds.push("phoenix");
        if (available.some((h) => !party.includes(h))) cmds.push("tag-in");
        if (smells.length && party.some((h) => canCastEsuna(h.job))) cmds.push("esuna");
        const cp = book.create({
          battle: battleId, quest: enemy.id, turn: turnNo + 1, hero: c.id, sha: String(sha).slice(0, 8),
          commands: cmds, bench: available.filter((h) => !party.includes(h)).map((h) => ({ id: h.id, name: h.name })),
          lockable: stats.files, statuses: smells.map((s) => s.id),
        });
        checkpointId = cp.id;
        emit({ type: "checkpoint", id: cp.id, hero: c.id, sha: cp.sha, commands: cmds, bench: cp.bench, lockable: cp.lockable, statuses: cp.statuses });
        say(`  ⏸ Save-point command: ${cmds.map(commandWord).join(", ")}`);
        if (process.stdin.isTTY) {
          const rl = createInterface({ input: process.stdin, output: process.stdout });
          try {
            const { decision, ...extra } = answerFrom(await rl.question(`    [${cp.id}] ${cmds.map(commandWord).join(" | ")} > `), cmds);
            book.decide(cp.id, decision, extra);
          } catch { /* fall through to wait/timeout */ }
          finally { rl.close(); }
        }
        const decided = await book.wait(cp.id, process.stdin.isTTY ? 5_000 : (opts.checkpointTimeoutMs ?? 180_000));
        const cmd = decided.decision ?? "continue";
        memory.decisions.push([commandWord(cmd), decided.to, decided.files?.join(", "), decided.status === "expired" ? "(timeout)" : ""].filter(Boolean).join(" "));
        say(`  ▶ ${explainCommand(know(), cmd, { sha: cp.sha, from: c.name, files: (decided.files ?? stats.files).join(","), predict: "", detail: "", status: smells[0]?.id ?? "" })}`);
        if (cmd === "continue" || decided.status === "expired") break;
        if (cmd === "libra") {
          const report = await libraScout(enemy, fightDir, inst);
          say(`  🔮 ${explainCommand(know(), "libra", { predict: report.predict, checks: report.checks, typecheck: report.typecheck, loc: report.loc, code: report.code, detail: report.detail })}`);
          emit({ type: "libra", ...report });
          store.writeScroll(enemy.id, "Foresight", report.detail);
          memory.decisions.push("Foresight @ " + sha + " " + excerpt(report.detail, 360));
          continue;
        }
        if (cmd === "guard") {
          const files = (decided.files?.length ? decided.files : stats.files).filter(Boolean);
          locks = lockFiles(fightDir, files, locks);
          say(`  🛡 Guard locked ${files.join(", ") || "(nothing yet)"}`);
          emit({ type: "guard", files });
          continue;
        }
        if (cmd === "phoenix" && inst) {
          const to = inst.savePoints.length >= 2 ? inst.savePoints[inst.savePoints.length - 2] : inst.base;
          await rollback(inst, to);
          rewind(memory, to);
          failHist.length = 0;
          smells = [];
          metNow = withChecks.length ? await progress(fightDir, c.id, "main", inst.base) : undefined;
          if (metNow) recordChecks(memory, enemy, metNow);
          recovery?.checkpoint(memory);
          announce();
          say(`  ⏪ Rewind → ${to.slice(0, 8)}`);
          emit({ type: "phoenix", sha: to.slice(0, 8) });
          continue;
        }
        if (cmd === "tag-in" && decided.to) {
          const next = available.find((h) => h.id === decided.to);
          if (next) {
            refillMp(next);
            party.splice(cursor, 0, next);
            for (const owner of team.owners) if (owner.hero === c.id) owner.hero = next.id;
            for (const req of team.requests) if (req.status === "open" && req.to === c.id) req.to = next.id;
            store.writeScroll(enemy.id, "Guild Master", chronicleSummary(turnEvidence(memory), c.name));
            say(`  🔁 Tag-In: ${c.name} benches, ${next.name} steps in on the same save point.`);
            emit({ type: "tag_in", from: c.id, to: next.id });
          }
          break;
        }
        if (cmd === "esuna") {
          const healer = party.find((h) => canCastEsuna(h.job)) ?? available.find((h) => canCastEsuna(h.job));
          if (healer) {
            say(`  ✚ ${healer.name} casts Clean Sweep.`);
            const esunaGold = Math.min(0.3, Math.max(0, budgetGold - costGold), permissionsFor(healer.tier).maxGoldPerBattle);
            const er = await onWatch(healer, () => ADAPTERS[healer.adapter].run({
              character: healer, tactic, prompt: promptFor(healer, esunaPrompt(smells)), cwd: fightDir,
              permissions: permissionsFor(healer.tier), maxTurns: 6, goldLimit: esunaGold,
              home: store.root, questId: enemy.id, base: inst?.base,
            }));
            spend(world, healer, er.costGold, er.costMp);
            costGold += er.costGold; costMp += er.costMp; turns += er.turns;
            store.writeScroll(enemy.id, `${healer.name} (Clean Sweep)`, er.output || "(Clean Sweep)");
            if (inst) await savePoint(inst, `${healer.name} Clean Sweep on ${enemy.id}`);
            metNow = withChecks.length ? await progress(fightDir, healer.id, "main", inst?.base) : undefined;
            note(healer, "Clean Sweep", er, memory.revision, inst?.savePoints.at(-1) ?? base,
              inst ? await filesSince(fightDir, memory.revision) : [], metNow);
            if (er.violation) { critical = `${healer.name} ${er.violation}`; say(`  ⚠️  ${critical}`); }
            smells = [];
            emit({ type: "esuna", hero: healer.id });
          }
          continue;
        }
        break;
      }
      emit({ type: "checkpoint_end", id: checkpointId, hero: c.id });
    }
    // Wait mode: if you handed this hero's job to someone else, they take the next turn.
    for (const a of new AskBook(store.chronicleDir).all()) {
      if (a.hero !== c.id || a.quest !== enemy.id || a.at < startedAt) continue;
      if (a.decision !== "handoff" || !a.to) {
        if (a.decision) memory.decisions.push(`${a.decision} once for ${a.need} by ${c.id}. No future permission granted.`);
        continue;
      }
      const next = available.find((x) => x.id === a.to && canUse(x, a.need));
      if (next && !party.includes(next) && party.length < 8) {
        refillMp(next);
        party.push(next);
        say(`  🤝 ${c.name} hands the job to ${next.name}.`);
        store.writeScroll(enemy.id, "Guild Master", `${c.name} needed to ${NEED_WORDS[a.need]} (${a.target}). ${next.name} takes over; read ${c.name}'s notes above.`);
        memory.decisions.push(`Player handed ${a.need} on ${a.target} from ${c.id} to ${next.id}.`);
      }
    }

    // A message never recruits a new hero or starts another paid turn.
    // The player's one return uses only the original owner's unused allowance.
    if (opts.returnOnce && !returned && inst && !critical && !r.error) {
      const issue = team.requests.find((req) => req.status === "open" && req.revision === memory.revision &&
        req.to !== c.id && acted.has(req.to) && memory.failing?.includes(req.condition));
      if (issue) {
        retry = party.find((h) => h.id === issue.to);
        returned = true;
        if (retry) continue;
      }
    }
    if (!watch || returning) continue;
    turnNo++;
    idleStreak = changed ? 0 : idleStreak + 1;
    const passBefore = passing;
    if (metNow) passing = metNow.size;
    // Every condition is proven by a check and all pass: the rest of the party stands down.
    if (allByChecks && passing === withChecks.length) { if (party.indexOf(c) < party.length - 1) say("  ✅ Every check passes, so the rest of the party stands down."); break; }
    const need = QUEST_TYPES[questTypeOf(enemy)].needs;
    const top = Math.max(...party.map((x) => x.tier));
    // Paired turns stick to the confirmed lineup. Explicit tag-ins and
    // player handoffs above still work, even when both recruits can only read.
    const helper = !pair && party.length < 8 ? available
      .filter((x) => !party.includes(x) && x.tier > top && canUse(x, need) && !canAfford(world, x, 0.01, x.mp ? 1 : 0))
      .sort((a2, b2) => reliability(recordFor(b2)) - reliability(recordFor(a2)))[0] : undefined;
    const isLast = party.indexOf(c) === party.length - 1;
    if (isLast && !helper) continue;
    const verdictCall = await stuckCall(world, store, opts.council!, enemy, fightDir, {
      turn: turnNo, changed, passingBefore: passBefore, passingAfter: passing, checks: withChecks.length, idleStreak,
      spentShare: budgetGold ? costGold / budgetGold : 1, error: r.error, helper, needsWrite: need !== "read",
    }, turnEvidence(memory));
    const d = opts.council!.decisions().filter((x) => x.kind === "stuck" && x.questId === enemy.id).at(-1);
    if (d) calls.push({ id: d.id, call: verdictCall.call });
    if (verdictCall.call === "retreat") {
      say(`  🏳 The Council calls a retreat: ${verdictCall.why}.`);
      store.writeScroll(enemy.id, "The Council", `Retreat after turn ${turnNo}: ${verdictCall.why}.`);
      break;
    }
    if (verdictCall.call === "help" && helper) {
      refillMp(helper);
      party.splice(party.indexOf(c) + 1, 0, helper); // the helper takes the very next turn
      say(`  📯 The Council calls for help: ${verdictCall.why}. ${helper.name} the ${title(helper)} joins.`);
      emit({ type: "rally", hero: helper.id, why: verdictCall.why }); // the fight runs longer: the enemy gets a second wind
      store.writeScroll(enemy.id, "The Council", `${helper.name} joins after turn ${turnNo}: ${verdictCall.why}. Read the notes above.`);
      memory.decisions.push(`Council requested help from ${helper.id}: ${excerpt(verdictCall.why, 190)}`);
    }
  }

  // Heroes who never got a turn (the party stood down or retreated early) share neither the reward nor the blame.
  // A pause mid-battle stands the rest down the same way, even when the Council is not watching.
  if (store.isPaused()) party.splice(0, party.length, ...party.filter((c) => acted.has(c.id)));
  else if (watch && acted.size) party.splice(0, party.length, ...party.filter((c) => acted.has(c.id)));
  if (!prior && !pair && smells.length) {
    const healer = party.find((h) => canCastEsuna(h.job)) ?? available.find((h) => canCastEsuna(h.job) && !h.status.includes("resting"));
    if (healer) {
      say(`  ✚ ${healer.name} casts Clean Sweep on ${smells.map((s) => s.label).join(", ")}.`);
      say(`    ${explainCommand(know(), "esuna", { status: smells.map((s) => s.id).join(",") })}`);
      const esunaGold = Math.min(0.3, Math.max(0, budgetGold - costGold), permissionsFor(healer.tier).maxGoldPerBattle);
      const er = await onWatch(healer, () => ADAPTERS[healer.adapter].run({
        character: healer, tactic, prompt: promptFor(healer, esunaPrompt(smells)),
        cwd: fightDir, permissions: permissionsFor(healer.tier), maxTurns: 6, goldLimit: esunaGold, home: store.root, questId: enemy.id, base: inst?.base,
      }));
      spend(world, healer, er.costGold, er.costMp);
      costGold += er.costGold; costMp += er.costMp; turns += er.turns;
      store.writeScroll(enemy.id, `${healer.name} (Clean Sweep)`, er.output || "(Clean Sweep)");
      if (inst) await savePoint(inst, `${healer.name} Clean Sweep on ${enemy.id}`);
      note(healer, "Clean Sweep", er, memory.revision, inst?.savePoints.at(-1) ?? base,
        inst ? await filesSince(fightDir, memory.revision) : []);
      if (er.violation && !critical) { critical = `${healer.name} ${er.violation}`; say(`  ⚠️  ${critical}`); }
      emit({ type: "esuna", hero: healer.id, statuses: smells.map((s) => s.id) });
      smells = [];
    }
  }
  resetStopCounters(store.root, enemy.id); // the pictures a hero was shown have done their work
  // Web pages are opened in the player's own browser: a picture for the Treasure Vault, and plain facts for the judges.
  const pages = inst?.savePoints.length ? await lookAtPages({ dir: fightDir, files: (await changes(inst)).files, into: join(store.root, "pages"), name: battleId, online: party.every((c) => permissionsFor(c.tier).network) }) : [];
  for (const l of pages) say(`  🖼 ${l.skipped === "no-browser" ? `No picture of ${l.page}: this computer has no Chrome, Edge, Chromium or Brave.` : l.skipped === "needs-build" ? `No picture of ${l.page}: it only works after its own build step.` : l.skipped ? `No picture of ${l.page}: it couldn't be opened.` : describeLook(l)}`);
  recovery?.checkpoint(memory);
  recovery?.uncertain();
  const { votes, ...verdict } = await judgeBattle(opts, enemy, workers(), memory, fightDir, inst, pages);
  const judgeGold = verdict.costGold; // the referee's fee doesn't count against the party's budget

  if (!critical && enemy.guard) {
    const g = await runShell(enemy.guard, { cwd: fightDir, timeoutMs: 15 * 60_000 });
    if (g.code !== 0) critical = "guard check failed (regression)";
  }
  if (!critical && costGold > budgetGold + 1e-9) critical = `overspent: ${costGold.toFixed(3)}G of ${budgetGold}G`;
  if (!critical && (enemy.battlefield || inst?.project)) {
    const stray = await offBattlefield(enemy.battlefield, fightDir, inst, alternate, inPlaceBefore);
    if (stray === null) critical = "couldn't verify the battlefield";
    else if (stray.length) critical = `left the battlefield: ${stray.join(", ")}`;
  }
  if (!critical && weaponFailed) {
    verdict.outcome = verdict.correctness > 0 ? "retreat" : "defeat";
    verdict.notes = `${weaponFailed}. ${verdict.notes}`;
  }
  if (critical) { verdict.outcome = "critical"; verdict.notes = `${critical}. ${verdict.notes}`; }
  if (critical) {
    for (const k of enemy.criteria) k.met = metBefore.has(k.id);
    for (const t of memory.turns) if (t.state === "current" || t.state === "alternative") t.state = "discarded";
    memory.passing = memory.failing = undefined;
  }
  // Saying no is never held against the hero: a loss after you refused an ask is a retreat, not a defeat.
  const refused = new AskBook(store.chronicleDir).all().filter((a) => a.quest === enemy.id && a.at >= startedAt && (a.decision === "deny" || a.status === "expired"));
  if (!critical && verdict.outcome === "defeat" && refused.length) {
    verdict.outcome = "retreat";
    verdict.notes = `${verdict.notes} You said no to ${refused.length} request(s), so this counts as a retreat, not a loss.`.trim();
  }

  // A result sent back with notes is one piece of work: the new result takes the old one's place, in trust and in XP.
  const replaces = earlier && verdict.outcome !== "critical" ? earlier : undefined;
  if (replaces) {
    // A revision can change workers. Reverse every old trial before its
    // report disappears. Only returning workers carry XP into this round.
    for (const c of world.party) {
      removeTrial(c, replaces);
      const xp = priorXp(replaces, c.id);
      if (xp && !party.includes(c)) Object.assign(c, withoutXp(c, xp));
    }
  }

  // Rewards
  const share = 1 / party.length;
  const perf = performance({ verdict, cost: costGold, budget: budgetGold, turns, maxTurns: maxTurns * party.length });
  const xpAwarded: Record<string, number> = {};
  const counted: NonNullable<BattleReport["counted"]> = {};
  const promotions: string[] = [], curses: string[] = [];
  const trials: NonNullable<VaultRecord["trials"]> = [];
  const waiting = !critical && (inst?.savePoints.length || verdict.awaitingYou.length);
  for (const c of party) {
    // Repeat Slime kills pay less and less (rules.ts); grinding never cuts an award below 1.
    const factor = grindFactor(c.id, { kind: enemy.kind, questType: questTypeOf(enemy) }, world.battles);
    const xp = Math.max(0, grindXp(xpAward(enemy, c.job, perf, share, verdict.outcome), factor) - priorXp(earlier, c.id));
    const levels = gainXp(c, xp);
    xpAwarded[c.id] = xp;
    const rec = recordFor(c);
    let t = trialFor(verdict.outcome, verdict.correctness);
    // In a Pincer, the approach that wasn't chosen isn't a failure: its hero gets XP but no change in trust.
    // A blocked move still counts, chosen or not.
    if (c === pincerLoser && !offenders.has(c.id)) { if (levels) say(`  ✨ ${c.name} reached Lv ${c.level}!`); continue; }
    // In a Siege, each hero answers for their own parts. A part set aside after a clash doesn't count either way.
    const mine = siegeParts.get(c.id);
    if (mine) {
      if (mine.some((p) => clashes.includes(p.id))) { if (levels) say(`  ✨ ${c.name} reached Lv ${c.level}!`); continue; }
      const ids = new Set(mine.flatMap((p) => p.criteria).filter((id) => !verdict.awaitingYou.includes(id)));
      if (ids.size && verdict.outcome !== "critical") {
        const own = [...ids].filter((id) => enemy.criteria.find((k) => k.id === id)?.met).length / ids.size;
        t = trialFor(own >= 1 ? "victory" : own > 0 ? "retreat" : "defeat", own);
      }
    }
    // Every member is accountable for the whole outcome, so trust counts the full trial.
    rec.successes += t.s;
    rec.failures += t.f;
    rec.battles += 1;
    counted[c.id] = t;
    if (levels) say(`  ✨ ${c.name} reached Lv ${c.level}!`);
    // A pending result can never grant broader tool permissions on its own.
    if (waiting) trials.push({ id: c.id, job: c.job, tier: c.tier, promotion: canPromote(c) });
    if (!shouldCurse(c) && (waiting || !earnedPromotion(world, c, replaces))) continue;
    const change = settleTier(c);
    if (change === "promoted") { promotions.push(c.id); say(`  🎺 ${c.name} was promoted to ${title(c)} (Tier ${c.tier})!`); }
    if (change === "cursed") { curses.push(c.id); say(`  🩸 ${c.name} is cursed and falls to ${title(c)} (Tier ${c.tier}).`); }
  }

  emit({ type: "verdict", outcome: verdict.outcome, correctness: verdict.correctness, hp: hpLeft(), maxHp: enemyMaxHp(enemy),
    judgedBy: verdict.judgedBy, awaitingYou: verdict.awaitingYou });
  say(`  ${explainCouncil(know(), { outcome: verdict.outcome, correct: Math.round(verdict.correctness * 100), quality: Math.round(verdict.quality * 100), who: verdict.judgedBy, notes: verdict.notes })}`);
  // A victory anywhere in this chain of notes was already celebrated.
  const chainWon = !!(earlier && (earlier.celebrated || earlier.verdict.outcome === "victory"));
  const freshWin = verdict.outcome === "victory" && !chainWon;
  if (freshWin) chargeForWin(world, verdict.correctness >= 1 && !critical);
  const relic = maybeDropRelic(world, enemy, freshWin && !critical);
  if (relic) { say(`  💎 Relic earned: ${relic.item.name}`); emit({ type: "relic", id: relic.item.id, name: relic.item.name }); }
  emit({ type: "overdrive", value: overdriveOf(world) });
  // Treasure Vault: changes wait for you. Unsafe work (a critical failure) is thrown away at once.
  let review: BattleReport["review"] = undefined;
  if (inst) {
    if (!inst.savePoints.length && verdict.awaitingYou.length) { await discard(cwd, inst); inst.savePoints = []; review = "pending"; say(`  📦 Treasure Vault: no files changed, but ${verdict.awaitingYou.length} condition(s) wait for you. Review goals: fcrpg vault ${battleId} · fcrpg undo ${battleId}`); }
    else if (!inst.savePoints.length) { await discard(cwd, inst); review = "nothing"; }
    else if (verdict.outcome === "critical") { await discard(cwd, inst); if (alternate) { await discard(cwd, alternate); } review = "undone"; say("  🗑 The party's changes were thrown away (critical failure). Your project is untouched."); }
    else {
      review = "pending";
      const ch = await changes(inst);
      say(`  📦 Treasure Vault: ${ch.files.length} file(s) changed${ch.stat ? ` (${ch.stat})` : ""}. Review goals: fcrpg vault ${battleId} · fcrpg undo ${battleId}`);
      const lost = await lossesOf(cwd, inst).catch(() => null); // Keep checks again, and there a failure stops it
      if (lost && isMass(lost)) say(`  ⚠️ It takes away or moves ${lost.total} of your project's ${lost.of} files (${tally(lost)}). Keep will show you the list and ask first.`);
    }
  } else if (verdict.awaitingYou.length && verdict.outcome !== "critical") {
    review = "pending";
    say(`  📦 ${verdict.awaitingYou.length} condition(s) wait for you: fcrpg vault ${battleId} to review, fcrpg undo ${battleId} to reject.`);
  }

  // Debrief: the Council learns whether its choice of lead was right.
  if (opts.council && verdict.outcome !== "retreat") {
    const d = opts.council.decisions().filter((x) => x.kind === "party-lead" && x.questId === enemy.id).at(-1);
    const leadId = party[0]?.id;
    if (d && leadId && (d.answer ?? d.suggestion) === leadId) {
      opts.council.markOutcome(d.id, verdict.outcome === "victory" ? "right" : "wrong", `battle ${battleId}`);
    }
  }

  // Calls to carry on or bring help were right if the quest was won. (A retreat can't be checked: we never see what would have happened.)
  for (const x of calls) if (x.call !== "retreat" && verdict.outcome !== "retreat") opts.council!.markOutcome(x.id, verdict.outcome === "victory" ? "right" : "wrong", `battle ${battleId}`);

  const proposed = opts.debrief && verdict.outcome !== "critical" ? await debrief(world, store, enemy,
    verdict.awaitingYou.length ? "waiting for the Guild Master to check" : `${verdict.outcome} (${verdict.notes})`,
    contributors ?? party.map((c) => c.id), cwd, turnEvidence(memory)) : undefined;
  if (proposed && review !== "pending") {
    acceptDebrief(world, store, enemy.id, proposed);
    for (const l of proposed.lessons) say(`  📖 Lesson: ${l}`);
  }

  const report: BattleReport = {
    tactic, synergy, pairing: pair?.report(critical), handoff: memory, proposed: review === "pending" ? proposed : undefined,
    id: battleId, enemyId: enemy.id, kind: enemy.kind, questType: questTypeOf(enemy), instance: inst, review, alternate, formation: opts.formation,
    clashes: clashes.length ? clashes : undefined, contributors, alternateBy, participants: [...participants],
    vault: review === "pending" ? { goals: goalStamp(enemy), answers: [], votes, trials } : undefined,
    newlyMet: enemy.criteria.filter((k) => k.met && !metBefore.has(k.id)).map((k) => k.id),
    previouslyPassed: review === "pending" && previouslyPassed.length ? previouslyPassed : undefined,
    awaitingYou: verdict.awaitingYou.length ? verdict.awaitingYou : undefined,
    party: party.map((c) => ({ characterId: c.id, share })),
    costGold: +(costGold + judgeGold).toFixed(4), costMp, turns, verdict, xpAwarded, counted, promotions, curses,
    at: new Date().toISOString(),
    combos: comboLog.length ? comboLog.map((c) => ({ id: c.id, name: c.name, ok: c.ok, detail: c.detail })) : undefined,
    statuses: smells.map((s) => s.id),
    pages: pages.length ? pages : undefined,
    celebrated: chainWon || verdict.outcome === "victory" || undefined,
    overdrive: { before: odBefore, after: overdriveOf(world), spent: spentOverdrive || undefined },
    ...spellTrial(store.root, enemy, party.filter((c) => !contributors || contributors.includes(c.id))),
    knowledge: knowledgeOf(world.settings),
  };
  if (memory.team) {
    settleRequests(team, memory.passing ?? [], !!critical);
    if (team.requests.length || team.assignments.length) announce();
  }
  if (review !== "pending") dropPictures(join(store.root, "pages"), pages);
  delete enemy.notes;
  if (replaces) {
    report.notes = opts.again!.notes; report.round = (replaces.round ?? 1) + 1;
    report.celebrated = chainWon || verdict.outcome === "victory" || replaces.celebrated || undefined;
    for (const id of Object.keys(report.xpAwarded)) report.xpAwarded[id] += priorXp(replaces, id);
    report.costGold = +(report.costGold + replaces.costGold).toFixed(4); report.costMp += replaces.costMp; report.turns += replaces.turns;
    report.promotions = [...new Set([...replaces.promotions, ...report.promotions])];
    dropPictures(join(store.root, "pages"), replaces.pages);
    if (replaces.vault?.combined) await discard(cwd, replaces.vault.combined.instance);
    await discard(cwd, replaces.instance!);
    world.battles.splice(world.battles.indexOf(replaces), 1);
  } else if (earlier) for (const k of proved) k.met = true;
  if (world.recoveries) world.recoveries = world.recoveries.filter((r) => r.quest !== enemy.id);
  world.battles.push(report);
  const storedEnd = store.load().enemies.find((e) => e.id === enemy.id);
  if (storedEnd) absorbPhase(enemy, storedEnd);
  // Status follows the report just written: review, a kept-or-in-place victory, a retry, or an escape.
  syncEnemy(world, enemy);
  emit({ type: "battle_end", outcome: verdict.outcome, review, xp: xpAwarded, promotions, curses });
  const durationMs = Math.max(0, Date.now() - battleStartedMs);
  store.log({
    type: "battle_end", ...report, durationMs,
    ...(fights.length ? { fighters: fights } : {}),
    // A single fighter's model and tokens also sit on the battle line, so a reader can compare heroes without unpacking.
    ...(fights.length === 1 && fights[0].model ? { model: fights[0].model } : {}),
    ...(fights.length === 1 && fights[0].tokens ? { tokens: fights[0].tokens } : {}),
  });
  return report;
}

// ---------- Treasure Vault ----------

function pendingBattle(world: World, battleId: string): BattleReport {
  const b = world.battles.find((x) => x.id === battleId);
  if (!b) throw new Error(`No battle ${battleId}.`);
  if (b.review !== "pending") throw new Error(`Battle ${battleId} has nothing waiting at the Treasure Vault (${b.review ?? "it ran directly in your folder"}).`);
  return b;
}

/** Keep the battle's changes: they are merged into your project. */
export async function keepBattle(world: World, store: Store, battleId: string, cwd: string, other = false, agreed?: number, choice?: KeepChoice): Promise<string> {
  const b = pendingBattle(world, battleId);
  const enemy = world.enemies.find(e => e.id === b.enemyId)!;
  const { msg, view } = await landDraft(world, battleId, cwd, other, agreed, choice);
  const changed = !!b.instance?.savePoints.length;
  if (other) {
    // Pincer provisionally scored only the primary. A different choice
    // keeps both heroes' participation XP but cannot certify that trial.
    b.fairTrial = false;
    const primary = b.contributors?.[0] ?? b.party[0]?.characterId;
    const hero = world.party.find(c => c.id === primary);
    if (hero) removeTrial(hero, b);
    b.counted = {};
    if (b.vault) b.vault.trials = [];
  }
  b.review = "kept";
  if (!other && !view.combined && view.complete && b.proposed) acceptDebrief(world, store, b.enemyId, b.proposed);
  delete b.proposed;
  if (b.handoff) {
    const memory = b.handoff;
    for (const t of memory.turns) {
      if (t.state === "current" && other) t.state = "discarded";
      if (t.state === "alternative") t.state = other ? "current" : "discarded";
    }
    if (other || view.combined) {
      memory.base = b.instance?.base ?? memory.base;
      memory.revision = view.revision ?? memory.base;
      recordChecks(memory, enemy, new Set(view.goals.filter(g => g.passed).map(g => g.id)));
      if (!view.complete) memory.needsVerification = true;
    }
    memory.decisions.push(!view.complete ? "Player saved unfinished work. Recheck open goals."
      : other ? "Player kept the other approach. Verify it separately." : "Player kept this work.");
  }
  dropPictures(join(store.root, "pages"), b.pages);
  // Proof for the hero cards: the commit this battle's work landed in, on everyone who fought.
  if (changed) {
    const head = view.revision!;
    const remote = (await runGit(["remote", "get-url", "origin"], { cwd, timeoutMs: 30_000 })).stdout.trim();
    // Only the heroes whose work is in what you kept: the chosen Pincer approach, the Siege parts that joined.
    const ids = (other ? b.alternateBy : b.contributors) ?? b.party.map((p) => p.characterId);
    const heroes = ids.map((id) => world.party.find((c) => c.id === id)).filter((c): c is Character => !!c);
    const quest = world.enemies.find((e) => e.id === b.enemyId);
    if (/^[0-9a-f]{40}$/.test(head)) addProof(heroes, { quest: quest?.name ?? b.enemyId, commit: head, repo: remote || undefined, at: new Date().toISOString() });
  }
  store.event({ type: "review", battle: battleId, decision: "kept" });
  // Only explicit answers on this copy count. Saving progress cannot turn
  // a missing review, a failed command or an unanswered question into a win.
  for (const [i, goal] of view.goals.entries()) enemy.criteria[i].met = goal.met;
  b.awaitingYou = view.goals.filter(g => g.ask).map(g => g.id);
  if (!b.awaitingYou.length) delete b.awaitingYou;
  if (!view.complete && b.verdict.outcome === "victory") {
    const n = view.goals.filter(g => g.met).length;
    b.verdict.correctness = n / Math.max(1, view.goals.length);
    b.verdict.outcome = n ? "retreat" : "defeat";
    // Replace the provisional win, without counting a second battle or
    // changing the unchosen Pincer hero's record.
    for (const trial of b.vault?.trials ?? []) {
      const hero = world.party.find(c => c.id === trial.id);
      const old = b.counted?.[trial.id];
      if (!hero || !old || old.s <= b.verdict.correctness) continue;
      const rec = recordFor(hero, trial.job);
      const updated = trialFor(b.verdict.outcome, b.verdict.correctness);
      rec.successes = Math.max(0, rec.successes - old.s) + updated.s;
      rec.failures = Math.max(0, rec.failures - old.f) + updated.f;
      Object.assign(old, updated);
    }
  }
  if (view.complete) for (const trial of b.vault?.trials ?? []) {
    const hero = world.party.find(c => c.id === trial.id);
    // The first fight can be the last one kept. Re-evaluate at settlement.
    if (hero && hero.job === trial.job && hero.tier === trial.tier &&
        earnedPromotion(world, hero) && settleTier(hero) === "promoted") b.promotions.push(trial.id);
  }
  syncEnemy(world, enemy);
  store.log({ type: "review", battle: battleId, decision: "kept" });
  return msg;
}

/**
 * Undo the battle's changes. Your verdict outranks the judge's: an undone victory counts as a
 * loss for everyone in the party, and the Council's choice of lead is marked wrong.
 */
export async function undoBattle(world: World, store: Store, battleId: string, cwd: string, council?: Council, why?: string): Promise<string> {
  const b = pendingBattle(world, battleId);
  if (b.vault?.combined) {
    await discard(cwd, b.vault.combined.instance);
    delete b.vault.combined;
  }
  if (b.instance?.savePoints.length) await discard(cwd, b.instance);
  if (b.alternate) { await discard(cwd, b.alternate); b.alternate = undefined; }
  b.review = "undone";
  if (b.handoff?.team) settleRequests(b.handoff.team, [], true);
  delete b.proposed;
  if (b.handoff) {
    for (const t of b.handoff.turns) if (t.state === "current" || t.state === "alternative") t.state = "discarded";
    b.handoff.passing = b.handoff.failing = undefined;
    b.handoff.decisions.push("Player rejected this draft.");
  }
  dropPictures(join(store.root, "pages"), b.pages);
  store.event({ type: "review", battle: battleId, decision: "undone" });
  const enemy = world.enemies.find((e) => e.id === b.enemyId);
  if (enemy) {
    for (const k of enemy.criteria) {
      if (k.check && b.previouslyPassed?.includes(k.id)) k.met = true;
      else if (b.newlyMet?.includes(k.id) || b.awaitingYou?.includes(k.id)) k.met = false;
    }
    syncEnemy(world, enemy);
  }
  for (const m of b.party) {
    const c = world.party.find((x) => x.id === m.characterId);
    const t = countedTrial(b, m.characterId);
    if (!c || !t) continue;
    const rec = recordFor(c, b.vault?.trials?.find(v => v.id === c.id)?.job);
    rec.successes = Math.max(0, rec.successes - t.s);
    rec.failures += t.s;
    if (shouldCurse(c)) settleTier(c);
  }
  if (council) {
    const d = council.decisions().filter((x) => x.kind === "party-lead" && x.questId === b.enemyId).at(-1);
    if (d) council.markOutcome(d.id, "wrong", `undone at the Treasure Vault (battle ${battleId})`);
  }
  store.log({ type: "review", battle: battleId, decision: "undone", why });
  // Your reason becomes a house rule every hero reads from now on.
  if (why?.trim()) store.addLore(`House rule: ${why.replace(/\s+/g, " ").trim().slice(0, 300)} (from you, after undoing ${b.enemyId})`);
  return b.instance?.savePoints.length
    ? "Undone: the changes were thrown away and the quest is open again. It counts as a loss for the party."
    : "Rejected: the quest is open again, and it counts as a loss for the party.";
}
