// Instances: every battle runs in a private copy of the project (a git worktree on
// its own branch), so heroes never touch your working folder and parallel battles
// never collide. A save point (commit) is made after each hero's turn, so any step
// can be undone. At the Treasure Vault you keep the result (merge) or undo it (discard).

import { existsSync, mkdirSync, readFileSync, appendFileSync, realpathSync, lstatSync } from "node:fs";
import { runGit } from "./git.ts";
import { basename, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { createHash, randomUUID } from "node:crypto";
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

/** Derive the project from the player's current folder, never from a saved path. */
export function projectFolder(root: string, dir: string, source?: Pick<InstanceInfo, "project">): string | undefined {
  const sub = resolve(root) === resolve(dir) ? "" : relative(realpathSync.native(root), realpathSync.native(dir));
  if (isAbsolute(sub) || sub === ".." || sub.startsWith(".." + sep)) throw new Error(changedDraft);
  const project = sub.split(sep).join("/") || undefined;
  // A legacy draft without a prefix can only establish scope at the root.
  if (source && source.project !== project) throw new Error(changedDraft);
  return project;
}

/** Only Git operates at the root. Never substitute it for a missing project
 * or follow a link in a different checkout of the selected folder. */
export function instanceDir(inst: InstanceInfo): string {
  if (inst.project === undefined) return inst.path;
  let dir = inst.path;
  for (const name of inst.project.split("/")) {
    if (!name || name === "." || name === ".." || name.includes(sep) || isAbsolute(name)) throw new Error(changedDraft);
    dir = join(dir, name);
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory())
      throw new Error("The selected folder is missing from the saved project. Commit a file there before starting a battle.");
  }
  return dir;
}

/** With `from`, the copy carries on from another battle's work and still counts its changes from where that one began. */
export async function createInstance(projectDir: string, battleId: string, from?: InstanceInfo): Promise<InstanceInfo> {
  const root = await must(projectDir, "rev-parse", "--show-toplevel");
  const project = projectFolder(root, projectDir, from);
  const gitDir = await must(root, "rev-parse", "--absolute-git-dir");
  excludeHarness(root, gitDir);
  const base = from?.base ?? await must(root, "rev-parse", "HEAD");
  const branch = `fcrpg/${battleId}`;
  const home = instancesHome(root);
  const path = join(home, battleId);
  mkdirSync(home, { recursive: true });
  await must(root, "worktree", "add", "-b", branch, path, from ? await must(root, "rev-parse", from.branch) : base);
  const inst = { branch, path, base, ...(project && { project }), savePoints: [...(from?.savePoints ?? [])] };
  try {
    instanceDir(inst);
    return inst;
  } catch (err) {
    await discard(root, inst);
    throw err;
  }
}

/** Commit whatever changed since the last save point. Returns the new commit, or null if nothing changed. */
export async function savePoint(inst: InstanceInfo, label: string): Promise<string | null> {
  const status = await must(inst.path, "status", "--porcelain");
  if (!status) return null;
  await must(inst.path, "add", "-A");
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
  await must(inst.path, "clean", "-qfd");
  const i = inst.savePoints.indexOf(to);
  inst.savePoints = i >= 0 ? inst.savePoints.slice(0, i + 1) : [];
}

/** Split Git `-z` output into real path names. `-z` also turns quoting off. */
export function splitGitZ(out: string): string[] {
  return out.split("\0").filter(Boolean);
}

/** Keep both sides of moves across the project boundary. A plain --relative
 * diff would hide sibling changes from the battlefield and Keep. */
async function changedFiles(inst: InstanceInfo, revision = "HEAD"): Promise<string[]> {
  const args = ["diff", "--no-relative", "--name-only", "-z"];
  if (inst.project) args.push("--no-renames");
  const named = await runGit([...args, `${inst.base}..${revision}`, "--"], { cwd: inst.path, timeoutMs: 120_000 });
  if (named.code !== 0 || named.stdout && !named.stdout.endsWith("\0"))
    throw new Error(`git diff --name-only failed: ${named.stderr.trim()}`);
  const files = splitGitZ(named.stdout);
  return projectFiles(files, inst.project);
}

export function projectFiles(files: string[], project?: string): string[] {
  if (!project) return files;
  const prefix = project + "/";
  return files.map(file => file.startsWith(prefix) ? file.slice(prefix.length) : posix.relative("/" + project, "/" + file));
}

/** Plain-language summary of what the battle changed, for the Treasure Vault. */
export async function changes(inst: InstanceInfo): Promise<{ files: string[]; stat: string }> {
  const files = await changedFiles(inst);
  const stat = await must(inst.path, "diff", "--shortstat", `${inst.base}..HEAD`);
  return { files, stat };
}

const changedDraft = "Couldn't check the original draft. It may have changed or gone missing.";
const changedProject = "The project changed again. Review the combined draft before keeping it.";
const dirtyProject = "Save or set aside your edits to the project before you continue.";
const sha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

async function requireClean(dir: string, message: string) {
  // Include staged edits. Untracked notes and the guild's own files can stay.
  const status = await git(dir, "status", "--porcelain", "--untracked-files=no", "--ignore-submodules=untracked");
  if (status.code || status.out) throw new Error(message);
}

function recordedTip(inst: InstanceInfo) {
  if (!Array.isArray(inst.savePoints) || !inst.savePoints.every(s => sha.test(s)) ||
      !sha.test(inst.base) || !/^fcrpg\/[a-zA-Z0-9_-]+$/.test(inst.branch)) throw new Error(changedDraft);
  return inst.savePoints.at(-1) ?? inst.base;
}

async function registered(root: string, inst: InstanceInfo, tip: string) {
  if (resolve(inst.path) === resolve(root) || !existsSync(join(inst.path, ".git"))) return false;
  const list = await git(root, "worktree", "list", "--porcelain", "-z");
  return !list.code && list.out.split("\0\0").some(entry => {
    const lines = entry.split("\0");
    return lines[0].startsWith("worktree ") && resolve(lines[0].slice(9)) === resolve(inst.path) &&
      lines.includes("branch refs/heads/" + inst.branch) && lines.includes("HEAD " + tip);
  });
}

async function verifiedDraft(projectDir: string, inst: InstanceInfo) {
  const root = await must(projectDir, "rev-parse", "--show-toplevel");
  projectFolder(root, projectDir, inst);
  const tip = recordedTip(inst);
  if ((await git(root, "merge-base", "--is-ancestor", inst.base, tip)).code) throw new Error(changedDraft);
  // A review with no save points can outlive its already discarded worktree.
  const present = existsSync(inst.path);
  if (inst.savePoints.length || present) {
    if (!present || !await registered(root, inst, tip)) throw new Error(changedDraft);
    instanceDir(inst);
    if (inst.project && (await changedFiles(inst, tip)).some(f => !f || f === ".." || f.startsWith("../")))
      throw new Error(changedDraft);
    await requireClean(inst.path, changedDraft);
  }
  await requireClean(root, dirtyProject);
  const head = await must(root, "rev-parse", "--verify", "HEAD");
  return { root, head, tip, present };
}

/** Inspect the exact version the player selected. A moving branch is never proof. */
export async function integrationState(projectDir: string, inst: InstanceInfo): Promise<"current" | "moved"> {
  return (await verifiedDraft(projectDir, inst)).head === inst.base ? "current" : "moved";
}

/** Prepare a separate candidate for review. Keep both histories and leave the
 * selected draft available, including when Git cannot put the changes together. */
export async function combineInstance(projectDir: string, inst: InstanceInfo): Promise<InstanceInfo> {
  const { root, head, tip } = await verifiedDraft(projectDir, inst);
  const id = "review-" + randomUUID();
  const copy = await createInstance(projectDir, id);
  try {
    if (head !== copy.base) throw new Error(changedProject);
    if (inst.savePoints.length) {
      const merged = await git(copy.path, ...GIT_ID, "merge", "--no-ff", "--no-autostash", "--no-squash",
        "-q", "-m", "fcrpg: combine the reviewed changes", tip);
      if (merged.code) {
        await git(copy.path, "merge", "--abort");
        throw new Error("These changes conflict with your project. Your original draft is still in the Vault.");
      }
      const revision = await must(copy.path, "rev-parse", "HEAD");
      if ((await git(root, "merge-base", "--is-ancestor", tip, revision)).code) throw new Error(changedDraft);
      if (revision !== copy.base) copy.savePoints.push(revision);
    }
    if (await integrationState(projectDir, copy) !== "current") throw new Error(changedProject);
    return copy;
  } catch (err) {
    await discard(root, copy);
    throw err;
  }
}

/** No automatic merging, stashing, or overwriting ignored files. A failed Keep
 * leaves the private draft available for the player's next decision. */
export async function keepVerified(projectDir: string, inst: InstanceInfo): Promise<string> {
  const { root, head, tip, present } = await verifiedDraft(projectDir, inst);
  if (head !== inst.base) throw new Error(changedProject);
  if (tip !== head) {
    const ff = await git(root, "merge", "--ff-only", "--no-autostash", "--no-squash", "--no-overwrite-ignore", "-q", tip);
    if (ff.code) throw new Error("Git could not keep this draft. Check for files in the way and try again.");
    if (await must(root, "rev-parse", "HEAD") !== tip) throw new Error(changedProject);
  }
  if (present) await discard(root, inst, false);
  return inst.savePoints.length ? `Kept: ${inst.savePoints.length} save point(s) merged from ${inst.branch}.` : "Confirmed.";
}

// Existing callers also need a verified fast-forward. Never merge a moving branch here.
export { keepVerified as keep };

/** Retire only the recorded, unchanged copy. The player may have continued
 * editing an earlier draft while reviewing its replacement. Even ignored
 * notes must survive: Git's ordinary worktree removal can delete them. */
export async function discard(projectDir: string, inst: InstanceInfo, deleteBranch = true): Promise<void> {
  try {
    const root = await must(projectDir, "rev-parse", "--show-toplevel");
    const tip = recordedTip(inst);
    if (!await registered(root, inst, tip)) return;
    const status = await git(inst.path, "status", "--porcelain", "--untracked-files=normal", "--ignored", "--ignore-submodules=none");
    if (status.code || status.out) return;
    if ((await git(root, "worktree", "remove", inst.path)).code) return;
    if (!deleteBranch && (await git(root, "merge-base", "--is-ancestor", tip, "HEAD")).code) return;
    // Compare-and-delete: a new commit since the check keeps its branch.
    await git(root, "update-ref", "--no-deref", "-d", "refs/heads/" + inst.branch, tip);
  } catch { /* Cleanup cannot invalidate a successful Keep. Leave uncertain copies alone. */ }
}
