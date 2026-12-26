// Enemy affinities and pre-turn telegraphs, derived from real repository signals:
// tests, coupling, file size, type strictness, flaky-test hints.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { Enemy } from "./types.ts";

export interface RepoSignals {
  files: number;
  loc: number;
  tests: number;
  testPaths: string[];
  types: number;
  typescript: boolean;
  callers: number;
  hotPaths: string[];
  flaky: number;
  flakyPaths: string[];
}

export interface Affinity {
  id: string;
  label: string;
  vars: Record<string, string | number>;
}

export interface Telegraph {
  files: number;
  callers: number;
  tests: number;
  critical: string;
  loc: number;
  risk: string;
  paths: string[];
}

const SKIP = new Set([".git", ".fcrpg", "node_modules", "dist", "coverage"]);
const CODE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|rb)$/i;
const TEST = /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$/i;

function walk(root: string, dir: string, acc: string[], depth = 0): void {
  if (depth > 8 || acc.length > 4000) return;
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return; }
  for (const name of names) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(root, p, acc, depth + 1);
    else if (st.isFile() && CODE.test(name)) acc.push(relative(root, p).replace(/\\/g, "/"));
  }
}

function read(root: string, file: string): string {
  try { return readFileSync(join(root, file), "utf8"); } catch { return ""; }
}

/** Scan a project folder for the signals affinities are derived from. */
export function scanRepo(cwd: string): RepoSignals {
  const files: string[] = [];
  if (existsSync(cwd)) walk(cwd, cwd, files);
  let loc = 0, types = 0, flaky = 0;
  const testPaths: string[] = [];
  const flakyPaths: string[] = [];
  const importCount = new Map<string, number>();
  const typescript = existsSync(join(cwd, "tsconfig.json")) || files.some((f) => /\.tsx?$/.test(f));
  for (const f of files) {
    const text = read(cwd, f);
    loc += text.split("\n").length;
    if (TEST.test(f)) testPaths.push(f);
    types += (text.match(/\b(interface|type)\s+[A-Z]\w*/g) ?? []).length;
    if (TEST.test(f) && /\b(retry|flaky|setTimeout|sleep\(|Date\.now\(|Math\.random\()/.test(text)) {
      flaky++; flakyPaths.push(f);
    }
    for (const m of text.matchAll(/\b(?:from|import|require\()\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1].replace(/^\.\//, "");
      importCount.set(spec, (importCount.get(spec) ?? 0) + 1);
    }
  }
  const ranked = [...importCount.entries()].sort((a, b) => b[1] - a[1]);
  const callers = ranked[0]?.[1] ?? 0;
  const hotPaths = ranked.filter(([, n]) => n >= 2).slice(0, 5).map(([p]) => p);
  return {
    files: files.length, loc, tests: testPaths.length, testPaths: testPaths.slice(0, 8),
    types, typescript, callers, hotPaths, flaky, flakyPaths: flakyPaths.slice(0, 5),
  };
}

export function deriveAffinities(enemy: Enemy, sig: RepoSignals): Affinity[] {
  const out: Affinity[] = [];
  if (sig.tests > 0 || enemy.criteria.some((k) => k.check)) {
    out.push({ id: "weak-tests", label: "Weak: Tests", vars: { tests: sig.tests, checks: enemy.criteria.filter((k) => k.check).length, paths: sig.testPaths.join(",") } });
  }
  if (sig.callers >= 3 || sig.hotPaths.length) {
    out.push({ id: "armor-coupling", label: "Armor: High-Coupling", vars: { callers: Math.max(sig.callers, sig.hotPaths.length), paths: sig.hotPaths.join(",") } });
  }
  if (sig.flaky > 0 || enemy.kind === "lich") {
    out.push({ id: "status-flaky", label: "Trouble: Flaky", vars: { signals: Math.max(sig.flaky, enemy.kind === "lich" ? 1 : 0), paths: sig.flakyPaths.join(",") } });
  }
  if (sig.loc >= 400 || enemy.level >= 8 || sig.files >= 40) {
    out.push({ id: "immune-diff", label: "Immune: Big Diffs", vars: { loc: sig.loc, files: sig.files } });
  }
  if (sig.typescript && sig.types >= 2) {
    out.push({ id: "armor-types", label: "Armor: Type-Strict", vars: { types: sig.types, ts: sig.typescript ? 1 : 0 } });
  }
  return out;
}

export function telegraphFor(enemy: Enemy, sig: RepoSignals, touched: string[] = []): Telegraph {
  const paths = (touched.length ? touched : sig.hotPaths).slice(0, 8);
  const critical = paths.filter((p) => /auth|login|pay|secret|schema|migrat/i.test(p)).join(",") || (enemy.risk?.risky ? "risky-quest" : "none");
  const risk = sig.callers >= 5 ? "high fan-in" : sig.flaky ? "fragile tests" : sig.loc >= 400 ? "large surface" : "contained";
  return {
    files: Math.max(paths.length, enemy.battlefield?.length ?? 0, 1),
    callers: sig.callers,
    tests: sig.tests,
    critical,
    loc: sig.loc,
    risk,
    paths,
  };
}

// Screens ask for the state often, and reading a whole project takes a while, so one reading serves for half a minute.
const SCAN_MS = 30_000;
const scans = new Map<string, { at: number; sig: RepoSignals }>();

/** The project's signals as they were at most half a minute ago. For showing, not for a fight about to start. */
export function recentScan(cwd: string, now = Date.now()): RepoSignals {
  const kept = scans.get(cwd);
  if (kept && now - kept.at < SCAN_MS) return kept.sig;
  const sig = scanRepo(cwd);
  scans.set(cwd, { at: now, sig });
  return sig;
}

export function attachAffinities(enemy: Enemy, cwd: string, sig: RepoSignals = scanRepo(cwd)): Affinity[] {
  enemy.affinities = deriveAffinities(enemy, sig);
  return enemy.affinities;
}
