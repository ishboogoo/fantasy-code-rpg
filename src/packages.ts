// Installed packages in a battle's copy. Git keeps no node_modules or .venv, so a fresh copy of a project has
// none, and a check that needs them fails however good the work is. The game copies them over itself: a link
// to your own folder would let a hero change the packages your project runs on.

import { constants, existsSync, readdirSync, realpathSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, readlink, rm, stat, symlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { runGit } from "./git.ts";

const PACKAGES = /^(node_modules|\.venv|venv|vendor|\.yarn|\.pnp\..+)$/;
/** Python writes a project's full path in these: where a package was installed from, and which Python starts a tool. */
const PATHS_INSIDE = /\.(pth|egg-link)$|^__editable__.*\.py$/, TOOLS = /^(bin|Scripts)$/;

function real(p: string): string { try { return realpathSync.native(p); } catch { return resolve(p); } }

/** Files and folders git ignores here, folders named once and not file by file. */
export async function ignoredIn(dir: string, wanted: RegExp): Promise<string[]> {
  const r = await runGit(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"], { cwd: dir, timeoutMs: 60_000 });
  if (r.code !== 0) throw new Error("git couldn't list the ignored files");
  return r.stdout.split("\0").map((f) => f.replace(/\/$/, "")).filter((f) => f && wanted.test(basename(f)));
}

/**
 * The same text with a project's folder, however it is spelled, replaced by its copy. Only whole names count: "/x/shop"
 * is not the beginning of "/x/shop-lib". Windows paths also come with "/" and with each backslash written twice.
 */
export function movePaths(text: string, spelled: string[], to: string, windows = process.platform === "win32"): string {
  const ways: ((p: string) => string)[] = windows ? [(p) => p.replaceAll("\\", "\\\\"), (p) => p, (p) => p.replaceAll("\\", "/")] : [(p) => p];
  for (const way of ways) {
    const paths = spelled.map((from) => way(from).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_.-])(?:${paths})(?=$|[/\\\\"'\`:;<>\\r\\n\\t])`, windows ? "giu" : "gu"), () => way(to));
  }
  return text;
}

/**
 * Copy one file or folder from one copy of a project to another, links as links. Whatever names the first copy by its
 * full path names the second one afterwards, so a linked package runs the code beside it. A link to something outside
 * the project still leads to the original. `check` may throw to stop.
 */
export async function copyTree(name: string, from: string, to: string, check: (files: number) => void = () => {}, alias = from): Promise<void> {
  // One folder can be spelled two ways (/var and /private/var on a Mac), and a link or a file may hold either.
  const spelled = [...new Set([from, alias, real(from)])].sort((a, b) => b.length - a.length);
  const under = (path: string, root: string): string | null => { const rel = relative(root, path); return /^\.\.([\\/]|$)/.test(rel) || isAbsolute(rel) ? null : rel; };
  const src = join(from, name), dest = join(to, name);
  let top = src; // where this folder really is: a whole folder of packages can be kept somewhere else
  /** Where a path leads in the copy, or null when it leads outside the project. */
  const moved = (path: string): string | null => {
    const kept = under(path, top);
    if (kept !== null) return join(dest, kept);
    for (const [root, p] of [...spelled.map((s) => [s, path]), [real(from), real(path)]]) { const rel = under(p!, root!); if (rel !== null) return join(to, rel); }
    return null;
  };
  const file = async (src: string, dest: string, folder: string): Promise<void> => {
    if (PATHS_INSIDE.test(basename(src)) || (TOOLS.test(folder) && (await stat(src)).size < 65_536)) {
      const text = await readFile(src);
      const now = text.includes(0) ? "" : movePaths(text.toString("utf8"), spelled, to);
      if (now && now !== text.toString("utf8")) { await writeFile(dest, now, { mode: (await stat(src)).mode }); return; }
    }
    await copyFile(src, dest, constants.COPYFILE_FICLONE);
  };
  const link = async (src: string, dest: string): Promise<void> => {
    const at = await readlink(src), lands = resolve(dirname(src), at), there = moved(lands) ?? lands;
    const folder = process.platform === "win32" && (await stat(src).catch(() => null))?.isDirectory();
    // A relative link stays as it is where that leads to the right place.
    await symlink(folder || isAbsolute(at) || resolve(dirname(dest), at) !== there ? there : at, dest, folder ? "junction" : undefined);
  };
  const tree = async (src: string, dest: string): Promise<void> => {
    await mkdir(dest, { recursive: true });
    const inside = await readdir(src, { withFileTypes: true });
    // A few at a time: installed packages can be tens of thousands of small files. Each batch ends before an error goes on.
    for (let i = 0; i < inside.length; i += 16) {
      check(Math.min(16, inside.length - i));
      const done = await Promise.allSettled(inside.slice(i, i + 16).map(async (e) => {
        const a = join(src, e.name), b = join(dest, e.name);
        if (e.isSymbolicLink()) await link(a, b);
        else if (e.isDirectory()) { if (e.name !== ".cache") await tree(a, b); }
        else if (e.isFile()) await file(a, b, basename(src));
      }));
      const bad = done.find((d) => d.status === "rejected");
      if (bad) throw bad.reason;
    }
  };
  const only = (await readdir(dirname(src), { withFileTypes: true })).find((e) => e.name === basename(name));
  if (!only) return;
  await mkdir(dirname(dest), { recursive: true });
  // A whole folder of packages kept outside the project is copied too: through a link, a hero could change the original.
  const kept = only.isSymbolicLink() ? resolve(dirname(src), await readlink(src)) : src;
  if (kept !== src && moved(kept) === null && (await stat(src).catch(() => null))?.isDirectory()) top = kept;
  if (only.isDirectory() || top !== src) await tree(top, dest);
  else if (only.isSymbolicLink()) await link(src, dest);
  else if (only.isFile()) await file(src, dest, "");
}

export interface Packages { brought: string[]; left: string[] }

/**
 * Bring a project's installed packages into a battle's copy: only folders git ignores, so none of it is ever part of
 * the work you keep. `tick` hears how many files have come so far, and may throw to go on without the rest.
 */
export async function bringPackages(projectDir: string, copy: string, onStart: () => void = () => {}, tick: (files: number) => void = () => {}, minutes = 3): Promise<Packages> {
  const brought: string[] = [], left: string[] = [];
  const until = Date.now() + minutes * 60_000;
  let names: string[] = [], root = "", alias = "", files = 0;
  try {
    root = resolve((await runGit(["rev-parse", "--show-toplevel"], { cwd: projectDir, timeoutMs: 30_000 })).stdout.trim());
    // The project's folder the way the player spells it; git answers with the real one.
    const here = resolve(projectDir), down = relative(real(root), real(here));
    alias = !down ? here : here.endsWith(down) ? resolve(here.slice(0, -down.length)) : root;
    names = await ignoredIn(root, PACKAGES);
  } catch { return { brought, left }; }
  if (names.length) onStart();
  for (const name of names) try {
    await copyTree(name, root, copy, (n) => { tick(files += n); if (Date.now() > until) throw new Error("out of time"); }, alias);
    brought.push(name);
  } catch {
    // Half a folder of packages fails in stranger ways than none.
    left.push(name);
    await rm(join(copy, name), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
  return { brought, left };
}

/** What a project has that a battle's copy doesn't, in words for the player when a check fails. "" when nothing is missing. `top` is the copy's own top folder, when the project is a folder inside it. */
export function missingNote(projectDir: string, copy: string, left: string[] = [], top = copy): string {
  const env = existsSync(projectDir) ? readdirSync(projectDir).filter((f) => /^\.env(\.|$)/.test(f) && !existsSync(join(copy, f))) : [];
  return (left.length ? ` These installed packages didn't come along: ${left.join(", ")}. A check that needs them fails.` : "")
    + (env.length ? ` Heroes never get your ${env.join(", ")}, because it can hold passwords. A check that needs it fails.` : "")
    + (existsSync(join(top, ".gitmodules")) ? " This project uses git submodules, and a battle's copy has none of their files. A check that needs them fails." : "");
}
