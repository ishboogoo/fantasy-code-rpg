// Can a hero's new test fail at all? The game puts the new tests next to the code from before the battle
// and runs the quest's own check there. If it still passes, those tests say nothing about this change.
//
// It's a remark for the judges and for you, never a fail: tests that guard behaviour while code is being
// rebuilt pass on the old code by design. It happens in a copy of its own that is thrown away afterwards,
// so nothing it does can reach the battle's work. Whenever anything goes wrong, there is simply no remark.

import { constants, existsSync } from "node:fs";
import { cp, readFile, readlink, rm } from "node:fs/promises";
import { basename, isAbsolute, join, relative } from "node:path";
import { runShell } from "./adapters/adapter.ts";
import { isTestFile } from "./check-ground.ts";
import { runGit } from "./git.ts";
import { namesFrom, workFolder } from "./instance.ts";
import type { Enemy, InstanceInfo } from "./types.ts";

export interface OldCodeTry { check: string; tests: string[]; passesOnOldCode: boolean }

/** Work that no test would notice, so "passes on the old code" would be no news. */
const WORDS_ONLY = /\.(md|mdx|txt|rst|adoc)$|(^|\/)(LICENSE|CHANGELOG|\.gitignore)$/i;
const MAX_CHECKS = 3;
/** What git ignores but a check needs: installed packages and settings. Anything else there (dist/, say) was built from the new code. */
const NEEDED = /^(node_modules|\.venv|venv|vendor|\.yarn|\.pnp\..+|\.env.*)$/;
/** Where Python notes the folder a project was installed from. */
const PYTHON_LINK = /\.(pth|egg-link)$|^__editable__.*\.py$/;

/** The folder the old code is tried in: beside the battle's own copy. */
export const oldCodeFolder = (inst: InstanceInfo): string => `${inst.path}-old`;

export async function removeOldCode(inst: InstanceInfo): Promise<void> {
  const at = oldCodeFolder(inst);
  if (!existsSync(at)) return;
  try { await runGit(["worktree", "remove", "--force", "--force", at], { cwd: inst.path, timeoutMs: 60_000 }); } catch { /* the folder itself goes next */ }
  try { await rm(at, { recursive: true, force: true, maxRetries: 3 }); await runGit(["worktree", "prune"], { cwd: inst.path, timeoutMs: 60_000 }); } catch { /* tried again when the battle's copy goes */ }
}

/**
 * Try the battle's new or changed tests on the code from before it. Only checks that pass now are tried.
 * Returns nothing when there is nothing to learn (no test changed, nothing but tests changed, no private copy) or
 * when the answer couldn't be trusted: each check must first pass on the new code in the fresh copy, so one that
 * leans on something only the battle's copy has is never taken for a finding. `minutes` covers everything together.
 */
export async function tryOnOldCode(enemy: Enemy, inst: InstanceInfo | undefined, passing: Set<string>, onStart?: () => void, minutes = 3): Promise<OldCodeTry[]> {
  const checks = enemy.criteria.filter((k) => k.check && passing.has(k.id)).slice(0, MAX_CHECKS).map((k) => k.check!);
  if (!inst || !checks.length) return [];
  const until = Date.now() + minutes * 60_000, at = oldCodeFolder(inst);
  const left = () => { const ms = until - Date.now(); if (ms <= 0) throw new Error("out of time"); return ms; };
  const git = async (cwd: string, ...args: string[]) => {
    const r = await runGit(args, { cwd, timeoutMs: Math.min(left(), 60_000) });
    if (r.code !== 0) throw new Error(`git ${args[0]} failed`);
    return r.stdout;
  };
  let made = false;
  try {
    const parts = (await git(inst.path, "diff", "--no-renames", "--name-status", "-z", `${inst.base}..HEAD`)).split("\0").filter(Boolean);
    const changed = parts.filter((_, i) => i % 2).map((file, i) => ({ file, how: parts[i * 2]! }));
    const tests = changed.filter((c) => c.how !== "D" && isTestFile(c.file)).map((c) => c.file);
    if (!tests.length || tests.length > 200 || !changed.some((c) => !isTestFile(c.file) && !WORDS_ONLY.test(c.file))) return [];

    onStart?.();
    const head = (await git(inst.path, "rev-parse", "HEAD")).trim();
    await removeOldCode(inst); // left by a game that was closed in the middle of this
    made = true;
    await git(inst.path, "worktree", "add", "-q", "--detach", at, head);
    const ignored = (await git(inst.path, "ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory")).split("\0").filter(Boolean);
    const filter = async (from: string) => { left(); return !from.endsWith(".cache") && !(await leadsBack(from, inst.path)); };
    for (const f of ignored) if (NEEDED.test(basename(f))) await cp(join(inst.path, f), join(at, f), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE, filter });

    const run = async (check: string) => {
      const r = await runShell(check, { cwd: workFolder({ path: at, folder: inst.folder }), timeoutMs: left(), env: { ...process.env, FCRPG_BASE: inst.base } });
      if (r.timedOut) throw new Error("out of time");
      return r.code === 0;
    };
    for (const c of checks) if (!await run(c)) return [];
    // Back to the save point, so what those runs left lying about is gone; then the old code with the new tests.
    await git(at, "reset", "-q", "--hard", head);
    await git(at, "clean", "-qfd");
    await git(at, "restore", `--source=${inst.base}`, "--staged", "--worktree", "--", ".");
    await git(at, "--literal-pathspecs", "restore", `--source=${head}`, "--staged", "--worktree", "--", ...tests);
    const tries: OldCodeTry[] = [];
    for (const check of checks) tries.push({ check, tests: namesFrom(inst.folder, tests), passesOnOldCode: await run(check) });
    return tries;
  } catch {
    return [];
  } finally {
    if (made) await removeOldCode(inst);
  }
}

/** An installed package can point at the battle's own folder (a linked package, say). The try would then run the new code and call it old, so it stops. */
async function leadsBack(file: string, battle: string): Promise<boolean> {
  let to = "";
  try { to = await readlink(file); } catch { /* not a link */ }
  const inside = to ? isAbsolute(to) && !relative(battle, to).startsWith("..") && !isAbsolute(relative(battle, to)) : PYTHON_LINK.test(basename(file)) && (await readFile(file, "utf8")).includes(battle);
  if (inside) throw new Error("an installed package leads back to the battle's own code");
  return false;
}

const some = (files: string[]): string => files.slice(0, 3).join(", ") + (files.length > 3 ? ` and ${files.length - 3} more` : "");

/** For you, at the Treasure Vault. Only said when no check noticed the difference. */
export function oldCodeNote(tries: OldCodeTry[]): string {
  if (!tries.length || tries.some((t) => !t.passesOnOldCode)) return "";
  return ` The checks also pass on the old code with the new or changed tests (${some(tries[0]!.tests)}), so they don't show that this change works. That's normal when code is only being rebuilt.`;
}

/** For the judges: what was seen, either way, and what it's worth. */
export function oldCodeEvidence(tries: OldCodeTry[]): string {
  if (!tries.length) return "";
  return `\n\n## The new tests on the old code\n\nThe game put the new or changed tests (${some(tries[0]!.tests)}) next to the code from before this work and ran the checks again:\n${tries
    .map((t) => `- \`${t.check}\` ${t.passesOnOldCode ? "still PASSES there, so it doesn't notice this change." : "FAILS there and passes with the change, so it does notice it."}`).join("\n")}\nThis is a remark, not a verdict: tests that protect existing behaviour pass on both.`;
}
