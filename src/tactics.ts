// Battle-side tactics: Foresight scouting, Guard locks, diff stats, Clean Sweep helpers.
// Uses git and the filesystem; the pure rules live in the other tactic modules.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { runShell } from "./adapters/adapter.ts";
import { gitTrusted, runGit } from "./git.ts";
import type { Enemy, InstanceInfo } from "./types.ts";
import { changes } from "./instance.ts";

export interface DiffStats {
  files: string[];
  loc: number;
  stat: string;
}

/** Files changed since `from` (a commit or HEAD). Used to score one hero's turn, not the whole battle. */
export async function filesSince(cwd: string, from: string): Promise<string[]> {
  const named = await runGit(["diff", "--relative", "--name-only", "-z", `${from}..HEAD`], { cwd, timeoutMs: 60_000 });
  if (named.code !== 0) return [];
  return named.stdout.split("\0").filter(Boolean);
}

export async function diffStats(cwd: string, inst?: InstanceInfo): Promise<DiffStats> {
  if (inst) {
    const ch = await changes(inst);
    const num = await runGit(["diff", "--numstat", `${inst.base}..HEAD`], { cwd: inst.path, timeoutMs: 60_000 });
    let loc = 0;
    for (const line of num.stdout.split("\n")) {
      const [a, d] = line.split("\t");
      loc += (Number(a) || 0) + (Number(d) || 0);
    }
    return { files: ch.files, loc, stat: ch.stat };
  }
  const named = await runGit(["diff", "--relative", "--name-only", "HEAD"], { cwd, timeoutMs: 30_000 });
  const files = named.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
  return { files, loc: 0, stat: "" };
}

export interface LockState {
  files: Record<string, string>;
}

export function lockFiles(cwd: string, files: string[], prev: LockState = { files: {} }): LockState {
  const next: LockState = { files: { ...prev.files } };
  for (const f of files) {
    const p = join(cwd, f);
    next.files[f] = existsSync(p) ? readFileSync(p, "utf8") : "";
  }
  return next;
}

/** Restore locked files if a later turn changed them. Returns the files that were put back. */
export function enforceLocks(cwd: string, locks: LockState): string[] {
  const restored: string[] = [];
  for (const [f, body] of Object.entries(locks.files)) {
    const p = join(cwd, f);
    const now = existsSync(p) ? readFileSync(p, "utf8") : "";
    if (now === body) continue;
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
    restored.push(f);
  }
  return restored;
}

export interface LibraReport {
  predict: "pass" | "fail" | "unclear";
  checks: string;
  typecheck: string;
  loc: number;
  code: number;
  detail: string;
}

export async function libraScout(enemy: Enemy, cwd: string, inst?: InstanceInfo): Promise<LibraReport> {
  const stats = await diffStats(cwd, inst);
  const results: string[] = [];
  let failed = 0, ran = 0;
  const env = { ...process.env, FCRPG_BASE: inst?.base ?? "" };
  for (const k of enemy.criteria) {
    if (!k.check) continue;
    ran++;
    const r = await runShell(k.check, { cwd, timeoutMs: 60_000, env });
    results.push(`${k.id}:${r.code}`);
    if (r.code !== 0) failed++;
  }
  let typecheck = "skip";
  let tscCode = 0;
  // The type check is the project's own program and no quest asked for it, so it waits for a project you trust.
  const typed = existsSync(join(cwd, "tsconfig.json")), waits = typed && !gitTrusted(cwd);
  if (typed && !waits) {
    const tsc = await runShell("npx --no-install tsc --noEmit --pretty false", { cwd, timeoutMs: 60_000 });
    tscCode = tsc.code ?? 1;
    typecheck = tscCode === 0 ? "ok" : `fail:${tscCode}`;
    if (tscCode !== 0) failed++;
  }
  const predict: LibraReport["predict"] = ran === 0 && typecheck === "skip" ? "unclear" : failed ? "fail" : "pass";
  const detail = [
    stats.stat || `${stats.files.length} file(s)`,
    results.length ? `checks ${results.join(" ")}` : "no command checks",
    waits ? "typecheck skipped until you trust this project (Settings, Trust this project)" : `typecheck ${typecheck}`,
  ].join(" · ");
  return { predict, checks: results.join(",") || "none", typecheck, loc: stats.loc, code: failed ? 1 : tscCode, detail };
}

export function chronicleSummary(scroll: string, hero: string): string {
  const tail = scroll.trim().split("\n").slice(-24).join("\n");
  return `Tag-In summary for the next hero (what ${hero} tried):\n${tail || "(no notes yet)"}`;
}

export async function failingCheck(enemy: Enemy, cwd: string, base?: string): Promise<{ check: string; code: number } | null> {
  const env = { ...process.env, FCRPG_BASE: base ?? "" };
  for (const k of enemy.criteria) {
    if (!k.check) continue;
    const r = await runShell(k.check, { cwd, timeoutMs: 60_000, env });
    if (r.code !== 0) return { check: k.check, code: r.code ?? 1 };
  }
  return null;
}
