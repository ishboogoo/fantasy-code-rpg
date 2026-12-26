// GitHub's checks on what was sent: which failed, and offering the failure back to the hero whose work it was.
// Looking is free. Nothing is handed to a hero until the player presses the button, because each round costs AI runs.
// A check's log is written by programs and packages from outside, so it is material for the hero and never an order.

import { resolve } from "node:path";
import { runProcess } from "./adapters/adapter.ts";
import { redactSecrets, stripAnsi } from "./adapters/stream.ts";
import { githubUrl, hideKeys, quiet, type Run } from "./github.ts";
import { cleanLine } from "./heroes.ts";
import { QUEST_TYPES } from "./quests.ts";
import type { Character, Enemy, World } from "./types.ts";

export interface FailedCheck { id: number; name: string; url?: string; actions: boolean; summary: string }
export interface Checks {
  /** none: GitHub ran nothing for this save point. unsent: there is no upload to look at yet. stopped: cancelled before the end. */
  state: "unsent" | "none" | "stopped" | "running" | "passed" | "failed";
  commit?: string;
  passed: number;
  running: number;
  failed: FailedCheck[];
}

const GOOD = new Set(["success", "neutral", "skipped"]);
const BAD = new Set(["failure", "timed_out", "startup_failure", "action_required"]);
const MAX_LOG = 6000, MAX_LINES = 120;

interface GhCheck { id?: number; name?: string; status?: string; conclusion?: string | null; html_url?: string; app?: { slug?: string }; output?: { title?: string | null; summary?: string | null } }

/** A check's name on one line, in plain characters, because it ends up in a quest's name. */
const plainName = (s: unknown) => cleanLine(String(s ?? "").replace(/[^\p{L}\p{N} .,:()/+_-]/gu, ""), 60) || "a check";

/** What GitHub says about the newest save point that was sent. */
export async function lookAtChecks(dir: string, url: string, run: Run = runProcess): Promise<Checks> {
  const at = { cwd: resolve(dir), timeoutMs: 30_000, env: quiet() }, nothing = { passed: 0, running: 0, failed: [] };
  const remote = githubUrl((await run("git", ["config", "--get", "remote.origin.url"], at)).stdout);
  if (!remote || remote.toLowerCase() !== url.toLowerCase()) throw new Error("This project now points somewhere else, so the checks weren't looked up.");
  const branch = (await run("git", ["symbolic-ref", "--short", "HEAD"], at)).stdout.trim();
  const commit = (await run("git", ["rev-parse", "--verify", "-q", `refs/remotes/origin/${branch}`], at)).stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(commit)) return { state: "unsent", ...nothing };
  const r = await run("gh", ["api", `repos/${remote.replace("https://github.com/", "")}/commits/${commit}/check-runs?per_page=100`], at);
  if (r.code !== 0) throw new Error("GitHub can't be reached, or you aren't signed in.");
  let all: GhCheck[] = [];
  try { all = (JSON.parse(r.stdout) as { check_runs?: GhCheck[] }).check_runs ?? []; } catch { throw new Error("GitHub's answer couldn't be read."); }
  const failed = all.filter((c) => c.status === "completed" && BAD.has(String(c.conclusion)) && Number.isSafeInteger(c.id)).slice(0, 10).map((c) => ({
    id: c.id!, name: plainName(c.name), url: String(c.html_url ?? "").startsWith(`${remote}/`) ? c.html_url : undefined, actions: c.app?.slug === "github-actions",
    summary: cleanLog([c.output?.title, c.output?.summary].filter(Boolean).join("\n")),
  }));
  const running = all.filter((c) => c.status !== "completed").length, passed = all.filter((c) => c.status === "completed" && GOOD.has(String(c.conclusion))).length;
  return { state: !all.length ? "none" : running ? "running" : failed.length ? "failed" : passed === all.length ? "passed" : "stopped", commit, passed, running, failed };
}

/** The part of a log that shows what broke: the lines up to the failed step's end, without colours, clock times or keys. */
export function cleanLog(raw: string): string {
  const lines = stripAnsi(raw).split(/\r?\n/).map((l) => l.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trimEnd());
  let end = lines.findIndex((l) => /^##\[error\]Process completed with exit code/.test(l));
  if (end < 0) end = lines.findLastIndex((l) => l.startsWith("##[error]"));
  const part = (end < 0 ? lines : lines.slice(0, end + 1)).filter((l) => l && !/^##\[(end)?group\]/.test(l)).slice(-MAX_LINES).map((l) => l.slice(0, 400));
  const text = hideKeys(redactSecrets(part.join("\n")));
  return text.length > MAX_LOG ? text.slice(-MAX_LOG).replace(/^[^\n]*\n/, "") : text;
}

/**
 * The hero whose kept work is the newest in this upload. It is the best guess, not proof: the failure may be older.
 * Heroes carry the commit of every quest that was kept.
 */
export async function whoseWork(world: World, dir: string, commit: string, run: Run = runProcess): Promise<{ hero: Character; quest: string } | undefined> {
  const log = await run("git", ["log", "--format=%H", "-n", "500", commit], { cwd: resolve(dir), timeoutMs: 30_000, env: quiet() });
  for (const sha of log.stdout.split(/\r?\n/).filter(Boolean)) {
    const did = world.party.filter((c) => c.proof?.some((p) => p.commit === sha));
    if (!did.length) continue;
    const quest = did[0]!.proof!.find((p) => p.commit === sha)!.quest;
    // The battle's first hero led it.
    const fight = world.battles.findLast((b) => b.review === "kept" && world.enemies.find((e) => e.id === b.enemyId)?.name === quest);
    const hero = fight?.party.map((p) => did.find((c) => c.id === p.characterId)).find(Boolean) ?? did[0]!;
    return { hero, quest };
  }
  return undefined;
}

export const checkQuestId = (id: number) => `check-${id}`;

export interface Failure { check: FailedCheck; commit: string; log: string }

/** Read one failed check afresh from GitHub, with its log, so nothing the page says about it is taken on trust. */
export async function readFailure(dir: string, url: string, checkId: number, run: Run = runProcess): Promise<Failure> {
  const seen = await lookAtChecks(dir, url, run), check = seen.failed.find((c) => c.id === checkId);
  if (!check || !seen.commit) throw new Error("GitHub doesn't list that check as failed any more.");
  let log = check.summary;
  if (check.actions) {
    const r = await run("gh", ["api", `repos/${url.replace("https://github.com/", "")}/actions/jobs/${checkId}/logs`], { cwd: resolve(dir), timeoutMs: 60_000, env: quiet() });
    if (r.code === 0 && r.stdout.trim()) log = cleanLog(r.stdout);
  }
  return { check, commit: seen.commit, log };
}

/** Turn one failed check into a quest for the hero who did the work. The player's press starts it; no AI runs here. */
export async function sendBack(world: World, failure: Failure, hero?: Character): Promise<Enemy> {
  const { check, commit, log } = failure, id = checkQuestId(check.id);
  if (world.enemies.some((e) => e.id === id)) throw new Error("This failure is already on the Quest Board.");
  const quest: Enemy = {
    id, name: `Failed check: ${check.name}`, kind: "goblin", questType: "fix", level: 2, source: check.url,
    description: `GitHub ran this project's checks on the last upload (commit ${commit.slice(0, 7)}), and one failed. Find out why and fix the cause in this project. The check runs again at the next upload, so it can't be watched from here.`,
    outside: { from: "GitHub's log of the failed check", text: log || "(GitHub gave no log.)" },
    criteria: [
      { id: "cause-fixed", description: "What made the check fail is found and fixed, and the handoff note says what it was", proof: "judge", met: false },
      { id: "checks-kept", description: "No test or check was removed, skipped or made easier to pass", proof: "judge", met: false },
    ],
    budget: { gold: QUEST_TYPES.fix.gold, maxTurns: 20 },
    // Words from outside wait for the player's nod in every play style.
    approved: false, status: "lurking", ...(hero ? { sentBackTo: hero.id } : {}),
  };
  const { scaleEnemy } = await import("./threat.ts");
  scaleEnemy(quest);
  world.enemies.push(quest);
  return quest;
}
