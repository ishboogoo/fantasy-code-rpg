// Can a hero's new test fail at all? The game puts the new tests next to the code from before the battle
// and runs the quest's own check there. If it still passes, those tests say nothing about this change.
//
// It's a remark for the judges and for you, never a fail: tests that guard behaviour while code is being
// rebuilt pass on the old code by design. It happens in the battle's own copy, which has everything
// installed that the check needs, and the copy is put back exactly as it was.

import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runShell } from "./adapters/adapter.ts";
import { isTestFile } from "./check-ground.ts";
import { runGit } from "./git.ts";
import { instanceDir, projectFiles } from "./instance.ts";
import type { Enemy, InstanceInfo } from "./types.ts";

export interface OldCodeTry { check: string; tests: string[]; passesOnOldCode: boolean }

/** Work that no test would notice, so "passes on the old code" would be no news. */
const WORDS_ONLY = /\.(md|mdx|txt|rst|adoc)$|(^|\/)(LICENSE|CHANGELOG|\.gitignore)$/i;
const MAX_CHECKS = 3;

/**
 * Try the battle's new or changed tests on the code from before it. Only checks that pass now are tried.
 * Returns nothing when there is nothing to learn: no test changed, nothing but tests changed, or no private copy.
 * The copy is put back to its last save point. Every turn ends in one, and only save points are ever kept, so all
 * that goes is what earlier check runs left lying about.
 */
export async function tryOnOldCode(enemy: Enemy, inst: InstanceInfo | undefined, passing: Set<string>, minutes = 3): Promise<OldCodeTry[]> {
  const checks = enemy.criteria.filter((k) => k.check && passing.has(k.id)).slice(0, MAX_CHECKS);
  if (!inst || !checks.length) return [];
  const git = (...args: string[]) => runGit(args, { cwd: inst.path, timeoutMs: 60_000 }).catch(() => ({ code: 1, stdout: "" }));
  const named = await git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-status", "-z", `${inst.base}..HEAD`);
  if (named.code !== 0) return [];
  const parts = named.stdout.split("\0").filter(Boolean);
  const changed = parts.filter((_, i) => i % 2).map((file, i) => ({ file, how: parts[i * 2]! }));
  if (inst.project && changed.some(c => !c.file.startsWith(inst.project + "/"))) return [];
  const names = projectFiles(changed.map(c => c.file), inst.project);
  const tests = changed.filter((c, i) => c.how !== "D" && isTestFile(names[i])).map((c) => c.file);
  if (!tests.length || tests.length > 200 || !names.some(name => !isTestFile(name) && !WORDS_ONLY.test(name))) return [];

  const tries: OldCodeTry[] = [];
  const tidy = async () => { await git("reset", "-q", "--hard", "HEAD"); await git("clean", "-qfd"); };
  const ignored = async () => {
    const listed = await git("ls-files", "-z", "--others", "--ignored", "--exclude-standard");
    return listed.code === 0 ? listed.stdout.split("\0").filter(Boolean) : [];
  };
  await tidy();
  // Checks write into ignored folders such as dist/. git clean leaves those, so keep a copy and put it back.
  const kept = new Set(await ignored());
  const snap = mkdtempSync(join(tmpdir(), "fcrpg-old-"));
  for (const file of kept) {
    const from = join(inst.path, file);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(snap, file)), { recursive: true });
    cpSync(from, join(snap, file));
  }
  try {
    const old = await git("restore", `--source=${inst.base}`, "--staged", "--worktree", "--", ".");
    const mixed = old.code === 0 ? await git("--literal-pathspecs", "restore", "--source=HEAD", "--staged", "--worktree", "--", ...tests) : old;
    if (mixed.code !== 0) return [];
    for (const k of checks) {
      const r = await runShell(k.check!, { cwd: instanceDir(inst), timeoutMs: minutes * 60_000, env: { ...process.env, FCRPG_BASE: inst.base } });
      if (!r.timedOut) tries.push({ check: k.check!, tests: projectFiles(tests, inst.project), passesOnOldCode: r.code === 0 });
    }
  } finally {
    // The branch never moved, so this brings back the battle's work and drops anything the check left behind.
    await tidy();
    for (const file of await ignored()) if (!kept.has(file)) rmSync(join(inst.path, file), { force: true });
    for (const file of kept) {
      const from = join(snap, file);
      if (!existsSync(from)) continue;
      mkdirSync(dirname(join(inst.path, file)), { recursive: true });
      cpSync(from, join(inst.path, file));
    }
    rmSync(snap, { recursive: true, force: true });
  }
  return tries;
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
