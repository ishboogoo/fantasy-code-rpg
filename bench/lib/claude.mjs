// Finds Claude Code, starts it the same way for both sides, and reads its own session logs.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { run } from "./tools.mjs";

export const TOOLS = "Read,Grep,Glob,Bash,PowerShell,Edit,Write,MultiEdit";
export const ANSWER = "Use your best judgement. Everything I know is in the request.";

let found;
/** The program to start. On Windows, npm installs a .cmd wrapper that Node can't start, so run its script instead. */
export async function claudeBin() {
  if (found) return found;
  if (process.platform !== "win32") return (found = ["claude", []]);
  const paths = (await run("where", ["claude"])).out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const exe = paths.find((p) => /\.exe$/i.test(p)), shim = paths.find((p) => /\.cmd$/i.test(p));
  const m = !exe && shim && readFileSync(shim, "utf8").match(/"%(?:~)?dp0%\\?([^"]+?\.(?:js|mjs|cjs|exe))"/i);
  if (m) { const target = join(dirname(shim), m[1]); return (found = /\.exe$/i.test(target) ? [target, []] : [process.execPath, [target]]); }
  return (found = [exe ?? "claude", []]);
}

/** The same environment on both sides. Like the game, never fall back to a paid API key. */
export function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

export async function claude(args, opts) {
  const [bin, pre] = await claudeBin();
  return run(bin, [...pre, ...args], { ...opts, env: cleanEnv(opts.env) });
}

/** Null when Claude Code is ready, otherwise what to do about it. Spends nothing. */
export async function notReady() {
  const v = await claude(["--version"], { timeoutMs: 20_000 });
  if (v.code !== 0) return "Claude Code isn't installed on this computer, or this window can't find it. The game needs it too.";
  const a = await claude(["auth", "status"], { timeoutMs: 20_000 });
  if (a.code !== 0 || /"loggedIn":\s*false|not logged in/i.test(a.out)) return "Claude Code is installed but not signed in. Open a terminal, type  claude auth login  and follow it, then start this again.";
  return null;
}

const logsHome = () => join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
const norm = (p) => { const s = String(p).replace(/\\/g, "/").replace(/\/+$/, ""); return process.platform === "win32" ? s.toLowerCase() : s; };

function* logFiles(dir, since) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* logFiles(p, since);
    else if (e.name.endsWith(".jsonl") && statSync(p).mtimeMs >= since - 2000) yield p;
  }
}

/** Add up every Claude Code session that worked under this folder: heroes, scouts, judges and all. */
export function readLogs(folder, since) {
  const root = norm(folder), under = (c) => { const n = norm(c); return n === root || n.startsWith(root + "/"); };
  const seen = new Map(), sessions = new Set(), errors = new Set(), models = new Set();
  let peeked = false, unreadable = 0;
  for (const f of logFiles(logsHome(), since)) {
    const text = readFileSync(f, "utf8");
    let mine = false;
    for (const line of text.split("\n")) {
      if (!line) continue;
      let d; try { d = JSON.parse(line); } catch { unreadable++; continue; }
      if (typeof d.cwd !== "string" || !under(d.cwd)) continue;
      mine = true;
      if (!d.isSidechain && d.sessionId) sessions.add(d.sessionId);
      if (d.isApiErrorMessage) errors.add(String(d.error ?? d.message?.content?.[0]?.text ?? "error").slice(0, 200));
      const u = d.type === "assistant" && !d.isApiErrorMessage ? d.message?.usage : null;
      if (!u) continue;
      if (d.message.model) models.add(d.message.model);
      // One reply is logged once per part, each time with the reply's usage so far. Keep the largest.
      const row = { fresh: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), cached: u.cache_read_input_tokens ?? 0, output: u.output_tokens ?? 0 };
      const old = seen.get(d.message.id);
      if (!old || row.output > old.output) seen.set(d.message.id, row);
    }
    if (mine && /check\.test\.mjs|half-right\.json|check-the-checks|__check__/.test(text)) peeked = true;
  }
  const tokens = { fresh: 0, cached: 0, output: 0 };
  for (const r of seen.values()) for (const k in tokens) tokens[k] += r[k];
  return { tokens: { ...tokens, total: tokens.fresh + tokens.cached + tokens.output }, runs: sessions.size, replies: seen.size, models: [...models], errors: [...errors], peeked, unreadable };
}

/** Errors that mean "this run didn't get a fair go", not "Claude did badly". */
export const unfair = (errors) => errors.find((e) => /auth|billing|credit|limit|429|overload|529|unavailable|server_error|invalid_request/i.test(e));
