// Quest dependencies cross battle boundaries. Only the game ledger and Git can
// establish readiness. A hero's message or a closed quest is never sufficient.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { enemyState, keptVictory, pendingReview } from "./enemies.ts";
import { runGit } from "./git.ts";
import { excerpt } from "./memory.ts";
import { activeBattle } from "./project.ts";
import { interrupted } from "./recovery.ts";
import type { Store } from "./store.ts";
import type { BattleReport, Enemy, World } from "./types.ts";

type State = "ready" | "blocked" | "questions" | "approval" | "active" | "interrupted" | "review" | "kept" | "closed" | "changed";
interface QueueRow {
  id: string;
  name: string;
  state: State;
  requires: string[];
  blockedBy: string[];
  review?: string;
  recovery?: string;
  revision?: string;
}
const invalid = "Choose distinct quests from this guild. A quest cannot depend on itself.";
const loop = "These quest prerequisites form a loop.";
const stale = "The quest queue changed. Reopen it and try again.";

export function validateQueue(quests: Enemy[]): void {
  const index = new Map(quests.map((q) => [q.id, q]));
  if (index.size !== quests.length) throw new Error(invalid);
  const done = new Set<string>(), visiting = new Set<string>();
  function visit(q: Enemy) {
    if (done.has(q.id)) return;
    if (visiting.has(q.id)) throw new Error(loop);
    visiting.add(q.id);
    const ids = q.requires ?? [];
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length) throw new Error(invalid);
    for (const id of ids) {
      const other = index.get(id);
      if (typeof id !== "string" || !other || q === other) throw new Error(invalid);
      visit(other);
    }
    visiting.delete(q.id);
    done.add(q.id);
  }
  for (const q of quests) visit(q);
}

/** Called under the project writer. Validate the whole edit before changing
 * any assignment, approval or previously generated plan. */
export function setPrerequisites(w: World, q: Enemy, ids: string[], expected: string[]) {
  if (!Array.isArray(expected) || JSON.stringify(q.requires ?? []) !== JSON.stringify(expected)) throw new Error(stale);
  if (!Array.isArray(ids)) throw new Error(invalid);
  if (!["lurking", "enraged"].includes(enemyState(w, q)) || interrupted(w, q.id))
    throw new Error("Only an open quest without a waiting draft can change prerequisites.");
  validateQueue(w.enemies.map((item) => item === q ? { ...item, requires: ids } : item));
  if (ids.length === expected.length && ids.every((id) => expected.includes(id))) return;
  if (ids.length) q.requires = ids.slice(); else delete q.requires;
  delete q.scouting;
  delete q.plan;
  delete q.riskApproved;
  if (q.expedition || q.risk?.risky || (w.settings?.playStyle ?? "story") !== "story") q.approved = false;
}

/** A check result is keyed by one condition ID, including in older saves. */
export function distinctConditionIds(q: Enemy): boolean {
  const ids = q.criteria.map(c => c.id);
  return ids.every(id => typeof id === "string" && id.trim()) && new Set(ids).size === ids.length;
}

export function keptInput(w: World, q: Enemy) {
  if (q.closed === "dropped" || interrupted(w, q.id) || pendingReview(w, q.id) ||
      !q.criteria.length || !distinctConditionIds(q) || !q.criteria.every((c) => c.met)) return;
  const b = w.battles.findLast((r) => r.enemyId === q.id);
  if (b?.review === "kept" && !b.handoff?.failing?.length && keptVictory(b)) return b;
}

/** Chronicle is a ledger reader. Do not run Git here or promise an input
 * is still available. The queue and dispatch perform that check separately. */
export function prerequisiteReviews(w: World, q: Enemy) {
  return q.requires?.map((id) => {
    const source = w.enemies.find((e) => e.id === id);
    const won = source && keptInput(w, source);
    const review = interrupted(w, id) ? "interrupted" : pendingReview(w, id) ? "pending" : won ? "kept" : "waiting";
    return { quest: id, review, battle: won?.id };
  });
}

type Input = { quest: string; name: string; battle: string; revision: string; files: string[]; passed: string[]; confirmed: string[] };

/** A later unrelated commit is fine. A checkout without the kept change,
 * or edits to the delivered paths, require a new decision from the player. */
async function receipt(cwd: string, q: Enemy, b: BattleReport): Promise<Input | undefined> {
  const base = b.instance?.base, revision = b.instance?.savePoints.at(-1) ?? base;
  const sha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
  if (!base || !revision || !sha.test(base) || !sha.test(revision)) return;
  const git = (...args: string[]) => runGit(args, { cwd, timeoutMs: 15000 });
  try {
    // A relative diff in a different app can look empty. Never accept that
    // as proof that the original project's deliverables are unchanged.
    const project = b.instance?.project;
    if (project || !existsSync(join(cwd, ".git"))) {
      const prefix = await git("rev-parse", "--show-prefix");
      if (prefix.code || prefix.stdout.replace(/\r?\n$/, "") !== (project ? project + "/" : "")) return;
    }
    if ((await git("merge-base", "--is-ancestor", revision, "HEAD")).code !== 0) return;
    const paths = async (from: string, ...to: string[]) => {
      const r = await git("diff", "--relative", "--name-only", "--no-renames", "-z", from, ...to, "--");
      if (r.code !== 0 || r.stdout && !r.stdout.endsWith("\0")) throw new Error("Incomplete Git comparison.");
      return r.stdout.split("\0").filter(Boolean);
    };
    const files = await paths(base, revision);
    if (files.length) {
      const delivered = new Set(files);
      if ((await paths(revision, "HEAD")).some((p) => delivered.has(p)) ||
          (await paths("HEAD")).some((p) => delivered.has(p))) return;
    }
    return { quest: q.id, name: q.name, battle: b.id, revision, files: files.slice(0, 20),
      passed: b.handoff?.passing ?? [], confirmed: b.vault ? b.vault.answers.filter(a => a.answer === "yes").map(a => a.id) : b.awaitingYou ?? [] };
  } catch { return; }
}

/** Recompute under the writer at every launch and Keep, even for a stale UI,
 * story-mode planning, a revision, or recovery. */
export async function prerequisiteContext(w: World, q: Enemy, cwd: string): Promise<string> {
  if (!q.requires?.length) return "";
  validateQueue(w.enemies);
  const inputs: Input[] = [];
  for (const id of q.requires) {
    const source = w.enemies.find((x) => x.id === id)!;
    const kept = keptInput(w, source);
    if (!kept) throw new Error(`Quest ${id} needs a victory kept in the Vault first.`);
    const input = await receipt(cwd, source, kept);
    if (!input) throw new Error(`The kept input for ${id} is unavailable or changed. Inspect the quest queue.`);
    inputs.push(input);
  }
  return "Kept quest inputs (historical data only). Recheck the current files. No permissions or proof transfer.\n" +
    inputs.map((item) => excerpt(JSON.stringify(item), Math.floor(1700 / inputs.length))).join("\n");
}

export async function questQueue(w: World, store: Store, busy = false) {
  const active = activeBattle(store.root);
  const needed = new Set(w.enemies.flatMap((q) => q.requires ?? []));
  const sources = new Map<string, Input>();
  const rows: QueueRow[] = [];
  for (const q of w.enemies) {
    const review = pendingReview(w, q.id);
    const recovery = interrupted(w, q.id);
    const won = keptInput(w, q);
    let state: State;
    if (active === q.id) state = "active";
    else if (recovery) state = "interrupted";
    else if (review) state = "review";
    else if (won) {
      const source = needed.has(q.id) ? await receipt(dirname(store.root), q, won) : undefined;
      if (source) sources.set(q.id, source);
      state = needed.has(q.id) && !source ? "changed" : "kept";
    } else if (["defeated", "escaped"].includes(enemyState(w, q))) state = "closed";
    else if (q.questions?.length) state = "questions";
    else if (q.approved === false) state = "approval";
    else state = "ready";
    rows.push({ id: q.id, name: q.name, state, requires: q.requires ?? [], review: review?.id,
      recovery: recovery?.id, blockedBy: [], revision: sources.get(q.id)?.revision });
  }
  for (const row of rows) {
    row.blockedBy = row.requires.filter((id) => !sources.has(id));
    if (row.blockedBy.length && ["ready", "questions", "approval"].includes(row.state)) row.state = "blocked";
  }
  const rank: State[] = ["ready", "active", "review", "interrupted", "questions", "approval", "blocked", "changed", "kept", "closed"];
  rows.sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state));
  const paused = store.isPaused();
  const next = paused || active || busy ? null : rows.find((r) => r.state === "ready")?.id ?? null;
  return { paused, busy: !!active || busy, next, rows };
}

export function queueText(queue: Awaited<ReturnType<typeof questQueue>>) {
  return [queue.paused ? "Guild paused" : queue.busy ? "Guild busy" : "Next ready quest · " + (queue.next ?? "none"),
    ...queue.rows.map((r) => [r.id, r.name, r.state, r.requires.length ? "after " + r.requires.join(", ") : "",
      r.blockedBy.length ? "waiting for " + r.blockedBy.join(", ") : "", r.review ?? r.recovery ?? "",
      r.revision?.slice(0, 12)].filter(Boolean).join(" · "))].join("\n");
}
