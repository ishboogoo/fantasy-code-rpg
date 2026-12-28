// The adapter contract. An adapter turns "a character with these permissions
// should attempt this prompt" into a real CLI process or API call, and reports
// back output + cost. Permissions MUST be enforced here (via CLI sandbox flags,
// tool allowlists, or by refusing), never just stated in the prompt.

import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { posix as posixPath, win32 as winPath } from "node:path";
import { withoutSavedKeys } from "../keys.ts";
import type { AdapterKind, Character, Permissions } from "../types.ts";

// Windows looks in the current folder before the PATH. A project must never supply git, Claude Code or any other program.
if (process.platform === "win32") process.env.NoDefaultCurrentDirectoryInExePath = "1";

export interface AdapterRequest {
  character: Character;
  prompt: string;
  cwd: string;
  permissions: Permissions;
  maxTurns: number;
  /** Gold the adapter may spend on this call. Adapters should stop or refuse above it. */
  goldLimit: number;
  /** Absolute path of the .fcrpg/ folder, for adapters that install hooks. */
  home?: string;
  /** The quest being fought, so the stop hook knows which checks to run. */
  questId?: string;
  /** Siege: the conditions this hero's part covers; the stop gate only checks these. */
  criteria?: string[];
  /** Read-only desk work (Clerk, Scout, Planner, judges): never asks to go beyond reading. */
  desk?: boolean;
  /** The commit the battle started from, given to checks as FCRPG_BASE ("what changed" = git diff against it). */
  base?: string;
}

export interface TokenUsage {
  input: number;
  output: number;
}

export interface AdapterResult {
  output: string;
  costGold: number;  // pay-per-token money spent
  costMp: number;    // subscription quota consumed
  turns: number;
  /** Set when the adapter caught the character attempting something above its tier. */
  violation?: string;
  error?: string;
  /** Model the adapter actually ran, when it knows. */
  model?: string;
  /** Token counts, when the backend reports them. */
  tokens?: TokenUsage;
  /** How long this call took, in milliseconds, when measured. */
  durationMs?: number;
}

export interface Adapter {
  kind: AdapterKind;
  /** Human-readable note on how this adapter enforces tiers. Shown in `fcrpg party`. */
  enforcement: string;
  /** Lowest tier this adapter can safely run at. The battle refuses to start below it. */
  minTier?: number;
  run(req: AdapterRequest): Promise<AdapterResult>;
}

export interface ProcResult { code: number; stdout: string; stderr: string; timedOut?: boolean; aborted?: boolean }

export interface ProcOpts {
  cwd: string;
  input?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** When this fires, the child is stopped the same way a timeout stops it. */
  signal?: AbortSignal;
}

/** Default adapter timeout: 15 minutes, or `FCRPG_TIMEOUT_MS` when that is a positive number. */
export function adapterTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.FCRPG_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 15 * 60_000;
}

/** Run a process without a shell (no injection via prompts), with a timeout. */
export async function runProcess(
  cmd: string, args: string[], opts: ProcOpts,
): Promise<ProcResult> {
  const [bin, pre] = process.platform === "win32" ? await resolveWindows(cmd) : [cmd, [] as string[]];
  return spawnAndCollect(bin, [...pre, ...args], opts, false);
}

/**
 * Run a command line through the system shell: /bin/sh on macOS and Linux, cmd.exe on Windows.
 * Only for commands the player wrote (victory-condition checks, guards), never for prompts.
 * They are the project's commands, not an AI app, so they always run without the guild's saved AI keys.
 */
export function runShell(command: string, opts: ProcOpts): Promise<ProcResult> {
  return spawnAndCollect(command, [], { ...opts, env: withoutSavedKeys(opts.env ?? process.env) }, true);
}

function envValue(env: NodeJS.ProcessEnv, name: string): string {
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? String(env[key] ?? "") : "";
}

/** Windows PATH entries may still contain %VARS%. Leave an unknown name as it was. */
function expandWindows(value: string, env: NodeJS.ProcessEnv): string {
  return value.replace(/%([^%]+)%/g, (all, name: string) => envValue(env, name) || all);
}

function windowsExtensions(name: string, env: NodeJS.ProcessEnv): string[] {
  if (/\.[^\\/]+$/.test(name)) return [""];
  const raw = envValue(env, "PATHEXT") || ".COM;.EXE;.BAT;.CMD";
  const out: string[] = [];
  for (const part of raw.split(";")) {
    const ext = part.trim();
    if (!ext) continue;
    const dotted = ext.startsWith(".") ? ext : `.${ext}`;
    for (const form of [dotted, dotted.toLowerCase()]) if (!out.includes(form)) out.push(form);
  }
  return out;
}

function inFolder(dir: string, root: string, p: typeof winPath | typeof posixPath): boolean {
  const rel = p.relative(root, dir);
  return rel === "" || (!rel.startsWith("..") && !p.isAbsolute(rel));
}

/** Full paths of `name` on the PATH. The project folder never counts, even when it holds a matching file. */
export function findOnPath(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  {
    platform = process.platform,
    cwd = process.cwd(),
    exists = (f: string) => { try { return statSync(f).isFile(); } catch { return false; } },
  }: { platform?: NodeJS.Platform; cwd?: string; exists?: (f: string) => boolean } = {},
): string[] {
  const win = platform === "win32";
  const p = win ? winPath : posixPath;
  const here = p.resolve(cwd);
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  const exts = win ? windowsExtensions(name, env) : [""];
  const hits: string[] = [];
  for (const entry of String(env[pathKey] || "").split(win ? ";" : ":")) {
    let dir = entry.trim().replace(/^"(.*)"$/, "$1");
    if (win) dir = expandWindows(dir, env);
    dir = dir.replace(/[\\/]+$/, "");
    if (!dir) continue;
    // A relative entry is resolved from the project, then ignored if it lands in the project.
    const resolved = p.resolve(p.isAbsolute(dir) ? dir : p.join(here, dir));
    if (inFolder(resolved, here, p)) continue;
    for (const ext of exts) {
      const file = p.join(resolved, `${name}${ext}`);
      if (exists(file)) hits.push(file);
    }
  }
  return hits;
}

/**
 * `where.exe` by its full path. Used when this process cannot look at PATH folders itself,
 * which is what the comparison kit's Node permission fence does to the game.
 * Anything in the project folder is dropped.
 */
async function whereOnPath(name: string): Promise<string[]> {
  const root = envValue(process.env, "SystemRoot") || "C:\\Windows";
  const r = await spawnAndCollect(winPath.join(root, "System32", "where.exe"), [name], {
    cwd: process.cwd(), timeoutMs: 5000,
    env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" },
  }, false);
  const here = winPath.resolve(process.cwd());
  return (r.code === 0 ? r.stdout.split(/\r?\n/) : []).map((line) => line.trim()).filter((file) => {
    if (!file || !winPath.isAbsolute(file)) return false;
    return !inFolder(winPath.resolve(file, ".."), here, winPath);
  });
}

async function windowsHits(name: string): Promise<string[]> {
  const hits = findOnPath(name);
  return hits.length ? hits : whereOnPath(name);
}

/** Where a program is installed, or null. */
export async function findProgram(name: string): Promise<string | null> {
  if (process.platform === "win32") return (await windowsHits(name))[0] ?? null;
  const r = await runShell(`command -v ${name}`, { cwd: process.cwd(), timeoutMs: 5000 });
  return r.code === 0 ? r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] ?? null : null;
}

/**
 * The script an npm-installed Windows command wrapper (`name.cmd`, written by npm's cmd-shim) runs,
 * e.g. codex.cmd → <dir>\node_modules\@openai\codex\bin\codex.js. Null if it isn't such a wrapper.
 */
export function npmShimTarget(cmdFile: string, contents: string): string | null {
  const m = contents.match(/"%(?:~)?dp0%\\?([^"]+?\.(?:js|mjs|cjs))"/i);
  if (!m) return null;
  const dir = cmdFile.replace(/[\\/][^\\/]*$/, "");
  return `${dir}\\${m[1].replace(/\//g, "\\")}`;
}

const resolved = new Map<string, [string, string[]]>();
/** Windows: Node can start .exe programs by name, but not npm's .cmd wrappers; run their script with Node instead. */
async function resolveWindows(cmd: string): Promise<[string, string[]]> {
  if (/[\\/]/.test(cmd) || /\.(exe|com)$/i.test(cmd)) return [cmd, []];
  const hit = resolved.get(cmd);
  if (hit) return hit;
  const paths = await windowsHits(cmd);
  let out: [string, string[]] = [cmd, []];
  const exe = paths.find((p) => /\.(exe|com)$/i.test(p));
  const shim = paths.find((p) => /\.cmd$/i.test(p));
  if (exe) out = [exe, []];
  else if (shim) {
    const { readFileSync } = await import("node:fs");
    const target = npmShimTarget(shim, readFileSync(shim, "utf8"));
    if (target) out = [process.execPath, [target]];
  }
  resolved.set(cmd, out);
  return out;
}

function killChild(child: ReturnType<typeof spawn>, signal: NodeJS.Signals): void {
  if (!child.pid) {
    try { child.kill(signal); } catch { /* already gone */ }
    return;
  }
  try {
    // POSIX: the child is its own process group, so grandchildren die with it.
    if (process.platform !== "win32") process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    try { child.kill(signal); } catch { /* already gone */ }
  }
}

function spawnAndCollect(
  cmd: string, args: string[], opts: ProcOpts, shell: boolean,
): Promise<ProcResult> {
  return new Promise((resolve) => {
    const timeoutMs = opts.timeoutMs ?? adapterTimeoutMs(opts.env ?? process.env);
    const child = spawn(cmd, args, {
      cwd: opts.cwd, env: opts.env ?? process.env,
      // Codex waits for extra stdin when it is a pipe. Ignore stdin unless the caller is sending a prompt.
      stdio: [opts.input ? "pipe" : "ignore", "pipe", "pipe"],
      shell, windowsHide: true,
      detached: process.platform !== "win32" && !shell,
    });
    let stdout = "", stderr = "";
    let settled = false;
    let timedOut = false;
    let aborted = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: ProcResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const stop = (why: "timeout" | "abort") => {
      if (why === "timeout") timedOut = true;
      else aborted = true;
      killChild(child, "SIGTERM");
      killTimer = setTimeout(() => {
        killChild(child, "SIGKILL");
        finish({ code: 1, stdout, stderr, timedOut, aborted });
      }, 1500);
    };
    const onAbort = () => stop("abort");
    const timer = setTimeout(() => stop("timeout"), timeoutMs);
    if (opts.signal?.aborted) onAbort();
    else opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (d: string) => { stdout += d; });
    child.stderr?.on("data", (d: string) => { stderr += d; });
    child.on("error", (e) => { finish({ code: 127, stdout, stderr: stderr || String(e), timedOut, aborted }); });
    child.on("close", (code) => { finish({ code: code ?? 1, stdout, stderr, timedOut, aborted }); });
    if (opts.input) {
      child.stdin?.on("error", () => {}); // the child may exit without reading stdin (EPIPE)
      child.stdin?.write(opts.input);
      child.stdin?.end();
    }
  });
}
