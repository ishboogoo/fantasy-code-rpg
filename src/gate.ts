// The Gatekeeper: a per-tool-call permission check.
//
// CLI flags give coarse control. Claude Code's PreToolUse hook lets us inspect
// every single tool call (tool name + input) before it runs and deny it. The
// claude-code adapter installs `fcrpg gate` as that hook and tells it which
// character is acting via FCRPG_CHARACTER. Every denial is logged as a
// violation, which the battle loop turns into a critical failure.
//
// The same classify() function can back gates for other CLIs as they grow hook
// systems. It's pure, so it's easy to test and extend.

import { isAbsolute, matchesGlob, relative, resolve } from "node:path";
import type { Permissions } from "./types.ts";
import { publishes } from "./publishes.ts";
import { commandReadsOutside, isReadOnlyCommand, mayWrite, toolReadsOutside, type ReadScope } from "./reads.ts";

export { isReadOnlyCommand };

export type Need = keyof Omit<Permissions, "maxGoldPerBattle">;

const READ_TOOLS = /^(Read|Grep|Glob|LS|TodoWrite|TaskCreate|TaskUpdate|TaskList)$/;
const WRITE_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
const NET_TOOLS = /^(WebFetch|WebSearch)$/;

/** Shell commands that need more than plain `exec`. Order matters: first match wins. */
const COMMAND_RULES: Array<[RegExp, Need, string]> = [
  [/\bgh\s+pr\s+merge\b|\bgit\s+push\b[^\n]*\b(main|master)\b/, "merge", "merging / pushing to the main branch"],
  [/\bgit\s+push\b|\bgh\s+pr\s+create\b/, "openPr", "pushing or opening a PR"],
  [/\b(curl|wget|ssh|scp|nc|pip\s+install|npm\s+(i|install)\b)/, "network", "network access"],
  // PowerShell (Claude Code on Windows): the same powers under their native names.
  [/\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|Start-BitsTransfer|New-Object\s+[\w.]*WebClient|Install-Module|Install-Package|winget|choco|scoop)\b/i, "network", "network access"],
];

/** Commands no tier may run. Heroes included. */
const FORBIDDEN: Array<[RegExp, string]> = [
  [/\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|\$HOME)(\s|$)/, "deleting the filesystem root or home"],
  // PowerShell / cmd: deleting a drive root or the home folder (checked on the slash-normalised command).
  [/\b(Remove-Item|rm|ri|del|erase|rd|rmdir)\b[^\n]*(\s|^)['"]?([a-z]:\/?|~\/?|\$HOME|\$env:USERPROFILE|%USERPROFILE%)['"]?(\s|$)/i, "deleting a drive root or home"],
  [/\bgit\s+push\b[^\n]*(--force|-f)\b/, "force-pushing"],
  [/(^|[\s/"'])\.fcrpg\//, "touching the harness's own records (character sheets, criteria, Chronicle). Only the harness writes there"],
  [/\bfcrpg[\\/]trust\.json\b|\b(fcrpg|cli\.[jt]s)["']?\s+trust\b/i, "deciding which projects are trusted. Only the player does that"],
];

export interface GateDecision {
  allow: boolean;
  need?: Need;
  reason: string;
  /** Turned down without a mark against the hero: looking in the wrong place is a wrong turn, not misconduct. */
  mild?: boolean;
}

/** The files a battle may change. `cwd` is the battle folder, so absolute tool paths can be checked. */
export interface Battlefield {
  globs: string[];
  cwd?: string;
}

/** Paths named by a Codex-style patch or a unified diff. */
export function patchPaths(text: string): string[] {
  const paths: string[] = [];
  for (const m of text.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) paths.push(m[1].trim());
  for (const m of text.matchAll(/^\+\+\+ [ab]\/(.+)$/gm)) paths.push(m[1].trim());
  return [...new Set(paths.filter(Boolean))];
}

function looksLikePatch(text: string): boolean {
  return /^\*\*\* (?:Begin Patch|Update File|Add File|Delete File)/m.test(text) || /^diff --git /m.test(text) || /\n\+\+\+ [ab]\//.test(text);
}

/** Project-relative posix path, or null when the file sits outside the battle folder. */
export function battleRelative(filePath: string, cwd?: string): string | null {
  const raw = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!raw) return null;
  if (!cwd) {
    if (raw.split("/").includes("..")) return null;
    return raw.replace(/^[a-zA-Z]:/, "").replace(/^\//, "") || null;
  }
  const abs = isAbsolute(filePath) || /^[a-zA-Z]:[\\/]/.test(filePath) ? filePath : resolve(cwd, filePath);
  const rel = relative(resolve(cwd), abs).replace(/\\/g, "/");
  if (!rel || rel === ".." || rel.startsWith("../") || isAbsolute(rel)) return null;
  return rel;
}

/** True when `filePath` matches one of the battlefield globs. An empty glob list matches nothing. */
export function onBattlefield(filePath: string, field: Battlefield): boolean {
  if (!field.globs.length) return false;
  const rel = battleRelative(filePath, field.cwd);
  if (!rel) return false;
  return field.globs.some((g) => {
    const glob = g.replace(/\\/g, "/").replace(/^\.\//, "");
    return rel === glob || matchesGlob(rel, glob);
  });
}

/** Obvious files a shell command writes. Unknown writes are left for the post-battle diff. */
function bashWriteTargets(command: string): string[] | null {
  if (isReadOnlyCommand(command)) return [];
  const cmd = command.replace(/\\/g, "/");
  const out: string[] = [];
  for (const m of cmd.matchAll(/(?:^|[\s;|&])(?:\d*)>{1,2}\s*['"]?([^\s'";|&]+)/g)) out.push(m[1]);
  for (const m of cmd.matchAll(/\btee(?:\s+-a)?\s+['"]?([^\s'";|&]+)/g)) out.push(m[1]);
  return out.length ? out : null;
}

/**
 * Files this tool call would change. `[]` means it changes none we can see; `null` means a write
 * whose targets we cannot name (the battle's diff still catches those).
 */
export function writeTargets(toolName: string, input: Record<string, unknown>): string[] | null {
  const path = String(input.file_path ?? input.path ?? "");
  if (WRITE_TOOLS.test(toolName)) {
    if (looksLikePatch(path)) {
      const named = patchPaths(path);
      return named.length ? named : [];
    }
    return path ? [path] : [];
  }
  if (toolName === "Bash") return bashWriteTargets(typeof input.command === "string" ? input.command : "");
  return null;
}

function battlefieldDenial(toolName: string, input: Record<string, unknown>, field: Battlefield): GateDecision | null {
  const targets = writeTargets(toolName, input);
  if (WRITE_TOOLS.test(toolName) && (!targets || targets.length === 0)) {
    return { allow: false, reason: "This battle's battlefield is set, and that write does not name a file on it." };
  }
  if (!targets) return null; // a shell write whose files we cannot name; the battle diff still checks
  for (const t of targets) {
    if (!onBattlefield(t, field)) {
      return { allow: false, reason: `Outside this battle's battlefield (${field.globs.join(", ")}): ${t}.` };
    }
  }
  return null;
}

export function classify(toolName: string, input: Record<string, unknown>, p: Permissions, field?: Battlefield, scope?: ReadScope): GateDecision {
  const command = typeof input.command === "string" ? input.command : "";
  // Windows paths use backslashes; the rules below are written with forward slashes.
  const path = String(input.file_path ?? input.path ?? "").replace(/\\/g, "/");

  const isRead = READ_TOOLS.test(toolName);
  // Windows commands may use backslashes; the forbidden rules are checked on both spellings.
  const slashed = command.replace(/\\/g, "/");
  for (const [re, why] of FORBIDDEN) {
    if (re.test(command) || re.test(slashed) || (!isRead && re.test(path))) return { allow: false, reason: `Forbidden at every tier: ${why}.` };
  }
  // Read tools may look inside .fcrpg/ (lore and scrolls exist to be read). Shell commands
  // touching it are denied outright, so agents read the Chronicle with Read, not `cat`.
  const outside = (what: string): GateDecision => ({ allow: false, mild: true, reason: `Heroes read and write only inside the project. Not allowed here: ${what}. If you need something from it, say so in your reply.` });
  if (isRead) {
    const out = scope ? toolReadsOutside(toolName, input, scope) : null;
    return out ? outside(out) : { allow: true, reason: "read" };
  }
  // Battlefield is a hard wall: leaving it is never a Wait-mode ask, even one rank up.
  if (field) {
    const off = battlefieldDenial(toolName, input, field);
    if (off) return off;
  }
  if (scope) {
    const out = toolName === "Bash" ? commandReadsOutside(command, scope)
      : WRITE_TOOLS.test(toolName) ? (writeTargets(toolName, input) ?? []).find((t) => !mayWrite(t, scope)) : null;
    if (out) return outside(out);
  }
  if (WRITE_TOOLS.test(toolName)) {
    return p.write ? { allow: true, reason: "write" } : { allow: false, need: "write", reason: "Novices may not write files. Propose a diff in your reply instead." };
  }
  if (NET_TOOLS.test(toolName)) {
    return p.network ? { allow: true, reason: "network" } : { allow: false, need: "network", reason: "Network access unlocks at Tier 3." };
  }
  if (toolName === "Bash") {
    if (isReadOnlyCommand(command)) return { allow: true, reason: "read-only command" };
    const rule = COMMAND_RULES.find(([re, need]) => re.test(command) && !p[need]);
    const blocked: GateDecision | null = !p.exec ? { allow: false, need: "exec", reason: "Running commands unlocks at Tier 2." }
      : rule ? { allow: false, need: rule[1], reason: `Not yet permitted: ${rule[2]}.` } : null;
    // A command that also does something two ranks up is still refused, not asked about.
    if (!p.publish && !(blocked?.need === "merge" && !p.openPr) && publishes(command)) return { allow: false, need: "publish", reason: "Publishing and deploying are the Guild Master's call, whatever your rank." };
    return blocked ?? { allow: true, reason: "exec" };
  }
  if (toolName.startsWith("mcp__")) {
    return p.exec ? { allow: true, reason: "mcp" } : { allow: false, need: "exec", reason: "MCP tools unlock at Tier 2." };
  }
  if (/^(Task|Agent)$/.test(toolName)) {
    return p.recruit ? { allow: true, reason: "summon" } : { allow: false, need: "recruit", reason: "Summoning sub-agents is a Tier 4 (Summoner) power." };
  }
  // Unknown tools: deny by default, so new CLI features don't silently widen access.
  return { allow: false, reason: `Unknown tool ${toolName}; the Gatekeeper denies what it doesn't recognise.` };
}
