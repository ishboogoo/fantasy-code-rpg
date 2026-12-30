// Instances: every battle runs in a private copy of the project (a git worktree on
// its own branch), so heroes never touch your working folder and parallel battles
// never collide. A save point (commit) is made after each hero's turn, so any step
// can be undone. At the Treasure Vault you keep the result (merge) or undo it (discard).

import { existsSync, mkdirSync, readFileSync, appendFileSync } from "node:fs";
import { runGit } from "./git.ts";
import { removeOldCode } from "./old-code.ts";
import { rm } from "node:fs/promises";
import { basename, dirname, join, posix, resolve } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import type { InstanceInfo } from "./types.ts";

const GIT_ID = ["-c", "user.name=Fantasy Code RPG", "-c", "user.email=fcrpg@localhost", "-c", "commit.gpgsign=false"];

async function git(cwd: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const r = await runGit(args, { cwd, timeoutMs: 120_000 });
  return { code: r.code ?? 1, out: r.stdout.trim(), err: r.stderr.trim() };
}

async function must(cwd: string, ...args: string[]): Promise<string> {
  const r = await git(cwd, ...args);
  if (r.code !== 0) throw new Error(`git ${args.filter((a) => !a.startsWith("user.") && a !== "-c").join(" ")} failed: ${r.err || r.out}`);
  return r.out;
}

/** True when `dir` is inside a git repository that has at least one commit. */
export async function canIsolate(dir: string): Promise<boolean> {
  const r = await git(dir, "rev-parse", "--verify", "HEAD");
  return r.code === 0;
}

/** Keep the harness folder out of git without touching the player's .gitignore. */
function excludeHarness(repoRoot: string, gitDir: string): void {
  const p = join(gitDir, "info", "exclude");
  mkdirSync(join(gitDir, "info"), { recursive: true });
  const cur = existsSync(p) ? readFileSync(p, "utf8") : "";
  if (!/^\/?\.fcrpg\/?$/m.test(cur)) appendFileSync(p, `${cur.endsWith("\n") || !cur ? "" : "\n"}.fcrpg/\n`);
  void repoRoot;
}

/**
 * Where instances live: outside your project folder (so your editor and tests never see them)
 * and outside any `.fcrpg/` folder (which the Gatekeeper forbids agents to touch).
 * Override with FCRPG_INSTANCES.
 */
export function instancesHome(repoRoot: string): string {
  const base = process.env.FCRPG_INSTANCES
    ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "fcrpg", "instances");
  const tag = createHash("sha256").update(repoRoot).digest("hex").slice(0, 8);
  return join(base, `${basename(repoRoot)}-${tag}`);
}

/** Where heroes and checks work: the project's own folder in the battle's copy. */
export const workFolder = (inst: Pick<InstanceInfo, "path" | "folder">): string => (inst.folder ? join(inst.path, inst.folder) : inst.path);

/** Git names files from the top of the git project. The same files as seen from a project folder inside it; anything beside that folder starts with "../". */
export const namesFrom = (folder: string | undefined, files: string[]): string[] => (folder ? files.map((f) => posix.relative(folder, f)) : files);

/** Which folder of its git project this is; "" at the top. */
export async function folderIn(cwd: string): Promise<string> {
  const r = await runGit(["rev-parse", "--show-prefix"], { cwd, timeoutMs: 30_000 });
  return r.code === 0 ? r.stdout.replace(/\r?\n$/, "").replace(/\/$/, "") : "";
}

/** With `from`, the copy carries on from another battle's work and still counts its changes from where that one began. */
export async function createInstance(projectDir: string, battleId: string, from?: InstanceInfo): Promise<InstanceInfo> {
  const root = await must(projectDir, "rev-parse", "--show-toplevel");
  const gitDir = await must(root, "rev-parse", "--absolute-git-dir");
  excludeHarness(root, gitDir);
  const base = from?.base ?? await must(root, "rev-parse", "HEAD");
  const branch = `fcrpg/${battleId}`;
  const home = instancesHome(root);
  const path = join(home, battleId);
  mkdirSync(home, { recursive: true });
  await must(root, "worktree", "add", "-b", branch, path, from ? await must(root, "rev-parse", from.branch) : base);
  const folder = await folderIn(projectDir);
  if (folder) mkdirSync(join(path, folder), { recursive: true }); // nothing in it is committed yet
  return { branch, path, ...(folder ? { folder } : {}), base, savePoints: [...(from?.savePoints ?? [])] };
}

/** Commit whatever changed since the last save point. Returns the new commit, or null if nothing changed. */
export async function savePoint(inst: InstanceInfo, label: string): Promise<string | null> {
  // Packages the game brought along stay out, even when a hero's change makes git stop ignoring them.
  const work = ["."];
  for (const p of inst.packages ?? []) if ((await git(inst.path, "check-ignore", "-q", "--", p)).code !== 0) work.push(`:(exclude,top,literal)${p}`);
  const status = await must(inst.path, "status", "--porcelain", "--", ...work);
  if (!status) return null;
  await must(inst.path, "add", "-A", "--", ...work);
  await must(inst.path, ...GIT_ID, "commit", "-q", "-m", `fcrpg: ${label}`);
  const sha = await must(inst.path, "rev-parse", "HEAD");
  inst.savePoints.push(sha);
  return sha;
}

/**
 * Siege: bring a part's work into the main copy. Returns false (and leaves the main copy as it was)
 * when the part's changes clash with what is already there.
 */
export async function mergeInto(inst: InstanceInfo, part: InstanceInfo, label: string): Promise<boolean> {
  if (!part.savePoints.length) return true;
  const m = await git(inst.path, ...GIT_ID, "merge", "--no-ff", "-q", "-m", `fcrpg: ${label}`, part.branch);
  if (m.code !== 0) { await git(inst.path, "merge", "--abort"); return false; }
  inst.savePoints.push(await must(inst.path, "rev-parse", "HEAD"));
  return true;
}

/** Roll the instance back to an earlier save point (or the start). Later work is discarded. */
export async function rollback(inst: InstanceInfo, to: string = inst.base): Promise<void> {
  await must(inst.path, "reset", "-q", "--hard", to);
  await must(inst.path, "clean", "-qfd", ...(inst.packages ?? []).flatMap((p) => ["-e", `/${p}`]));
  mkdirSync(workFolder(inst), { recursive: true });
  const i = inst.savePoints.indexOf(to);
  inst.savePoints = i >= 0 ? inst.savePoints.slice(0, i + 1) : [];
}

/** Split Git `-z` output into real path names. `-z` also turns quoting off. */
export function splitGitZ(out: string): string[] {
  return out.split("\0").filter(Boolean);
}

/** Plain-language summary of what the battle changed, for the Treasure Vault. */
export async function changes(inst: InstanceInfo): Promise<{ files: string[]; stat: string }> {
  // `-z` keeps names such as src/日本語.ts intact. Default Git quoting would wrap them in octal escapes.
  const named = await runGit(["diff", "--name-only", "-z", `${inst.base}..HEAD`], { cwd: inst.path, timeoutMs: 120_000 });
  if (named.code !== 0) throw new Error(`git diff --name-only failed: ${named.stderr.trim() || named.stdout.trim()}`);
  const files = namesFrom(inst.folder, splitGitZ(named.stdout));
  const stat = await must(inst.path, "diff", "--shortstat", `${inst.base}..HEAD`);
  return { files, stat };
}

/** The battle's changes as text, for judges. Named from the project's folder, unless something beside that folder changed too. */
export async function changesText(inst: InstanceInfo): Promise<string> {
  const beside = inst.folder ? (await changes(inst)).files.some((f) => f.startsWith("../")) : true;
  return (await runGit(["diff", ...(beside ? [] : ["--relative"]), `${inst.base}..HEAD`], { cwd: workFolder(inst), timeoutMs: 60_000 })).stdout;
}

/**
 * Keep: bring the battle's changes into your project. Uses a fast-forward when your branch
 * hasn't moved, otherwise a merge commit. Refuses if your working folder has uncommitted
 * changes to the same files, so nothing of yours is ever overwritten.
 */
export async function keep(projectDir: string, inst: InstanceInfo): Promise<string> {
  const root = await must(projectDir, "rev-parse", "--show-toplevel");
  if (!inst.savePoints.length) { await discard(root, inst); return "Nothing to keep: the battle changed no files."; }
  const ff = await git(root, "merge", "--ff-only", "-q", inst.branch);
  if (ff.code !== 0) {
    const m = await git(root, ...GIT_ID, "merge", "--no-ff", "-q", "-m", `Keep ${inst.branch}`, inst.branch);
    if (m.code !== 0) {
      await git(root, "merge", "--abort");
      throw new Error(`Couldn't bring the changes in automatically: ${m.err || m.out}. Your project is unchanged; the battle's work is still on branch ${inst.branch}.`);
    }
  }
  await discard(root, inst, false);
  return `Kept: ${inst.savePoints.length} save point(s) merged from ${inst.branch}.`;
}

/** Undo: throw the battle's copy away. Your project never saw the changes. */
export async function discard(projectDir: string, inst: InstanceInfo, deleteBranch = true): Promise<void> {
  const root = await must(projectDir, "rev-parse", "--show-toplevel");
  const ours = resolve(dirname(inst.path)) === resolve(instancesHome(root)); // only a folder the game made itself is ever deleted by hand
  if (ours && existsSync(inst.path)) await removeOldCode(inst);
  await git(root, "worktree", "remove", "--force", inst.path);
  // On Windows git stops at the first linked package and leaves the folder. Links are removed here, never followed.
  if (ours) await rm(inst.path, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  await git(root, "worktree", "prune");
  await git(root, "branch", deleteBranch ? "-D" : "-d", inst.branch);
}
