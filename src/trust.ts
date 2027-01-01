// Trust: whether a project's own setup may run on this computer.
//
// A project can carry setup for the AI apps your heroes use (Claude Code settings and hooks,
// MCP servers, Gemini settings), and even a saved guild. That is handy in your own project and
// risky in one you downloaded, so the game ignores it until you say you trust the project.
//
// The answer is kept in your own config folder, never in the project: a project can't vouch for itself.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { changeShared, readShared } from "./shared-file.ts";

/** Your own config folder. Override with FCRPG_CONFIG. */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.FCRPG_CONFIG) return env.FCRPG_CONFIG;
  if (process.platform === "win32" && env.APPDATA) return join(env.APPDATA, "fcrpg");
  return join(env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "fcrpg");
}

function trustFile(): string { return join(configDir(), "trust.json"); }

/** One name per folder, however it was reached. */
export function folderKey(projectDir: string): string {
  try { return realpathSync.native(projectDir); } catch { return resolve(projectDir); }
}

function trustedIn(saved: unknown): string[] {
  const list = (saved as { trusted?: unknown } | undefined)?.trusted;
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}

function trustedList(): string[] {
  try { return trustedIn(readShared(trustFile())); } catch { return []; }
}

export function isTrusted(projectDir: string): boolean {
  return trustedList().includes(folderKey(projectDir));
}

/** True when the player trusts this folder or one inside it. */
export function trustedWithin(root: string): boolean {
  const base = folderKey(root);
  return trustedList().some((t) => { const rel = relative(base, t); return rel === "" || (!/^\.\.([\\/]|$)/.test(rel) && !isAbsolute(rel)); });
}

export function setTrust(projectDir: string, on: boolean): void {
  const k = folderKey(projectDir);
  changeShared(trustFile(), undefined, (saved) => {
    const rest = trustedIn(saved).filter((x) => x !== k);
    return { trusted: on ? [...rest, k] : rest };
  });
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

// ---------- Whose guild is it? ----------

/** One small record per guild, named after the folder and the guild's own id, so a copy elsewhere doesn't match. */
function guildRecord(projectDir: string, guildId: string): string {
  return join(configDir(), "guilds", createHash("sha256").update(`${folderKey(projectDir)}\0${guildId}`).digest("hex"));
}

/** Remember that the game made this guild here. The record stays with the player: nothing inside a project counts. */
export function rememberGuild(projectDir: string, guildId: string): void {
  const file = guildRecord(projectDir, guildId);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${folderKey(projectDir)}\n`, { mode: 0o600 });
}

/**
 * A guild the game has no record of making may have arrived with the project's files: its heroes, quests and
 * checks aren't the player's until they trust the project. Returns what to tell the player, or null.
 * A guild from before these records is asked about once.
 */
export function guildNotYours(projectDir: string): string | null {
  const file = join(projectDir, ".fcrpg", "world.json");
  if (!existsSync(file) || isTrusted(projectDir)) return null;
  let id: unknown;
  try { id = (JSON.parse(readFileSync(file, "utf8")) as { id?: unknown }).id; } catch { /* unreadable: not known */ }
  if (typeof id === "string" && id && existsSync(guildRecord(projectDir, id))) return null;
  return "The game has no record of making this guild on this computer, so its heroes and quests may have come with the project. Look them over, then trust the project: fcrpg trust (or Settings, Trust this project).";
}
