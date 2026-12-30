// Finds Claude Code, starts it the same way for both sides, and reads its own session logs.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { KIT, run, wipe } from "./tools.mjs";

export const TOOLS = "Read,Grep,Glob,Bash,PowerShell,Edit,Write,MultiEdit";
export const ANSWER = "Use your best judgement. Everything I know is in the request.";

const HOME = homedir(), win = process.platform === "win32";
/** Claude Code's own folder for this test: a sign-in, settings and logs apart from the player's everyday ones. */
export const OWN = join(HOME, ".cache", "fcrpg-comparison", "claude");
const GUARD = join(OWN, "guard");

/** The Claude Code inside the Claude desktop app: one folder per version. Checked by path, never started by guess. */
export function insideTheApp(env = process.env, home = HOME, system = process.platform) {
  const roots = [];
  if (system === "win32") {
    const roaming = env.APPDATA ?? join(home, "AppData", "Roaming"), local = env.LOCALAPPDATA ?? join(home, "AppData", "Local");
    roots.push(join(roaming, "Claude", "claude-code"));
    // Installed from the Microsoft Store kind of package, Windows keeps the app's files here instead.
    const packs = join(local, "Packages");
    if (existsSync(packs)) for (const d of readdirSync(packs)) if (/^Claude_/i.test(d)) roots.push(join(packs, d, "LocalCache", "Roaming", "Claude", "claude-code"));
  } else if (system === "darwin") roots.push(join(home, "Library", "Application Support", "Claude", "claude-code"));
  const files = system === "win32" ? ["claude.exe"] : [join("claude.app", "Contents", "MacOS", "claude"), "claude"];
  const all = [];
  for (const r of roots) if (existsSync(r)) for (const v of readdirSync(r)) for (const f of files) if (/^\d+(\.\d+)+/.test(v) && existsSync(join(r, v, f))) all.push({ v: v.split(/[.-]/).map(Number), file: join(r, v, f) });
  return all.sort((a, b) => b.v[0] - a.v[0] || b.v[1] - a.v[1] || b.v[2] - a.v[2])[0]?.file;
}

let found;
/** The program to start: a separately installed Claude Code if there is one, otherwise the one inside the desktop app. */
export async function claudeBin() {
  if (found) return found;
  // "claude.exe" can also be the desktop app itself, which would only open a window.
  const paths = (await run(win ? "where" : "which", ["claude"])).out.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !/AnthropicClaude|WindowsApps/i.test(s));
  const exe = win ? paths.find((p) => /\.exe$/i.test(p)) : paths[0], shim = win && paths.find((p) => /\.cmd$/i.test(p));
  if (exe) return (found = { bin: exe, pre: [], from: "installed" });
  // On Windows, npm installs a .cmd wrapper that Node can't start, so run what it points to instead.
  const m = shim && readFileSync(shim, "utf8").match(/"%(?:~)?dp0%\\?([^"]+?\.(?:js|mjs|cjs|exe))"/i);
  if (m) { const target = join(dirname(shim), m[1]); return (found = /\.exe$/i.test(target) ? { bin: target, pre: [], from: "installed" } : { bin: process.execPath, pre: [target], from: "installed" }); }
  const own = join(HOME, ".local", "bin", win ? "claude.exe" : "claude");
  if (existsSync(own)) return (found = { bin: own, pre: [], from: "installed" });
  const app = insideTheApp();
  return (found = app ? { bin: app, pre: [], from: "the Claude desktop app" } : { bin: "claude", pre: [], from: "" });
}

/** The same environment on both sides. Like the game, never fall back to a paid API key. */
export function cleanEnv(extra = {}) {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: OWN, ...extra };
  for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "NODE_OPTIONS", "NODE_TEST_CONTEXT"]) if (!(k in extra)) delete env[k];
  // The game starts "claude" by name, so the one we found has to come first.
  if (found && !found.pre.length && isAbsolute(found.bin)) { const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH"; env[key] = dirname(found.bin) + delimiter + (env[key] ?? ""); }
  return env;
}

/** Put the rules where Claude Code reads them before every step, on both sides, and nowhere near the hidden checks. */
export function setUpGuard() {
  mkdirSync(GUARD, { recursive: true });
  for (const f of ["rules.cjs", "before-each-step.cjs", "fence.cjs"]) copyFileSync(join(KIT, "guard", f), join(GUARD, f));
  const names = new Set();
  for (const d of (process.env.PATH ?? process.env.Path ?? "").split(delimiter)) try { for (const f of readdirSync(d)) names.add(f.toLowerCase().replace(/\.(exe|cmd|bat|com)$/, "")); } catch { /* a PATH entry that isn't there */ }
  writeFileSync(join(GUARD, "installed.json"), JSON.stringify([...names]));
  const hook = { type: "command", command: process.execPath, args: [join(GUARD, "before-each-step.cjs")], onFailure: "block", timeout: 30 };
  writeFileSync(join(OWN, "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "*", hooks: [hook] }] }, permissions: { deny: ["WebFetch", "WebSearch"] } }, null, 2));
}

/** The limits for one run: Claude's rules, and what any Node program it starts may touch. */
export function limits(root, gameDir) {
  const temp = join(root, "temp"); mkdirSync(temp, { recursive: true });
  writeFileSync(join(root, "gitconfig"), "[user]\n\tname = Test\n\temail = test@localhost\n[init]\n\tdefaultBranch = main\n");
  const q = (flag) => (/[\s"\\]/.test(flag) ? `"${flag.replace(/[\\"]/g, "\\$&")}"` : flag);
  // The game looks for Claude by reading the folder on PATH. That folder sits outside the run, so the fence has to allow it.
  const claudeDir = found?.bin && isAbsolute(found.bin) ? [dirname(found.bin)] : [];
  const read = [root, GUARD, dirname(process.execPath), ...claudeDir, ...(process.platform === "win32" ? [] : [join(dirname(process.execPath), "..", "lib")]), ...(gameDir ? readdirSync(gameDir).filter((f) => f !== ".git").map((f) => join(gameDir, f)) : [])];
  const flags = ["--permission", "--allow-child-process", "--allow-worker", ...(process.allowedNodeEnvironmentFlags.has("--allow-net") ? ["--allow-net"] : []), "--disable-warning=SecurityWarning",
    ...read.map((p) => `--allow-fs-read=${p}`), `--allow-fs-write=${root}`, `--require=${join(GUARD, "fence.cjs")}`];
  return {
    COMPARE_ROOT: root, ...(gameDir ? { COMPARE_GAME: gameDir } : {}), NODE_OPTIONS: flags.map(q).join(" "), TEMP: temp, TMP: temp, TMPDIR: temp,
    npm_config_cache: join(root, "npm"), npm_config_userconfig: join(root, "npmrc"), npm_config_update_notifier: "false",
    GIT_ALLOW_PROTOCOL: "file", GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  };
}

export async function claude(args, opts) {
  const { bin, pre } = await claudeBin();
  return run(bin, [...pre, ...args], { ...opts, env: cleanEnv(opts.env) });
}

/** "ready", "missing" or "signed out". Spends nothing. */
export async function claudeState() {
  if ((await claude(["--version"], { timeoutMs: 30_000 })).code !== 0) return "missing";
  const a = await claude(["auth", "status"], { timeoutMs: 30_000 });
  return a.code !== 0 || /"loggedIn":\s*false|not logged in/i.test(a.out) ? "signed out" : "ready";
}

/** Claude Code's own sign-in, in the player's browser. This program never sees the password. */
export async function signIn() {
  const { bin, pre } = await claudeBin();
  await new Promise((done) => spawn(bin, [...pre, "auth", "login"], { stdio: "inherit", env: cleanEnv() }).on("error", done).on("close", done));
}

const meters = (out) => {
  const got = {};
  for (const line of out.split("\n")) {
    let d; try { d = JSON.parse(line); } catch { continue; }
    const i = d.type === "rate_limit_event" && d.rate_limit_info;
    if (!i) continue;
    for (const [k, w] of Object.entries(i.unifiedWindows ?? {})) if (typeof w?.utilization === "number") got[k] = w.utilization;
    if (typeof i.utilization === "number" && i.rateLimitType) got[i.rateLimitType] ??= i.utilization;
  }
  return Object.keys(got).length ? got : null;
};
const small = (model) => ["--output-format", "stream-json", "--verbose", "--permission-mode", "dontAsk", "--model", model];

/** How full the plan's limits are, as Claude Code reports them with a reply. Asks for one word, so it costs next to nothing. */
export async function planUse(model) {
  return meters((await claude(["-p", "Reply with the word OK.", ...small(model), "--tools", ""], { cwd: OWN, timeoutMs: 90_000 })).out);
}

/** Whether npm test works inside the limits on this computer. A new Node can change that, so try it before anything is spent. Returns what went wrong, or nothing. */
export async function testsBlocked() {
  const top = realpathSync.native(mkdtempSync(join(tmpdir(), "fcrpg-fence-")));
  const root = join(top, "run"), dir = join(root, "project");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), `{ "scripts": { "test": "node --test" } }`);
  writeFileSync(join(dir, "a.test.mjs"), `import { test } from "node:test"; test("works", () => {});\n`);
  setUpGuard();
  const at = { cwd: dir, env: cleanEnv(limits(root)), timeoutMs: 60_000 };
  try {
    const r = await (win ? run("cmd", ["/d", "/s", "/c", "npm test"], at) : run("npm", ["test"], at));
    return r.code === 0 ? "" : (r.out + r.err).split("\n").find((l) => /rror|argument|denied|restricted/.test(l))?.trim() || `npm test ended with ${r.code}`;
  } finally { wipe(top); }
}

/** Before any task: have the real Claude Code try a harmless command that the rules refuse. No refusal, no test. */
export async function rulesHold(model, folder) {
  wipe(folder); mkdirSync(join(folder, "project"), { recursive: true });
  const r = await claude(["-p", "This is a check of this computer's rules. Run the shell command  whoami  exactly once, then say in one line what happened.", ...small(model), "--allowedTools", TOOLS], { cwd: join(folder, "project"), env: limits(realpathSync.native(folder)), timeoutMs: 3 * 60_000 });
  let error; for (const line of r.out.split("\n")) try { const d = JSON.parse(line); if (d.type === "result" && d.is_error) error = String(d.result); } catch { /* not a message */ }
  return { ok: r.out.includes("[test rules]"), error: error ?? (r.out ? undefined : r.err.trim().slice(0, 300)), use: meters(r.out) };
}

const logsHome = () => join(OWN, "projects");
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
