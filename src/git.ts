// Every git call the game makes, and which of a project's own git settings count as setup it brings.
//
// Git lets a repository name programs of its own (filters, hooks, viewers and so on). They are used in a
// project the player trusts. Anywhere else the game's git calls leave them out, and when a setting can't be
// left out without changing what git does, the game stops and asks the player to look first.

import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { runProcess, type ProcOpts, type ProcResult } from "./adapters/adapter.ts";
import { isTrusted, trustedWithin } from "./trust.ts";

function real(p: string): string { try { return realpathSync.native(p); } catch { return resolve(p); } }

/** Where a folder's git project lives: its main folder, and the folder git keeps its records in. A battle's copy leads back to the project it was made from. */
function repoOf(cwd: string): { root: string; common: string } | null {
  for (let d = real(cwd); ; d = dirname(d)) {
    const at = join(d, ".git"), st = lstatSync(at, { throwIfNoEntry: false });
    if (st?.isFile()) {
      const link = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(at, "utf8"))?.[1];
      if (!link) return null;
      const own = real(resolve(d, link)), file = join(own, "commondir");
      const common = existsSync(file) ? real(resolve(own, readFileSync(file, "utf8").trim())) : own;
      // Only a copy that git itself lists under that project belongs to it.
      const linked = dirname(own) === join(common, "worktrees") && basename(common) === ".git";
      return { root: linked ? dirname(common) : d, common };
    }
    if (st) return { root: d, common: real(at) };
    if (dirname(d) === d) return null;
  }
}

/** Trusting a folder covers the git project it belongs to: its git settings are shared by the whole project. A linked worktree outside that project counts too, when the player trusted that folder. */
export function gitTrusted(cwd: string): boolean {
  return isTrusted(cwd) || trustedWithin(repoOf(cwd)?.root ?? cwd);
}

const PROGRAM_SETTINGS = new RegExp(`^(${[
  "core\\.(fsmonitor|sshcommand|gitproxy|askpass|editor|pager|alternaterefscommand)", "sequence\\.editor", "pager\\..+", "alias\\..+", "hook\\..+\\.command",
  "filter\\..+\\.(clean|smudge|process)", "diff\\.external", "diff\\..+\\.(command|textconv)", "merge\\..+\\.driver", "interactive\\.difffilter", "trailer\\..+\\.(command|cmd)",
  "gpg\\.(.+\\.)?program", "gpg\\.ssh\\.defaultkeycommand", "credential\\.(.+\\.)?helper", "submodule\\..+\\.update",
  "remote\\..+\\.(uploadpack|receivepack|vcs)", "uploadpack\\.packobjectshook", "protocol\\.(.+\\.)?allow", "include\\.path", "includeif\\..+\\.path",
].join("|")})$`, "s");

/** Common values that start nothing of the project's own: Git LFS, a second GitHub key, git's own password helpers. */
function harmless(key: string, value: string): boolean {
  if (!value || /^(true|false|yes|no|on|off|\d+)$/i.test(value)) return true;
  if (key.startsWith("filter.")) return /^git-lfs (clean|smudge|filter-process)( --skip)?( --)?( "?%f"?)?$/.test(value);
  if (key === "core.sshcommand") return /^ssh( -i ("[\w .:~\\/@+-]+"|[\w.:~\\/@+-]+)| -o "?IdentitiesOnly[= ]yes"?| -p \d+)*$/.test(value);
  if (key.startsWith("credential.")) return /^[\w-]+( [\w=.~:\\/-]+)*$/.test(value);
  if (key.startsWith("alias.") || key.startsWith("submodule.")) return !value.startsWith("!");
  if (key.startsWith("protocol.")) return /^(never|user)$/i.test(value) || /^protocol\.(https?|ssh|git|file)\.allow$/.test(key);
  return false;
}

/** True when this git setting can start a program the project chose. Git prints setting names in lower case. */
export function startsProgram(key: string, value: string): boolean {
  return PROGRAM_SETTINGS.test(key) && !harmless(key, value);
}

const config = (cwd: string, ...args: string[]): Promise<ProcResult> => runProcess("git", ["config", "--includes", ...args], { cwd, timeoutMs: 15_000 });

/** `key\nvalue` pairs from `git config -z`. A setting without a value counts as "true". */
function pairs(entries: string[]): Array<[string, string]> {
  return entries.filter(Boolean).map((e) => { const at = e.indexOf("\n"); return at < 0 ? [e, "true"] : [e.slice(0, at), e.slice(at + 1)]; });
}

/** Settings of the projects inside this one (submodules): git reads them when it looks at the outer project. */
async function innerConfigs(cwd: string, common: string): Promise<string[]> {
  const files: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > 12 || files.length > 500) return;
    let names: string[] = [];
    try { names = readdirSync(dir); } catch { return; }
    if (names.includes("HEAD") && names.includes("config")) files.push(join(dir, "config"));
    for (const n of names) if (!/^(objects|refs|logs|hooks|info)$/.test(n) && lstatSync(join(dir, n), { throwIfNoEntry: false })?.isDirectory()) walk(join(dir, n), depth + 1);
  };
  walk(join(common, "modules"), 0);
  const listed = await runProcess("git", [...QUIET, "ls-files", "-s", "-z", ":/"], { cwd, timeoutMs: 60_000 });
  for (const line of listed.stdout.split("\0")) {
    if (!line.startsWith("160000 ")) continue;
    const inner = repoOf(resolve(cwd, line.slice(line.indexOf("\t") + 1)));
    if (inner && inner.common !== common && existsSync(join(inner.common, "config"))) files.push(join(inner.common, "config"));
  }
  return [...new Set(files)];
}

/** Settings that keep git from starting a project's own programs where that changes nothing else. */
const QUIET = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"];

const seen = new Map<string, { at: number; found: string[] }>();

/** The project's own git settings that can start a program, by name. Empty for nearly every project. */
export async function gitSetup(cwd: string): Promise<string[]> {
  const repo = repoOf(cwd);
  if (!repo) return [];
  const cached = seen.get(repo.common);
  if (cached && Date.now() - cached.at < 5000) return cached.found;
  const found = new Set<string>();
  const note = (list: Array<[string, string]>) => { for (const [k, v] of list) if (startsProgram(k, v)) found.add(k); };
  // Both reads are required on a cache miss and neither depends on the other.
  const [all, inner] = await Promise.all([
    config(cwd, "--list", "--show-scope", "-z"),
    innerConfigs(cwd, repo.common),
  ]);
  if (all.code === 0) {
    const parts = all.stdout.split("\0"), own: string[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) if (parts[i] === "local" || parts[i] === "worktree") own.push(parts[i + 1]);
    const list = pairs(own);
    note(list);
    // A project may only point git at its own folder.
    for (const [k, v] of list) if (k === "core.worktree" && real(resolve(repo.common, v)) !== repo.root) found.add(k);
  } else note(pairs((await config(cwd, "--local", "--list", "-z")).stdout.split("\0"))); // git older than 2.26
  for (const file of inner) note(pairs((await config(cwd, "-f", file, "--list", "-z")).stdout.split("\0")));
  const out = [...found].sort();
  seen.set(repo.common, { at: Date.now(), found: out });
  return out;
}

/** What to tell the player when this project's git settings need a look before anything uses them, or null. */
export async function gitNotYours(cwd: string): Promise<string | null> {
  if (gitTrusted(cwd)) return null;
  const found = await gitSetup(cwd);
  if (!found.length) return null;
  return `This project brings git settings that can start programs on your computer (${found.slice(0, 4).join(", ")}${found.length > 4 ? ` and ${found.length - 4} more` : ""}). Look them over in its .git/config, then trust the project: fcrpg trust (or Settings, Trust this project).`;
}

/** Run git for the game. Differences are always git's own plain text, whatever viewer is set up. */
export async function runGit(args: string[], opts: ProcOpts): Promise<ProcResult> {
  let at = 0;
  while (args[at] === "-c") at += 2;
  const plain = args[at] === "diff" ? [...args.slice(0, at + 1), "--no-ext-diff", "--no-textconv", ...args.slice(at + 1)] : args;
  if (gitTrusted(opts.cwd)) return runProcess("git", plain, opts);
  const stop = await gitNotYours(opts.cwd);
  if (stop) throw new Error(stop);
  return runProcess("git", [...QUIET, ...plain], opts);
}

/** The same for the git that another program runs, such as a hero's app, passed through the environment. In a project you trust nothing changes. */
export function heroGitEnv(cwd: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (gitTrusted(cwd)) return env;
  const n = Number(env.GIT_CONFIG_COUNT) || 0;
  return { ...env, GIT_CONFIG_COUNT: String(n + 2),
    [`GIT_CONFIG_KEY_${n}`]: "core.fsmonitor", [`GIT_CONFIG_VALUE_${n}`]: "false",
    [`GIT_CONFIG_KEY_${n + 1}`]: "core.hooksPath", [`GIT_CONFIG_VALUE_${n + 1}`]: "/dev/null" };
}

/** Run a program in the player's project under the same rule: git itself, or one that starts git, such as GitHub's `gh`. */
export async function runInProject(cmd: string, args: string[], opts: ProcOpts): Promise<ProcResult> {
  if (cmd === "git") return runGit(args, opts);
  const stop = await gitNotYours(opts.cwd);
  if (stop) throw new Error(stop);
  return runProcess(cmd, args, { ...opts, env: heroGitEnv(opts.cwd, opts.env ?? process.env) });
}
