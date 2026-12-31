// The mass-deletion alarm. Work that deletes, empties or moves a lot of files can be exactly what the player
// asked for, or the worst thing a hero can do while every check still passes. So before such work is kept,
// the game lists the files in groups and waits for the player's own yes to that list.

import { runProcess } from "./adapters/adapter.ts";
import type { InstanceInfo } from "./types.ts";

export type LossKind = "deleted" | "emptied" | "moved";
export interface LossGroup { kind: LossKind; folder: string; count: number; examples: string[] }
export interface Losses {
  /** Files deleted, emptied or moved. The player's yes names this number, so it can't answer for another list. */
  total: number;
  deleted: number; emptied: number; moved: number;
  /** Files in the project before the battle. */
  of: number;
  groups: LossGroup[];
  /** Groups left out of the list, to keep it readable. */
  moreGroups: number;
}

/** Agents Pixel Dungeon asks from 20 files. That never fires in a project of 15, so a quarter of a small one counts, too. */
export const MANY = 20;
export const SHARE = 0.25;
export const FEW = 3;

export function isMass(l: Pick<Losses, "total" | "deleted" | "emptied" | "of">): boolean {
  return l.total >= MANY
    || (l.total >= FEW && l.total >= l.of * SHARE)
    || (l.of > 0 && l.deleted + l.emptied >= l.of); // everything there was
}

/** A file cut to almost nothing: a twentieth of what it was, or less. */
export function emptied(before: number, after: number): boolean {
  return before > 0 && (after === 0 || (before >= 100 && after * 20 <= before));
}

export interface Change { kind: LossKind; path: string; to?: string }

const folderOf = (p: string): string => { const parts = p.split("/").slice(0, -1); return parts.length ? `${parts.slice(0, 2).join("/")}/` : "./"; };

export function groupLosses(changes: Change[], of: number, most = 8, examples = 4): Losses {
  const by = new Map<string, LossGroup>();
  for (const c of changes) {
    const folder = folderOf(c.path), key = `${c.kind}\0${folder}`;
    const g = by.get(key) ?? { kind: c.kind, folder, count: 0, examples: [] };
    g.count++;
    if (g.examples.length < examples) g.examples.push(c.to ? `${c.path} → ${c.to}` : c.path);
    by.set(key, g);
  }
  const rank: Record<LossKind, number> = { deleted: 0, emptied: 1, moved: 2 };
  const groups = [...by.values()].sort((a, b) => rank[a.kind] - rank[b.kind] || b.count - a.count || a.folder.localeCompare(b.folder));
  const n = (k: LossKind): number => changes.filter((c) => c.kind === k).length;
  return { total: changes.length, deleted: n("deleted"), emptied: n("emptied"), moved: n("moved"), of, groups: groups.slice(0, most), moreGroups: Math.max(0, groups.length - most) };
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  const r = await runProcess("git", args, { cwd, timeoutMs: 120_000 });
  // Not knowing is no reason to go ahead: whoever asked gets the error instead of "nothing was deleted".
  if (r.code !== 0) throw new Error(`Couldn't check which files this work deletes: git ${args[0]} failed: ${r.stderr.trim() || r.stdout.trim()}`);
  return r.stdout;
}

/** Sizes by path, for the files (not links or submodules) of one commit. */
async function sizes(cwd: string, commit: string): Promise<Map<string, number>> {
  const out = await git(cwd, "ls-tree", "-r", "-l", "-z", "--full-tree", commit);
  const map = new Map<string, number>();
  for (const row of out.split("\0")) {
    const m = /^100\d{3} blob [0-9a-f]+ +(\d+)\t([\s\S]+)$/.exec(row);
    if (m) map.set(m[2], Number(m[1]));
  }
  return map;
}

/** What a battle's copy would delete, empty or move, against the commit it started from. */
export async function lossesOf(projectDir: string, inst: Pick<InstanceInfo, "base" | "branch" | "project">): Promise<Losses> {
  // -M: a moved file reads as moved. Two dots and full names, whatever the player's own git settings say.
  const [diff, before, after] = await Promise.all([
    git(projectDir, "diff", "--no-ext-diff", "--no-relative", "--name-status", "-z", "-M", inst.base, inst.branch),
    sizes(projectDir, inst.base), sizes(projectDir, inst.branch)]);
  const cells = diff.split("\0").filter(Boolean), found: Change[] = [];
  for (let i = 0; i < cells.length;) {
    const status = cells[i++], path = cells[i++];
    if (/^[RC]/.test(status)) {
      const to = cells[i++];
      if (status[0] === "R") found.push({ kind: "moved", path, to });
    } else if (status === "D" || status === "T") found.push({ kind: "deleted", path }); // T: a link or a submodule took the file's place
    else if (status === "M" && emptied(before.get(path) ?? 0, after.get(path) ?? 0)) found.push({ kind: "emptied", path });
  }
  // Keep the full list, even for an out-of-scope draft. Files belonging to
  // siblings must not dilute the deletion threshold in a small project.
  if (inst.project) {
    const prefix = inst.project + "/";
    let count = 0;
    for (const file of before.keys()) if (file.startsWith(prefix)) count++;
    return groupLosses(found, count);
  }
  return groupLosses(found, before.size);
}

/** Thrown instead of keeping, until the player has said yes to this very list. */
export class MassLoss extends Error {
  readonly losses: Losses;
  constructor(losses: Losses) {
    super(`This work takes away or moves ${losses.total} of your project's ${losses.of} files (${tally(losses)}). Nothing was kept yet.`);
    this.losses = losses;
  }
}

export function tally(l: Losses): string {
  return ([["deleted", l.deleted], ["emptied", l.emptied], ["moved", l.moved]] as const).filter(([, n]) => n).map(([w, n]) => `${n} ${w}`).join(", ");
}

/** The list, as lines for the terminal. */
export function lossLines(l: Losses): string[] {
  return [...l.groups.map((g) => `${g.kind.toUpperCase()} ${g.count} in ${g.folder}: ${g.examples.join(", ")}${g.count > g.examples.length ? `, and ${g.count - g.examples.length} more` : ""}`),
    ...(l.moreGroups ? [`and ${l.moreGroups} more folder(s)`] : [])];
}

/** The gate every kept battle passes. `agreed` is the number the player said yes to. */
export async function askBeforeMassLoss(projectDir: string, inst: InstanceInfo, agreed?: number): Promise<void> {
  if (!inst.savePoints.length) return;
  const l = await lossesOf(projectDir, inst);
  if (isMass(l) && agreed !== l.total) throw new MassLoss(l);
}
