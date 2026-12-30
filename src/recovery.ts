// A checkpoint survives a stopped writer. Only the final save replaces it
// with a report. Never execute commands, reissue a grant or grade a draft here.
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { gitNotYours, runGit } from "./git.ts";
import { instancesHome, projectFolder } from "./instance.ts";
import { activeBattle, ownsBattle } from "./project.ts";
import { refillMp, spend } from "./economy.ts";
import { AskBook } from "./asks.ts";
import { CheckpointBook } from "./commands.ts";
import { guildNotYours } from "./trust.ts";
import type { Store } from "./store.ts";
import type { Handoff } from "./memory.ts";
import type { Assignment } from "./delegation.ts";
import type { AdapterResult } from "./adapters/index.ts";
import type { Enemy, InstanceInfo, World } from "./types.ts";

export interface Interrupted {
  id: string;
  quest: string;
  guild: string;
  at: string;
  plan: string;
  kind: "relay" | "siege" | "split" | "revision" | "inPlace";
  siege?: {
    party: string[];
    jobs: Assignment[];
    costs: { gold: number; mp: number }[];
  };
  base?: string;
  /** Repository-relative folder selected at the start of the interrupted battle. */
  project?: string;
  revision?: string;
  participants: string[];
  completed: string[];
  pending: string[];
  files: string[];
  gold: number;
  mp: number;
  uncertain: boolean;
  unsafe?: boolean;
  requests: { from: string; to: string; condition: string; question?: string }[];
}

function planId(q: Enemy) {
  const plan = [q.id, q.name, q.description, q.plan, q.parts, q.criteria, q.budget, q.battlefield];
  if (q.guard) plan.push(q.guard);
  if (q.requires?.length) plan.push(q.requires);
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

export function interrupted(w: World, quest: string) {
  return w.recoveries?.find((r) => r.quest === quest && r.guild === w.id);
}

export function visibleRecoveries(store: Store, w: World): Interrupted[] {
  if (!w.recoveries?.length) return [];
  const live = activeBattle(store.root);
  return (w.recoveries ?? []).filter((r) => r.guild === w.id && r.quest !== live && !w.battles.some((b) => b.id === r.id));
}

/** Retire orphan prompts before another writer can take over the quest.
 * A permission timeout is a denial. No old decision is replayed. */
export async function retirePrompts(store: Store, r: Interrupted) {
  const questions = new AskBook(store.chronicleDir);
  const points = new CheckpointBook(store.chronicleDir);
  for (const a of questions.waiting()) if (a.quest === r.quest) await questions.wait(a.id, 0);
  for (const c of points.waiting()) if (c.battle === r.id) await points.wait(c.id, 0);
}

export function requireRecovery(w: World, quest: string, id?: string) {
  const r = interrupted(w, quest);
  if (!r && !id) return;
  if (!r || !id || r.id !== id || w.battles.some((b) => b.id === id))
    throw new Error(r && !id ? "An interrupted battle is waiting in the Vault. Inspect it before starting again." : "That interrupted battle is no longer current.");
  return r;
}

/** Only the original assignments may continue. Keep a previously blocked,
 * changed or conflicting part out of a new run, including its dependents. */
function resumableSiege(r: Interrupted) {
  const s = r.siege;
  return !!s && s.jobs.some((j) => j.state === "joined" && j.revision === r.revision) &&
    s.jobs.every((j) => j.state === "waiting" || j.state === "running" ||
      (j.state === "joined" && j.revision && j.input && r.participants.includes(j.hero)));
}

export function recoveryWorkers<T extends { id: string }>(r: Interrupted | undefined, party: T[]): T[] {
  const s = r?.siege;
  if (!s) return party;
  if (s.party.length !== party.length || party.some((h, i) => h.id !== s.party[i]))
    throw new Error("Resume with the original Siege party in the same order.");
  return party.filter((h) => s.jobs.some((j) => j.hero === h.id && j.state !== "joined"));
}

export function recoveryView(r: Interrupted) {
  const { id, quest, at, kind, revision, completed, pending, gold, mp, files, requests, siege } = r;
  return { id, quest, at, kind, revision, completed, pending, gold, mp, files,
    siege: siege && {
      party: siege.party,
      jobs: siege.jobs.map(({ part, hero, after, state, revision }, i) => ({
        part, hero, after, state, revision, ...siege.costs[i],
        branch: state === "running" ? "fcrpg/" + id + "-p" + (i + 1) : undefined,
      })),
    },
    uncertain: r.uncertain || pending.length > 0,
    requests: requests.map(({ from, to, condition }) => ({ from, to, condition })),
    resumable: !!revision && !r.unsafe && (kind === "relay" || kind === "siege" && resumableSiege(r)) };
}

export function recoveryText(r: Interrupted) {
  const v = recoveryView(r);
  return [
    "Interrupted battle " + r.id + " · " + r.quest + " · " + r.at,
    "Last confirmed save point " + (r.revision ?? "none") + " · " + r.kind,
    "Completed turns " + (r.completed.join(", ") || "none") + " · interrupted " + (r.pending.join(", ") || "between turns"),
    "Recorded " + r.gold + " Gold, " + r.mp + " MP." + (v.uncertain ? " The interrupted call may have been billed. Check usage before another call." : ""),
    ...v.requests.map((p) => p.from + " → " + p.to + " [" + p.condition + "] · unresolved"),
    ...(v.siege?.jobs ?? []).map((j) => [
      j.part, j.hero, j.state === "running" ? "unfinished" : j.state,
      j.after.length ? "after " + j.after.join(", ") : "", j.revision, j.branch,
      j.gold + " Gold, " + j.mp + " MP",
    ].filter(Boolean).join(" · ")),
    r.files.join(", "),
    "No result was approved. Inspect with fcrpg recover " + r.quest,
    ...(v.siege && v.resumable ? ["Only joined work carries over. Fresh checks precede any remaining parts. Review may cost extra."] : []),
    ...(v.resumable ? ["Start a new " + (v.siege ? "Siege" : "Relay") + " from this save point with fcrpg battle " + r.quest +
      " --recover " + r.id + " --party " + (v.siege?.party.join(",") ?? "<hero>") + " --yes"] : []),
  ].filter(Boolean).join("\n");
}

/** Save the known cost with the cursor, never the live mutable quest, trial
 * records or rewards. Other sessions can still change language or pause. */
export function journal(store: Store, world: World, q: Enemy, id: string, kind: Interrupted["kind"],
    instance: InstanceInfo | undefined, participants: Set<string>, prior?: Interrupted, siegeParty?: string[]) {
  if (!world.id || !ownsBattle(store.root, q.id)) return;
  const base = instance?.base;
  const rec: Interrupted = {
    id, quest: q.id, guild: world.id, plan: planId(q), kind, at: "", base, project: instance?.project,
    revision: prior?.revision, completed: prior?.completed.slice() ?? [], participants: [],
    pending: [], files: prior?.files.slice() ?? [], gold: prior?.gold ?? 0, mp: prior?.mp ?? 0,
    requests: prior?.requests.slice() ?? [], uncertain: !!prior && recoveryView(prior).uncertain,
    siege: kind === "siege" && siegeParty ? {
      party: siegeParty, jobs: [],
      costs: structuredClone(prior?.siege?.costs ?? q.parts!.map(() => ({ gold: 0, mp: 0 }))),
    } : undefined,
  };
  function write(cost?: { hero: string; result: AdapterResult }) {
    const w = store.load();
    if (w.id !== rec.guild || !ownsBattle(store.root, q.id)) throw new Error("The battle writer changed.");
    rec.at = new Date().toISOString();
    rec.participants = [...participants];
    if (cost) {
      const c = w.party.find((p) => p.id === cost.hero);
      if (c) {
        const refill = world.party.find((p) => p.id === c.id)?.mp?.lastRefill;
        if (refill && c.mp?.lastRefill !== refill) refillMp(c, new Date(refill));
        spend(w, c, cost.result.costGold, cost.result.costMp);
      }
    }
    w.recoveries = [...(w.recoveries ?? []).filter((r) => r.quest !== q.id), rec];
    store.save(w);
  }
  return {
    start(hero: string) { rec.pending.push(hero); write(); },
    finish(hero: string, result: AdapterResult) {
      rec.pending = rec.pending.filter((h) => h !== hero);
      rec.gold = +(rec.gold + result.costGold).toFixed(6);
      rec.mp += result.costMp;
      const siege = rec.siege;
      if (siege) {
        // A worker has at most one running assignment in a wave.
        const charge = siege.costs[siege.jobs.findIndex((j) => j.hero === hero && j.state === "running")];
        if (charge) {
          charge.gold = +(charge.gold + result.costGold).toFixed(6);
          charge.mp += result.costMp;
        }
      }
      if (result.violation) rec.unsafe = true;
      if (result.error) rec.uncertain = true;
      write({ hero, result });
    },
    checkpoint(memory: Handoff) {
      if (rec.unsafe) return;
      const current = memory.turns.filter((t) => t.state === "current");
      if (rec.siege && memory.team) rec.siege.jobs = structuredClone(memory.team.assignments);
      rec.revision = base && memory.revision !== base ? memory.revision : undefined;
      const previous = rec.siege ? undefined : prior;
      rec.completed = [...new Set([...(previous?.completed ?? []), ...current.map((t) => t.hero)])];
      rec.files = [...new Set([...(previous?.files ?? []), ...current.flatMap((t) => t.files)])];
      rec.requests = (memory.team?.requests ?? []).filter((r) => r.status === "open" && r.revision === memory.revision)
        .map(({ from, to, condition, question }) => ({ from, to, condition, question }));
      write();
    },
    uncertain() { rec.uncertain = true; write(); },
  };
}

async function git(cwd: string, ...args: string[]) {
  const result = await runGit(args, { cwd, timeoutMs: 30_000 });
  if (result.code !== 0) throw new Error("The private copy changed or is missing. Inspect the branch or set the draft aside.");
  return result.stdout.trim();
}

/** Derive the private path and ref from Git and the engine ID. Never use
 * a worktree path, shell command or branch name from the save file. */
async function locate(store: Store, r: Interrupted) {
  const cwd = dirname(store.root);
  const stop = guildNotYours(cwd) ?? await gitNotYours(cwd);
  if (stop) throw new Error(stop);
  const sha = /^(?:[\da-f]{40}|[\da-f]{64})$/;
  if (!/^[\da-f]{8}$/.test(r.id) || !r.base || !sha.test(r.base) || (r.revision && !sha.test(r.revision)))
    throw new Error("This draft has no usable private copy.");
  const root = await git(cwd, "rev-parse", "--show-toplevel");
  const path = join(instancesHome(root), r.id), branch = "fcrpg/" + r.id;
  const ref = "refs/heads/" + branch;
  const head = await git(root, "rev-parse", "--verify", ref);
  const list = await git(root, "worktree", "list", "--porcelain", "-z");
  const registered = list.split("\0\0").some((entry) => {
    const lines = entry.split("\0");
    return lines[0].startsWith("worktree ") && resolve(lines[0].slice(9)) === resolve(path) && lines.includes("branch " + ref);
  });
  if (!registered || head !== (r.revision ?? r.base))
    throw new Error("The private copy changed or is missing. Inspect the branch or set the draft aside.");
  await git(root, "merge-base", "--is-ancestor", r.base, head);
  return { root, path, head, branch, ref, base: r.base };
}

export async function inspectRecovery(store: Store, r: Interrupted) {
  const copy = await locate(store, r);
  const dirty = !!await git(copy.path, "status", "--porcelain", "--untracked-files=all", "--ignored");
  const summary = await git(copy.root, "diff", "--no-ext-diff", "--no-textconv", "--stat", copy.base, copy.head, "--");
  return { branch: copy.branch, dirty, summary: summary.slice(0, 4000) };
}

export async function resumeSource(store: Store, q: Enemy, r: Interrupted): Promise<InstanceInfo> {
  if (!recoveryView(r).resumable || planId(q) !== r.plan)
    throw new Error("The plan changed or this draft cannot resume. Inspect it in the Vault.");
  const copy = await locate(store, r);
  const project = projectFolder(copy.root, dirname(store.root), r);
  if (await git(copy.root, "rev-parse", "HEAD") !== copy.base)
    throw new Error("The project moved since the save point. Inspect the draft before starting over.");
  for (const job of r.siege?.jobs ?? []) {
    if (job.state !== "joined") continue;
    const sha = /^(?:[\da-f]{40}|[\da-f]{64})$/;
    if (!job.input || !job.revision || !sha.test(job.input) || !sha.test(job.revision))
      throw new Error("This draft has no usable private copy.");
    await git(copy.root, "merge-base", "--is-ancestor", copy.base, job.input);
    await git(copy.root, "merge-base", "--is-ancestor", job.input, job.revision);
    await git(copy.root, "merge-base", "--is-ancestor", job.revision, copy.head);
  }
  // Pin the actual commit. Any unfinished edits remain in the old worktree.
  return { path: copy.path, branch: copy.head, base: copy.base, project, savePoints: [copy.head] };
}

export async function dismissRecovery(store: Store, w: World, quest: string, id: string, discard: boolean) {
  const r = requireRecovery(w, quest, id);
  if (!r || activeBattle(store.root) === quest)
    throw new Error("That interrupted battle is no longer current.");
  if (discard) {
    if (r.kind !== "relay") throw new Error("This draft has no usable private copy.");
    const { root, ref, path, head } = await locate(store, r);
    projectFolder(root, dirname(store.root), r);
    if ((await inspectRecovery(store, r)).dirty) throw new Error("Unfinished edits remain in the private copy. Set it aside to preserve them.");
    await git(root, "worktree", "remove", path);
    await git(root, "update-ref", "-d", ref, head);
  }
  await retirePrompts(store, r);
  store.log({ type: "interrupted", battle: id, quest, decision: discard ? "discard" : "aside", gold: r.gold, mp: r.mp });
  w.recoveries = w.recoveries?.filter((x) => x.id !== id);
}
