// Each review belongs to one draft, set of conditions and project revision.
import { createHash, randomUUID } from "node:crypto";
import { runShell } from "./adapters/adapter.ts";
import { gitNotYours, runGit } from "./git.ts";
import { onBattlefield } from "./gate.ts";
import { changes, combineInstance, discard, integrationState, instanceDir, keepVerified } from "./instance.ts";
import { askBeforeMassLoss } from "./losses.ts";
import { proofOf } from "./quests.ts";
import { distinctConditionIds, prerequisiteContext } from "./queue.ts";
import { guildNotYours } from "./trust.ts";
import { safeCheck } from "./stages.ts";
import type { Store } from "./store.ts";
import type { BattleReport, Character, Enemy, InstanceInfo, World } from "./types.ts";

type Vote = { id: string; yes: number; received: number; expected: number; reasons?: string[] };
export interface Assessment {
  base: string;
  revision: string;
  other: boolean;
  readers: { id: string; name: string; destination: string; gold: number; mp: number; status: "waiting" | "reserved" | "answered" | "unknown" }[];
  votes: Vote[];
}

export interface VaultRecord {
  invitation?: { ticket: string; stamp: string; until: number };
  // Billing evidence survives a stopped process. Only a fully guarded
  // assessment may contribute votes to rows() or authorize a Keep.
  pendingAssessment?: Assessment;
  assessment?: Assessment;
  goals: string;
  revision?: string;
  other?: boolean;
  answers: { id: string; answer: "yes" | "no" }[];
  combined?: { instance: InstanceInfo; other: boolean; passing: string[] };
  votes?: Vote[];
  trials?: { id: string; job: Character["job"]; tier: Character["tier"]; promotion: boolean }[];
  partial?: boolean;
}

const stale = "This review changed. Open the Vault again.";
const moved = "Your project changed. Check the combined draft in the Vault before keeping it.";
const changed = "The goals changed. Review the quest again before starting over.";
const human = "Check each goal first or save this as unfinished work.";
const digest = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");

export function goalStamp(q: Enemy): string {
  return digest([q.id, q.criteria.map(c => [c.id, c.description, c.proof, c.check, c.owner]), q.guard, q.requires]);
}

export function review(w: World, id: string, other: boolean) {
  if (process.env.FCRPG_CHARACTER) throw new Error("Only the player decides what is kept.");
  const b = w.battles.find(r => r.id === id);
  if (!b || b.review !== "pending") throw new Error(stale);
  const q = w.enemies.find(e => e.id === b.enemyId);
  if (!q || !distinctConditionIds(q) || (b.vault && b.vault.goals !== goalStamp(q))) throw new Error(changed);
  if (other && !b.alternate) throw new Error("This battle has no other approach to keep.");
  const original = other ? b.alternate : b.instance;
  const combined = b.vault?.combined?.other === other ? b.vault.combined : undefined;
  return { q, b, original, combined, chosen: combined?.instance ?? original };
}

async function projectHead(cwd: string) {
  const result = await runGit(["rev-parse", "--verify", "HEAD"], { cwd, timeoutMs: 30_000 });
  if (result.code !== 0 || !/^[a-f0-9]{40,64}$/.test(result.stdout.trim())) throw new Error(stale);
  return result.stdout.trim();
}

/** Run the command checks. FCRPG_BASE is the commit the battle started from, so a check can ask what changed. */
export async function runChecks(enemy: Enemy, cwd: string, base?: string): Promise<Set<string>> {
  const met = new Set<string>();
  const env = { ...process.env, FCRPG_BASE: base ?? "" };
  for (const k of enemy.criteria) {
    if (!k.check) continue;
    const r = await runShell(k.check, { cwd, timeoutMs: 10 * 60_000, env });
    if (r.code === 0) met.add(k.id);
  }
  return met;
}

function rows(b: BattleReport, q: Enemy, other: boolean) {
  const v = b.vault;
  const fresh = v?.combined?.other === other ? v.combined : undefined;
  const panel = v?.assessment;
  const matched = fresh && panel && panel.other === other && panel.base === fresh.instance.base &&
    panel.revision === (fresh.instance.savePoints.at(-1) ?? fresh.instance.base) ? panel : undefined;
  const alternate = b.handoff?.turns.find(t => t.state === "alternative");
  const unavailable = new Set(b.handoff?.team?.assignments.filter(a => a.state !== "joined")
    .flatMap(a => q.parts?.find(p => p.id === a.part)?.criteria ?? []));
  return q.criteria.map(c => {
    const check = c.check;
    const passed = check ? (fresh ? fresh.passing.includes(c.id) : other ? !!alternate?.passing?.includes(c.id)
      : !!b.handoff?.passing?.includes(c.id) || (!b.handoff && c.met)) : undefined;
    const blocked = unavailable.has(c.id) || passed === false;
    const independent = !!fresh && !check && proofOf(c) === "judge";
    const ask = !blocked && !independent && (!!b.awaitingYou?.includes(c.id) || (!!(fresh || other) && proofOf(c) === "human"));
    const answer = ask && !!v?.other === other ? v?.answers.find(a => a.id === c.id)?.answer : undefined;
    // A judge's opinion of the original draft cannot certify a different tree.
    const vote = independent ? matched?.votes.find(r => r.id === c.id) : !fresh && !other ? v?.votes?.find(r => r.id === c.id) : undefined;
    const certified = !!(vote && matched && vote.expected > 0 && vote.expected === matched.readers.length &&
      vote.received === vote.expected && vote.yes === vote.expected && matched.readers.every(r => r.status === "answered"));
    const met = !blocked && (ask ? answer === "yes" : independent ? certified : passed ?? (!fresh && !other && c.met));
    return { id: c.id, text: c.description, check, passed, ask, answer, met, vote, independent, unavailable: unavailable.has(c.id) };
  });
}

/** No project check runs just because the player opened the Vault. */
export async function vaultView(w: World, id: string, cwd: string, other = false) {
  const { b, q, chosen, combined } = review(w, id, other);
  const head = chosen ? await projectHead(cwd) : undefined;
  // Pincer compares ordinary checks on both drafts but runs the safety
  // guard on the primary only. Ask before checking a guarded alternate.
  const needsCheck = !!chosen && (head !== chosen.base || (other && !!q.guard && !combined));
  if (chosen && needsCheck) await integrationState(cwd, chosen);
  const goals = rows(b, q, other);
  const key = digest([id, head, other, chosen, goalStamp(q), q.battlefield, b.vault?.revision, goals]);
  const questions = goals.filter(g => g.independent);
  const eligible = b.verdict.outcome === "victory" && !b.handoff?.needsVerification;
  const canAssess = !!combined && !needsCheck && eligible && questions.some(g => !g.met) &&
    !questions.some(g => g.vote && g.vote.received > g.vote.yes) &&
    goals.every(g => !g.unavailable && g.passed !== false);
  return { key, other, needsCheck, combined: !!combined, goals, guard: q.guard, canAssess,
    interrupted: !!(combined && b.vault?.pendingAssessment),
    readers: combined ? (b.vault?.pendingAssessment ?? b.vault?.assessment)?.readers : undefined,
    revision: chosen?.savePoints.at(-1) ?? chosen?.base, head,
    complete: !needsCheck && eligible && goals.length > 0 && goals.every(g => g.met) };
}

export async function reviewGoal(w: World, id: string, cwd: string, other: boolean, key: unknown, goal: unknown, answer: unknown) {
  const view = await vaultView(w, id, cwd, other);
  if (view.key !== key || view.needsCheck) throw new Error(stale);
  const row = view.goals.find(g => g.id === goal && g.ask);
  if (!row || (answer !== "no" && answer !== "yes" && answer !== "later")) throw new Error(stale);
  const { b, q } = review(w, id, other);
  const v = b.vault ??= { goals: goalStamp(q), answers: [] };
  v.answers = !!v.other === other ? v.answers.filter(a => a.id !== goal) : [];
  if (answer !== "later") v.answers.push({ id: row.id, answer });
  v.other = other;
  delete v.invitation;
  v.revision = randomUUID();
  return vaultView(w, id, cwd, other);
}

// Run only checks the player saw for this revision. Never rerun a paid judge.
export async function recheckBattle(w: World, store: Store, id: string, cwd: string, other: boolean, key: unknown) {
  const view = await vaultView(w, id, cwd, other);
  const { b, q, original } = review(w, id, other);
  if (!original || !view.needsCheck || view.key !== key) throw new Error(stale);
  if (store.isPaused() || q.approved === false || q.questions?.length) throw new Error("Resume the guild and approve the quest first.");
  const stranger = guildNotYours(cwd) ?? await gitNotYours(cwd);
  if (stranger) throw new Error(stranger);
  await prerequisiteContext(w, q, cwd);
  if ([q.guard, ...q.criteria.map(c => c.check)].some(cmd => cmd !== undefined && !safeCheck(cmd)))
    throw new Error("This check needs a new quest and approval.");
  const inst = await combineInstance(cwd, original);
  const old = b.vault?.combined;
  let passing: Set<string>;
  try {
    if (view.head !== inst.base) throw new Error(stale);
    passing = await runChecks(q, instanceDir(inst), inst.base);
    if (q.guard && (await runShell(q.guard, { cwd: instanceDir(inst), timeoutMs: 15 * 60_000 })).code !== 0)
      throw new Error("The project safety check failed. Your original draft is still in the Vault.");
    if (await integrationState(cwd, inst) !== "current" || (await vaultView(w, id, cwd, other)).key !== key) throw new Error(stale);
    await prerequisiteContext(w, q, cwd);
  } catch (err) {
    await discard(cwd, inst);
    throw err;
  }
  b.vault = { goals: goalStamp(q), answers: [], revision: randomUUID(), votes: b.vault?.votes, trials: b.vault?.trials,
    other, combined: { instance: inst, other, passing: [...passing] } };
  if (old) await discard(cwd, old.instance);
  return vaultView(w, id, cwd, other);
}

export interface KeepChoice { key?: unknown; partial?: boolean }

/** Keep both Pincer branches until all gates pass and the selected copy lands. */
export async function landDraft(w: World, id: string, cwd: string, other: boolean, agreed?: number, choice: KeepChoice = {}) {
  const { b, q, chosen, combined } = review(w, id, other);
  await prerequisiteContext(w, q, cwd);
  const view = await vaultView(w, id, cwd, other);
  if (view.needsCheck) throw new Error(other && q.guard
    ? "Run the safety check on this alternate draft before keeping it." : moved);
  if ((choice.key !== undefined || combined || b.vault?.revision || choice.partial) && choice.key !== view.key)
    throw new Error(stale);
  if (chosen) {
    if (chosen.savePoints.length && q.battlefield) {
      const files = (await changes(chosen)).files;
      const dir = instanceDir(chosen);
      if (files.some(file => !onBattlefield(file, { globs: q.battlefield!, cwd: dir }))) throw new Error(changed);
    }
    await askBeforeMassLoss(cwd, chosen, agreed);
  }
  if (!choice.partial && (view.goals.some(g => g.ask && !g.met) || combined && !view.complete)) throw new Error(human);
  const msg = chosen ? await keepVerified(cwd, chosen) : "Confirmed.";
  for (const copy of [b.instance, b.alternate, b.vault?.combined?.instance]) {
    if (copy && copy !== chosen && (copy.savePoints.length || copy === b.vault?.combined?.instance)) await discard(cwd, copy);
  }
  const v = b.vault ??= { goals: goalStamp(q), answers: [] };
  v.partial = !view.complete;
  delete v.combined;
  delete v.invitation;
  if (!combined) delete v.assessment;
  if (other || combined) {
    v.votes = v.assessment?.votes;
    b.verdict.judgedBy = [...(view.goals.some(g => g.check) ? ["tests"] : []),
      ...(v.assessment?.readers.map(r => r.id) ?? [])].join("+") || "nobody";
  }
  if (!!v.other !== other) v.answers = [];
  b.instance = chosen;
  delete b.alternate;
  return { msg, view };
}
