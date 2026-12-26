// Trust: whether a project's own setup may run on this computer.
//
// A project can carry setup for the AI apps your heroes use (Claude Code settings and hooks,
// MCP servers, Gemini settings), and even a saved guild. That is handy in your own project and
// risky in one you downloaded, so the game ignores it until you say you trust the project.
//
// The answer is kept in your own config folder, never in the project: a project can't vouch for itself.

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { runProcess } from "./adapters/adapter.ts";

/** Your own config folder. Override with FCRPG_CONFIG. */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.FCRPG_CONFIG) return env.FCRPG_CONFIG;
  if (process.platform === "win32" && env.APPDATA) return join(env.APPDATA, "fcrpg");
  return join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "fcrpg");
}

function trustFile(): string { return join(configDir(), "trust.json"); }

/** One name per folder, however it was reached. */
function key(projectDir: string): string {
  try { return realpathSync.native(projectDir); } catch { return resolve(projectDir); }
}

function trustedList(): string[] {
  try {
    const j = JSON.parse(readFileSync(trustFile(), "utf8")) as { trusted?: unknown };
    return Array.isArray(j.trusted) ? j.trusted.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

export function isTrusted(projectDir: string): boolean {
  return trustedList().includes(key(projectDir));
}

export function setTrust(projectDir: string, on: boolean): void {
  const k = key(projectDir);
  const rest = trustedList().filter((x) => x !== k);
  mkdirSync(dirname(trustFile()), { recursive: true });
  writeFileSync(trustFile(), JSON.stringify({ trusted: on ? [...rest, k] : rest }, null, 2) + "\n", { mode: 0o600 });
}

/** Setup files for AI apps that this folder carries. Heroes only use them in a project you trust. */
export function projectSetup(dir: string): string[] {
  return [".claude/settings.json", ".claude/settings.local.json", ".claude/skills", ".claude/agents", ".claude/commands", ".mcp.json",
    ".gemini/settings.json", ".gemini/.env"].filter((f) => existsSync(join(dir, f)));
}

/** Gemini CLI has no switch to skip a project's own setup, so a Gemini hero waits for your trust when there is some. */
export function geminiSetup(dir: string): string[] {
  const found = projectSetup(dir).filter((f) => f.startsWith(".gemini/"));
  try {
    if (/^\s*(export\s+)?(NODE_OPTIONS|GEMINI_\w+|GOOGLE_\w+)\s*=/m.test(readFileSync(join(dir, ".env"), "utf8"))) found.push(".env");
  } catch { /* no .env */ }
  return found;
}

/** Left in .fcrpg/ when the game makes a guild here. Git never carries it, so a copy of the project doesn't have it. */
export const MADE_HERE = "made-here";

/**
 * A guild that arrived with the project's files was made by someone else: its heroes, quests and checks
 * aren't yours until you trust the project. Returns what to tell the player, or null.
 */
export async function guildNotYours(projectDir: string): Promise<string | null> {
  const guild = join(projectDir, ".fcrpg");
  if (!existsSync(join(guild, "world.json")) || isTrusted(projectDir)) return null;
  const r = await runProcess("git", ["ls-files", "--", ".fcrpg/world.json", ".fcrpg/custom-art", `.fcrpg/${MADE_HERE}`], { cwd: projectDir, timeoutMs: 15_000 });
  const carried = r.code === 0 ? r.stdout.split("\n").map((l) => l.trim()).filter(Boolean) : null;
  if (existsSync(join(guild, MADE_HERE)) && !carried?.some((f) => f.endsWith(MADE_HERE))) return null;
  // In a git project, a guild git doesn't track can't have come with a clone. Without git there is no way to tell.
  if (carried && !carried.length) return null;
  return "This guild may have come with the project's files, so its heroes and quests may not be yours. Look them over, then trust the project: fcrpg trust (or Settings, Trust this project).";
}
