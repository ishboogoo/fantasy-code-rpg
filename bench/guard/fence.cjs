// Loaded into every Node program the test starts, and every Node program those start.
// Node itself already refuses to write or read files outside the run's folder. This covers the other way out:
// starting some other program. Only the few the projects need can start.
const cp = require("node:child_process");
const fs = require("node:fs");
const { basename, delimiter, isAbsolute, join, relative, resolve } = require("node:path");
const OK = /^(node|git|npm|claude|where|which|taskkill)$/;
const SHELL = /^(sh|bash|cmd|powershell|pwsh)$/;
const clean = (f) => basename(String(f).replace(/\\/g, "/")).toLowerCase().replace(/\.(exe|cmd)$/, "");
const no = (what) => Object.assign(new Error(`The test doesn't let programs start "${what}".`), { code: "EACCES" });

const HARMLESS = /^(grep|head|tail|wc|sort|uniq|cut|tr|exit|echo|true|false|test|cd|sleep|printf|cat|ls|type|command|mkdir|\[|:|rem|if|then|fi|else)$/;
const BUILT_IN = /^(del|erase|rd|rmdir|rm|copy|move|ren|rename|mklink|start|call|for|eval|exec|source|\.|xargs|env|sudo|set)$/;
const root = process.env.COMPARE_ROOT, win = process.platform === "win32";

/** What this computer has on its PATH, listed when the test started, because programs in here can't look. */
let INSTALLED = new Set(); try { INSTALLED = new Set(JSON.parse(fs.readFileSync(join(__dirname, "installed.json"), "utf8"))); } catch { /* none listed */ }

/** Where a name leads on the PATH. The projects' tests put stand-in programs in their own temporary folders, and those are fine. */
function found(name, env = process.env) {
  if (/[\\/]/.test(name)) return resolve(name);
  const path = env[Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH"] ?? "";
  for (const d of path.split(delimiter)) for (const ext of win ? ["", ".exe", ".cmd", ".bat", ".com"] : [""]) { const f = join(d, name + ext); try { if (d && fs.statSync(f).isFile()) return f; } catch { /* not here, or outside the fence */ } }
}
const ours = (file) => file && isAbsolute(file) && !relative(root, file).startsWith("..") && !isAbsolute(relative(root, file));
const theGame = () => process.env.COMPARE_GAME && String(process.argv[1]).startsWith(process.env.COMPARE_GAME);
/** Asking an AI app for its version or sign-in state spends nothing, and the game's own tests do it. */
const JUST_ASKING = /^\s*(--version|-v|--help|(auth|login) status( --json)?)\s*$/;
function allowed(file, env, args = "", strict = false) {
  const name = clean(file);
  if (/^(claude|codex|gemini)$/.test(name) && JUST_ASKING.test(args)) return;
  if (OK.test(name) && (name !== "claude" || theGame())) return;
  const at = found(String(file), env) ?? (INSTALLED.has(name) && name);
  // A program that isn't there can't start anyway, so let it fail by itself: some tests are about exactly that.
  if (ours(at) || (!at && !strict && name !== "claude")) return;
  throw no(file);
}
/** The programs named in a shell line. Loose on purpose: it comes from a project's program, and what it starts is checked again. */
function shellLine(line, env, strict) {
  const parts = [""]; let quote = "";
  for (const c of String(line)) { if (quote) { if (c === quote) quote = ""; } else if (/["']/.test(c)) quote = c; else if (/[;|&\n]/.test(c)) { parts.push(""); continue; } parts[parts.length - 1] += c; }
  for (const part of parts) {
    const m = part.trim().replace(/^(\w+=("[^"]*"|'[^']*'|\S*)\s+)+/, "").match(/^(?:"([^"]+)"|'([^']+)'|(\S+))(.*)$/s);
    const word = m && (m[1] ?? m[2] ?? m[3]);
    if (!word || /^[\d>]/.test(word) || HARMLESS.test(word)) continue;
    if (BUILT_IN.test(word.toLowerCase())) throw no(word);
    allowed(word, env, m[4], strict);
  }
}
function look(file, args, options) {
  if (options?.shell) return shellLine([file, ...(args ?? [])].join(" "), options.env);
  if (SHELL.test(clean(file))) { const i = (args ?? []).findIndex((a) => /^(-c|\/c|-command)$/i.test(a)); if (i < 0) throw no(file); return shellLine(args.slice(i + 1).join(" ").replace(/^"(.*)"$/s, "$1"), options?.env, /p(ower)?s/.test(clean(file))); }
  allowed(file, options?.env, (args ?? []).join(" "));
}
/** Keep the limits on for the next program, even if this one passes a bare environment. */
function pass(o) {
  if (o?.env) for (const k of ["NODE_OPTIONS", "GIT_ALLOW_PROTOCOL"]) if (process.env[k]) o = { ...o, env: { ...o.env, [k]: o.env[k]?.includes(process.env[k]) ? o.env[k] : [process.env[k], k === "NODE_OPTIONS" && o.env[k]].filter(Boolean).join(" ") } };
  return o;
}
// A file outside the fence isn't there, as far as a program can tell. Without this, just asking about one is an error,
// and tests that skip themselves when Chrome isn't found would fail instead.
const exists = fs.existsSync;
fs.existsSync = (p) => { try { return exists(p); } catch (e) { if (e.code === "ERR_ACCESS_DENIED") return false; throw e; } };
for (const name of ["spawn", "spawnSync", "execFile", "execFileSync"]) {
  const real = cp[name];
  cp[name] = function (file, args, options, done) {
    if (!Array.isArray(args)) { done = options; options = args; args = []; }
    if (typeof options === "function") { done = options; options = {}; }
    look(file, args, options);
    return real.call(this, file, args, pass(options) ?? {}, ...(done ? [done] : []));
  };
}
// Node 24 and later hand each test file an empty --allow-fs-read=, which the new Node then refuses to start with.
// It allows nothing, so leaving it out changes no limit. The test runner keeps its own copy of spawn, so this sits underneath.
const begin = cp.ChildProcess.prototype.spawn;
cp.ChildProcess.prototype.spawn = function (o) { return begin.call(this, Array.isArray(o?.args) ? { ...o, args: o.args.filter((a) => a !== "--allow-fs-read=") } : o); };
for (const name of ["exec", "execSync"]) {
  const real = cp[name];
  cp[name] = function (line, options, done) {
    if (typeof options === "function") { done = options; options = {}; }
    shellLine(line, options?.env);
    return real.call(this, line, pass(options) ?? {}, ...(done ? [done] : []));
  };
  if (name === "exec") cp.exec[require("node:util").promisify.custom] = (line, options) => new Promise((yes, fail) => { const c = cp.exec(line, options, (e, stdout, stderr) => (e ? fail(Object.assign(e, { stdout, stderr })) : yes({ stdout, stderr }))); c.on("error", fail); });
}
cp.execFile[require("node:util").promisify.custom] = (file, args, options) => new Promise((yes, fail) => { cp.execFile(file, args, options, (e, stdout, stderr) => (e ? fail(Object.assign(e, { stdout, stderr })) : yes({ stdout, stderr }))); });
require("node:module").syncBuiltinESMExports();
