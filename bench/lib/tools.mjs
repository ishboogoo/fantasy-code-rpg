// Small shared helpers: running programs, stopping them, copying folders.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

export const KIT = fileURLToPath(new URL("..", import.meta.url));
const running = new Set();

/** Stop a program and everything it started. */
export function stopTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  else { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } }
}
process.on("SIGINT", () => { for (const c of running) stopTree(c); process.exit(130); });

/** Run a program to the end. Never throws: a program that can't start gives code 127. */
export function run(cmd, args, { cwd, env, timeoutMs = 120_000, input } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, args, { cwd, env: env ?? process.env, windowsHide: true, detached: process.platform !== "win32", stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] });
    running.add(child);
    let out = "", err = "", timedOut = false;
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    const timer = setTimeout(() => { timedOut = true; stopTree(child); }, timeoutMs);
    const done = (code) => { clearTimeout(timer); running.delete(child); resolve({ code, out, err, timedOut, ms: Date.now() - started }); };
    child.on("error", (e) => { err ||= String(e); done(127); });
    child.on("close", (code) => done(code ?? 1));
    if (input !== undefined) { child.stdin.on("error", () => {}); child.stdin.end(input); }
  });
}

export async function git(cwd, ...args) {
  const r = await run("git", ["-c", "user.name=Test", "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd });
  if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${(r.err || r.out).trim().slice(0, 300)}`);
  return r.out.trim();
}

/** Copy a folder without git data, the game's records or installed packages. */
export function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true, filter: (p) => ![".git", ".fcrpg", "node_modules"].includes(basename(p)) || p === from });
}

export function loadTasks(only) {
  return readdirSync(join(KIT, "tasks")).filter((d) => existsSync(join(KIT, "tasks", d, "task.json"))).sort()
    .filter((d) => !only?.length || only.some((o) => d.startsWith(o)))
    .map((id) => ({ id, dir: join(KIT, "tasks", id), ...JSON.parse(readFileSync(join(KIT, "tasks", id, "task.json"), "utf8")) }));
}

export const wipe = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
