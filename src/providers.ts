// Provider discovery, live health checks, OS-specific install/login commands,
// local secret storage, starter-party assembly, and battle preflight.
// Secrets are never returned to callers, logged, or written into world.json.

import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { renameWithRetry } from "./directory-lock.ts";
import { configDir } from "./trust.ts";
import { findProgram, runProcess } from "./adapters/adapter.ts";
import { markSaved } from "./keys.ts";
import { recruit } from "./roster.ts";
import { capabilities } from "./capabilities.ts";
import type { Store } from "./store.ts";
import type { AdapterKind, Character, JobLine, World } from "./types.ts";

export type ProviderStatus = "ready" | "needs-login" | "missing" | "unreachable" | "quota" | "invalid-key";
export type ProviderKind = "cli" | "api";
export type Billing = "subscription" | "api";
export type OsName = "darwin" | "win32" | "linux";

export interface OsCommands {
  darwin: string;
  win32: string;
  linux: string;
}

export interface ProviderCard {
  id: string;
  adapter: AdapterKind;
  kind: ProviderKind;
  label: string;
  company: string;
  billing: Billing;
  status: ProviderStatus;
  reason: string;
  nextStep: string;
  commands: OsCommands;
  keyEnv?: string;
  keyPresent: boolean;
  /** A models-list request succeeded for this key during this session. Never proof of a quest. */
  keyChecked?: boolean;
  signedIn?: boolean;
  model?: string;
  adapterConfig?: Record<string, string>;
}

export interface StarterHero {
  name: string;
  job: JobLine;
  adapter: AdapterKind;
  billing: Billing;
  why: string;
  model?: string;
  adapterConfig?: Record<string, string>;
  mp?: { max: number; current: number; refillHours: number };
}

export interface StarterPlan {
  heroes: StarterHero[];
  practice: boolean;
  notes: string[];
}

export interface Probe {
  findProgram(name: string): Promise<string | null>;
  run(cmd: string, args: string[], timeoutMs?: number): Promise<{ code: number; stdout: string; stderr: string }>;
  env: NodeJS.ProcessEnv;
  home: string;
  fetch: typeof fetch;
  platform: NodeJS.Platform;
  exists(path: string): boolean;
  cwd: string;
}

export interface DiscoverOpts {
  live?: boolean;
  probe?: Probe;
  projectDir?: string;
}

const SECRET_NAMES = [
  "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "OPENROUTER_API_KEY",
  "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY", "CODEX_API_KEY",
  "CLOUDFLARE_ART_KEY",
] as const;

const KEYISH = /\b(?:sk-ant-|sk-|AIza|or-)[A-Za-z0-9_\-]{8,}\b/g;

export function redact(text: string): string {
  return text.replace(KEYISH, "[redacted]");
}

export function osName(platform: NodeJS.Platform = process.platform): OsName {
  return platform === "darwin" || platform === "win32" ? platform : "linux";
}

export function commandFor(commands: OsCommands, platform: NodeJS.Platform = process.platform): string {
  return commands[osName(platform)];
}

function exportKey(name: string): OsCommands {
  return {
    darwin: `export ${name}="your-key"`,
    linux: `export ${name}="your-key"`,
    win32: `$env:${name}="your-key"`,
  };
}

function npmGlobal(pkg: string): OsCommands {
  const cmd = `npm install -g ${pkg}`;
  return { darwin: cmd, linux: cmd, win32: cmd };
}

/** Catalog of every CLI and API the guild can wire. */
export const PROVIDERS: Array<{
  id: string; adapter: AdapterKind; kind: ProviderKind; label: string; company: string; billing: Billing;
  bin?: string; keyEnvs?: string[]; commands: OsCommands; login?: OsCommands; model?: string;
  adapterConfig?: Record<string, string>;
}> = [
  {
    id: "claude-code", adapter: "claude-code", kind: "cli", label: "Claude Code", company: "anthropic", billing: "subscription",
    bin: "claude",
    commands: {
      darwin: "curl -fsSL https://claude.ai/install.sh | bash",
      linux: "curl -fsSL https://claude.ai/install.sh | bash",
      win32: "irm https://claude.ai/install.ps1 | iex",
    },
    login: { darwin: "claude auth login", linux: "claude auth login", win32: "claude auth login" },
  },
  {
    id: "codex", adapter: "codex", kind: "cli", label: "Codex CLI", company: "openai", billing: "subscription",
    bin: "codex", commands: npmGlobal("@openai/codex"),
    login: { darwin: "codex login", linux: "codex login", win32: "codex login" },
  },
  {
    id: "gemini-cli", adapter: "gemini-cli", kind: "cli", label: "Gemini CLI", company: "google", billing: "subscription",
    bin: "gemini", commands: npmGlobal("@google/gemini-cli"),
    login: {
      darwin: "gemini",
      linux: "gemini",
      win32: "gemini",
    },
  },
  {
    id: "anthropic-api", adapter: "anthropic-api", kind: "api", label: "Anthropic API", company: "anthropic", billing: "api",
    keyEnvs: ["ANTHROPIC_API_KEY"], commands: exportKey("ANTHROPIC_API_KEY"), model: "claude-sonnet-5-5",
  },
  {
    id: "openai-api", adapter: "openai-compatible", kind: "api", label: "OpenAI API", company: "openai", billing: "api",
    keyEnvs: ["OPENAI_API_KEY"], commands: exportKey("OPENAI_API_KEY"), model: "gpt-4.1-mini",
    adapterConfig: { keyEnv: "OPENAI_API_KEY" },
  },
  {
    id: "gemini-api", adapter: "openai-compatible", kind: "api", label: "Gemini API", company: "google", billing: "api",
    keyEnvs: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY"], commands: exportKey("GEMINI_API_KEY"),
    model: "gemini-2.5-flash",
    adapterConfig: { keyEnv: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  },
  {
    id: "openrouter-api", adapter: "openai-compatible", kind: "api", label: "OpenRouter", company: "openrouter", billing: "api",
    keyEnvs: ["OPENROUTER_API_KEY"], commands: exportKey("OPENROUTER_API_KEY"), model: "openai/gpt-4.1-mini",
    adapterConfig: { keyEnv: "OPENROUTER_API_KEY", baseUrl: "https://openrouter.ai/api/v1" },
  },
];

export function defaultProbe(projectDir = process.cwd()): Probe {
  return {
    findProgram,
    run: (cmd, args, timeoutMs) => runProcess(cmd, args, { cwd: projectDir, timeoutMs: timeoutMs ?? 8000 }),
    env: process.env,
    home: homedir(),
    fetch,
    platform: process.platform,
    exists: existsSync,
    cwd: projectDir,
  };
}

function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (key) out[key] = value;
  }
  return out;
}

/** These files are for keys. Any other name (NODE_OPTIONS, a proxy, another server's address) could change how programs run. */
const KEY_NAME = /^[A-Z][A-Z0-9_]*_(KEY|TOKEN)$/;

function applyEnv(pairs: Record<string, string>, env: NodeJS.ProcessEnv): string[] {
  const added = Object.keys(pairs).filter((k) => KEY_NAME.test(k) && !env[k]);
  for (const k of added) env[k] = pairs[k];
  return added;
}

/** Load local keys into the process without printing them. Existing env wins, and only names that look like keys are taken. */
export function loadSecrets(projectDir: string, env: NodeJS.ProcessEnv = process.env): void {
  const saved = join(projectDir, ".fcrpg", "secrets.env");
  for (const file of [saved, join(projectDir, ".env")]) {
    if (!existsSync(file)) continue;
    try {
      const added = applyEnv(parseEnvFile(readFileSync(file, "utf8")), env);
      if (file === saved) markSaved(added, env);
    } catch { /* unreadable local file: skip */ }
  }
}

export function secretsFile(store: Store): string {
  return join(store.root, "secrets.env");
}

/** Make sure Git will not pick up `.fcrpg/secrets.env`, even if the player never ignored `.fcrpg/`. */
export function ensureSecretsIgnored(store: Store): void {
  mkdirSync(store.root, { recursive: true });
  const file = join(store.root, ".gitignore");
  const cur = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (/^secrets\.env$/m.test(cur)) return;
  writeFileSync(file, `${cur && !cur.endsWith("\n") ? `${cur}\n` : cur}secrets.env\n`);
}

/** Save one API key locally under .fcrpg/ (gitignored). Never returns the value. */
export function saveSecret(store: Store, name: string, value: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!SECRET_NAMES.includes(name as typeof SECRET_NAMES[number])) throw new Error("That key name isn't one the guild stores.");
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Paste the key first.");
  if (/\s/.test(trimmed)) throw new Error("That doesn't look like a key.");
  ensureSecretsIgnored(store);
  const file = secretsFile(store);
  const current = existsSync(file) ? parseEnvFile(readFileSync(file, "utf8")) : {};
  current[name] = trimmed;
  const body = Object.entries(current).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
  writeFileSync(file, body, { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* Windows may ignore mode bits */ }
  env[name] = trimmed;
  markSaved([name], env);
}

/** Forget one saved key. The value is not returned. A key the player exported themselves is left alone on the next start. */
export function clearSecret(store: Store, name: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!SECRET_NAMES.includes(name as typeof SECRET_NAMES[number])) throw new Error("That key name isn't one the guild stores.");
  const file = secretsFile(store);
  if (existsSync(file)) {
    const current = parseEnvFile(readFileSync(file, "utf8"));
    delete current[name];
    const body = Object.entries(current).map(([k, v]) => `${k}=${v}`).join("\n");
    writeFileSync(file, body ? `${body}\n` : "", { mode: 0o600 });
    try { chmodSync(file, 0o600); } catch { /* Windows may ignore mode bits */ }
  }
  delete env[name];
  const left = (env.FCRPG_SAVED_KEYS ?? "").split(",").filter((saved) => saved && saved !== name);
  if (left.length) env.FCRPG_SAVED_KEYS = left.join(","); else delete env.FCRPG_SAVED_KEYS;
}

function keyOf(spec: typeof PROVIDERS[number], env: NodeJS.ProcessEnv): { name?: string; present: boolean } {
  for (const name of spec.keyEnvs ?? []) {
    if (env[name]) return { name, present: true };
  }
  return { name: spec.keyEnvs?.[0], present: false };
}

function geminiCliAuthed(probe: Probe): boolean {
  if (probe.env.GEMINI_API_KEY || probe.env.GOOGLE_API_KEY || probe.env.GOOGLE_GENAI_API_KEY) return true;
  const files = [
    join(probe.home, ".gemini", "oauth_creds.json"),
    join(probe.home, ".gemini", "google_accounts.json"),
    join(probe.home, ".config", "gemini", "oauth_creds.json"),
  ];
  return files.some((f) => probe.exists(f));
}

function classifyHttp(status: number, body: string): { status: ProviderStatus; reason: string; nextStep: string } | null {
  const said = redact(body).slice(0, 180);
  if (status === 401 || status === 403 || /invalid.?api.?key|incorrect api key|unauthorized|authentication/i.test(said)) {
    return { status: "invalid-key", reason: "The key was rejected.", nextStep: "Paste a fresh key, or export it again, then Test Connection." };
  }
  if (status === 429 || /quota|rate limit|usage limit|insufficient.?quota|billing/i.test(said)) {
    return { status: "quota", reason: "The provider says the quota or rate limit is used up.", nextStep: "Wait for the quota to refill, raise the limit, or switch to another ready provider." };
  }
  if (status >= 500) {
    return { status: "unreachable", reason: `The provider returned HTTP ${status}.`, nextStep: "Try Test Connection again in a minute." };
  }
  if (status >= 400) {
    return { status: "unreachable", reason: `The provider returned HTTP ${status}.`, nextStep: "Check the key and the network, then Test Connection." };
  }
  return null;
}

async function pingApi(spec: typeof PROVIDERS[number], probe: Probe): Promise<{ status: ProviderStatus; reason: string; nextStep: string }> {
  const key = keyOf(spec, probe.env);
  if (!key.present || !key.name) {
    return { status: "missing", reason: `No ${spec.keyEnvs?.[0] ?? "API key"} is set.`, nextStep: `Set ${spec.keyEnvs?.[0]} or paste the key in Guild Setup.` };
  }
  const secret = probe.env[key.name] ?? "";
  try {
    let res: Response;
    if (spec.id === "anthropic-api") {
      res = await probe.fetch("https://api.anthropic.com/v1/models", {
        headers: { "x-api-key": secret, "anthropic-version": "2023-06-01" },
        signal: AbortSignal.timeout(8000),
      });
    } else if (spec.id === "gemini-api") {
      res = await probe.fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1`, {
        headers: { "x-goog-api-key": secret },
        signal: AbortSignal.timeout(8000),
      });
    } else {
      const base = spec.adapterConfig?.baseUrl ?? "https://api.openai.com/v1";
      res = await probe.fetch(`${base.replace(/\/$/, "")}/models`, {
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(8000),
      });
    }
    const text = await res.text();
    const bad = classifyHttp(res.status, text);
    if (bad) return bad;
    // A proxy can return a successful HTTP code with a sign-in page instead of models.
    const listing = JSON.parse(text);
    if (!res.ok || !Array.isArray(spec.id === "gemini-api" ? listing?.models : listing?.data)) {
      return { status: "unreachable", reason: "The last connection check did not succeed.", nextStep: "Check the network, then Test Connection." };
    }
    return { status: "ready", reason: "The key works. This check lists models and spends no tokens.", nextStep: "Recruit a hero on this connection." };
  } catch {
    // A server response or transport exception can echo credentials.
    return { status: "unreachable", reason: `Could not reach ${spec.label}.`, nextStep: "Check the network, then Test Connection." };
  }
}

// A rescan is local. Never turn an unsuccessful test back into a recommendation
// just because a key or local login exists. Persist only a status and random attempt ID
// per project and provider. No keys, fingerprints, URLs or replies go to disk.
const verified = new Map<string, string>();
function checkFile(probe: Probe, id: string): string | undefined {
  // Injected probes have no user profile unless explicitly provided.
  if (probe.env !== process.env && !probe.env.FCRPG_CONFIG) return;
  let folder: string;
  try { folder = realpathSync.native(probe.cwd); } catch { folder = resolve(probe.cwd); }
  const project = createHash("sha256").update(folder).digest("hex");
  return join(configDir(probe.env), "provider-checks", project, id);
}

function lastCheck(file: string | undefined): string {
  if (!file) return "";
  try { return readFileSync(file, "utf8") || "unreachable"; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "ENOENT" ? "" : "unreachable"; }
}

function recordCheck(file: string, value: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + "." + randomUUID();
  writeFileSync(temp, value, { mode: 0o600, flag: "wx" });
  try { renameWithRetry(temp, file); }
  catch (e) { rmSync(temp, { force: true }); throw e; }
}

// Only keep the comparison in memory. A restarted game should report an
// available key as untested rather than claiming it verified the current key.
function checkIdentity(attempt: string, secret: string): string {
  return createHash("sha256").update(attempt).update(secret).digest("hex");
}

function failedCheck(record: string): ProviderStatus | undefined {
  if (!record || /^ready [0-9a-f-]{36}$/.test(record)) return;
  if (record === "invalid-key" || record === "quota" || record === "needs-login") return record;
  return "unreachable"; // includes interrupted tests and unreadable records
}

function rejectedFallback(probe: Probe, api: string) {
  const status = failedCheck(lastCheck(checkFile(probe, api)));
  if (status) return { status, reason: "The last connection check did not succeed.", nextStep: "Use Test Connection to confirm the key." };
}

async function cliAuth(spec: typeof PROVIDERS[number], probe: Probe): Promise<{ status: ProviderStatus; reason: string; nextStep: string; signedIn?: boolean }> {
  const login = spec.login ? commandFor(spec.login, probe.platform) : spec.label;
  if (spec.id === "claude-code") {
    const r = await probe.run("claude", ["auth", "status"], 8000);
    const text = `${r.stdout}\n${r.stderr}`;
    if (r.code === 0) {
      try {
        const j = JSON.parse(r.stdout) as { authMethod?: string };
        if (j.authMethod && j.authMethod !== "none") {
          return { status: "ready", signedIn: true, reason: "Claude Code is installed and signed in.", nextStep: "Recruit a Claude Code hero." };
        }
      } catch { /* older CLIs print text */ }
      if (/logged in|signed in|claude\.ai|api_key|oauth/i.test(text) && !/not logged|authMethod.: .none/i.test(text)) {
        return { status: "ready", signedIn: true, reason: "Claude Code is installed and signed in.", nextStep: "Recruit a Claude Code hero." };
      }
    }
    if (/quota|rate limit|usage limit/i.test(text)) {
      return { status: "quota", reason: "Claude Code hit a usage limit.", nextStep: "Wait for the subscription quota to refill, then try again." };
    }
    return { status: "needs-login", reason: "Claude Code is installed but not signed in.", nextStep: `Run: ${login}` };
  }
  if (spec.id === "codex") {
    const r = await probe.run("codex", ["login", "status"], 8000);
    const text = `${r.stdout}\n${r.stderr}`;
    if (/quota|rate limit|usage limit|429|too many requests/i.test(text)) {
      return { status: "quota", reason: "Codex hit a usage limit.", nextStep: "Wait for the Codex quota to refill, then run fcrpg test codex." };
    }
    if (r.code === 0 && !/not logged in/i.test(text)) {
      return { status: "ready", signedIn: true, reason: "Codex is installed and signed in.", nextStep: "Recruit a Codex hero." };
    }
    if (probe.env.CODEX_API_KEY || probe.env.OPENAI_API_KEY) {
      const failure = !probe.env.CODEX_API_KEY && rejectedFallback(probe, "openai-api");
      if (failure) return failure;
      return { status: "ready", reason: "Codex is installed and an API key is set. The key value is never shown.", nextStep: "Recruit a Codex hero." };
    }
    return {
      status: "needs-login",
      reason: "Codex is installed but not signed in.",
      nextStep: `Run: ${login}. Or set CODEX_API_KEY (or OPENAI_API_KEY) for API billing. Then: fcrpg test codex`,
    };
  }
  // Gemini CLI: no dedicated status command. A saved Google login or an API key counts.
  if (geminiCliAuthed(probe)) {
    if (probe.env.GEMINI_API_KEY || probe.env.GOOGLE_API_KEY || probe.env.GOOGLE_GENAI_API_KEY) {
      const failure = rejectedFallback(probe, "gemini-api");
      if (failure) return failure;
    }
    return { status: "ready", reason: "Gemini CLI is installed and a login or API key is present.", nextStep: "Recruit a Gemini CLI hero." };
  }
  return {
    status: "needs-login",
    reason: "Gemini CLI is installed but not signed in.",
    nextStep: "Run `gemini` and sign in with Google, or set GEMINI_API_KEY (or GOOGLE_API_KEY). Then: fcrpg test gemini-cli",
  };
}

function cardOf(spec: typeof PROVIDERS[number], status: ProviderStatus, reason: string, nextStep: string, keyPresent: boolean, probe: Probe): ProviderCard {
  const commands = status === "needs-login" && spec.login ? spec.login : spec.commands;
  return {
    id: spec.id, adapter: spec.adapter, kind: spec.kind, label: spec.label, company: spec.company, billing: spec.billing,
    status, reason: redact(reason), nextStep: redact(nextStep), commands, keyEnv: spec.keyEnvs?.[0], keyPresent,
    model: spec.model, adapterConfig: spec.adapterConfig ? { ...spec.adapterConfig, ...(keyOf(spec, probe.env).name ? { keyEnv: keyOf(spec, probe.env).name! } : {}) } : undefined,
  };
}

async function inspect(spec: typeof PROVIDERS[number], probe: Probe, live: boolean): Promise<ProviderCard> {
  if (spec.kind === "cli") {
    // Claim explicit checks before the first await. A slow PATH or login
    // probe must not let an older request overwrite a newer version result.
    const file = live ? checkFile(probe, spec.id) : undefined;
    const attempt = file ? randomUUID() : undefined;
    const prior = failedCheck(lastCheck(file));
    if (file && attempt) recordCheck(file, attempt);
    function checked(card: ProviderCard, waitingForSetup = false) {
      if (!file) return card;
      if (lastCheck(file) !== attempt) return inspect(spec, probe, false);
      if (waitingForSetup) {
        // Ordinary setup can install or sign in without a version check.
        // Keep any earlier failure until the player successfully retries.
        if (prior) recordCheck(file, prior);
        else rmSync(file, { force: true });
      } else {
        recordCheck(file, card.status === "ready" ? "ready " + attempt : card.status);
      }
      return card;
    }
    const path = spec.bin ? await probe.findProgram(spec.bin) : null;
    if (!path) {
      const extra = spec.id === "codex" ? " Then run `codex login`, or set CODEX_API_KEY."
        : spec.id === "gemini-cli" ? " Then run `gemini` and sign in, or set GEMINI_API_KEY."
        : spec.id === "claude-code" ? " Then run `claude auth login`."
        : "";
      return checked(cardOf(spec, "missing", `${spec.label} is not on PATH.`, `Install it: ${commandFor(spec.commands, probe.platform)}.${extra}`, false, probe), true);
    }
    const auth = await cliAuth(spec, probe);
    if (!live || auth.status !== "ready") {
      // Local discovery can diagnose a missing login, but it doesn't test the
      // executable. Only an explicit successful check clears a failed one.
      if (auth.status === "ready") {
        const failure = failedCheck(lastCheck(checkFile(probe, spec.id)));
        if (failure) return cardOf(spec, failure, "The last connection check did not succeed.", "Run Test Connection again.", false, probe);
      }
      return checked({ ...cardOf(spec, auth.status, auth.reason, auth.nextStep, false, probe), signedIn: auth.signedIn }, auth.status === "needs-login");
    }
    const ver = await probe.run(spec.bin!, ["--version"], 8000);
    const verText = `${ver.stdout}\n${ver.stderr}`;
    if (/quota|rate limit|usage limit|429|too many requests/i.test(verText)) {
      return checked(cardOf(spec, "quota", `${spec.label} hit a usage limit.`, "Wait for the quota to refill, then Test Connection.", false, probe));
    }
    if (/not logged in|not signed in|unauthenticated|please log ?in|login required/i.test(verText)) {
      const login = spec.login ? commandFor(spec.login, probe.platform) : spec.label;
      return checked(cardOf(spec, "needs-login", `${spec.label} is installed but not signed in.`, `Run: ${login}`, false, probe));
    }
    if (ver.code !== 0) {
      return checked(cardOf(spec, "unreachable", `${spec.label} is installed but did not answer --version.`, "Reinstall the CLI, then Test Connection.", false, probe));
    }
    return checked({ ...cardOf(spec, "ready", `${auth.reason} Version check passed; no model tokens were used.`, auth.nextStep, false, probe), signedIn: auth.signedIn });
  }
  const key = keyOf(spec, probe.env);
  if (!key.present) {
    return cardOf(spec, "missing", `No ${spec.keyEnvs?.[0]} is set.`, `Export it, or paste the key in Guild Setup. ${commandFor(spec.commands, probe.platform)}`, false, probe);
  }
  const file = checkFile(probe, spec.id);
  const secret = probe.env[key.name!]!;
  if (!live) {
    const record = lastCheck(file);
    const failure = failedCheck(record);
    if (failure) {
      const reason = failure === "invalid-key" ? "The key was rejected." : failure === "quota"
        ? "The provider says the quota or rate limit is used up." : "The last connection check did not succeed.";
      return cardOf(spec, failure, reason, "Use Test Connection to confirm the key.", true, probe);
    }
    if (file && record && verified.get(file) === checkIdentity(record, secret)) {
      return { ...cardOf(spec, "ready", "The key works. This check lists models and spends no tokens.",
        "Recruit a hero on this connection.", true, probe), keyChecked: true };
    }
    return cardOf(spec, "ready", `${key.name} is set. Test Connection verifies it without spending tokens.`, "Use Test Connection to confirm the key.", true, probe);
  }
  const attempt = randomUUID();
  if (file) recordCheck(file, attempt);
  const ping = await pingApi(spec, probe);
  if (file) {
    // A later attempt or a key replacement supersedes this response.
    if (lastCheck(file) !== attempt || keyOf(spec, probe.env).name !== key.name || probe.env[key.name!] !== secret) {
      return inspect(spec, probe, false);
    }
    const result = ping.status === "ready" ? "ready " + attempt : ping.status;
    recordCheck(file, result);
    if (ping.status === "ready") verified.set(file, checkIdentity(result, secret));
    else verified.delete(file);
  }
  return { ...cardOf(spec, ping.status, ping.reason, ping.nextStep, true, probe), keyChecked: ping.status === "ready" };
}

export async function discoverProviders(opts: DiscoverOpts = {}): Promise<ProviderCard[]> {
  const projectDir = opts.projectDir ?? process.cwd();
  if (!opts.probe) loadSecrets(projectDir);
  const probe = opts.probe ?? defaultProbe(projectDir);
  const live = !!opts.live;
  const cards: ProviderCard[] = [];
  for (const spec of PROVIDERS) cards.push(await inspect(spec, probe, live));
  return cards;
}

/** Keep connection identity separate from the adapter. Several catalog
 * entries use the same transport. The browser receives no settings. */
export function tavernChoices(cards: ProviderCard[]) {
  return [...cards.map(({ id, label, adapter, status }) => ({
    id, label, adapter, status, mode: capabilities({ adapter, tier: 0 }).mode,
  })), { id: "mock", label: "", adapter: "mock", status: "ready", mode: "practice" }];
}

export async function tavernRecruit(id: string, opts: DiscoverOpts = {}): Promise<Pick<Character, "adapter" | "model" | "adapterConfig">> {
  if (id === "mock") return { adapter: "mock" };
  const spec = PROVIDERS.find((p) => p.id === id);
  if (!spec) throw new Error("Unknown AI connection.");
  if (!opts.probe) loadSecrets(opts.projectDir ?? process.cwd());
  const card = await inspect(spec, opts.probe ?? defaultProbe(opts.projectDir), false);
  if (card.status !== "ready") throw new Error("This connection is unavailable. Check Guild Setup.");
  if (card.kind === "cli") return { adapter: card.adapter };
  return { adapter: card.adapter, model: card.model, adapterConfig: { ...card.adapterConfig, billing: "api" } };
}

/** Only display a catalog name for the exact route. A custom endpoint
 * cannot be identified by its key name or by a substring in its URL. */
export function connectionId(c: Character): string {
  if (c.adapter !== "openai-compatible") return c.adapter;
  const base = (c.adapterConfig?.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
  return PROVIDERS.find((p) => p.adapter === c.adapter &&
    (p.adapterConfig?.baseUrl ?? "https://api.openai.com/v1") === base)?.id ?? "custom";
}

export async function testProvider(id: string, opts: DiscoverOpts = {}): Promise<ProviderCard> {
  const projectDir = opts.projectDir ?? process.cwd();
  if (!opts.probe) loadSecrets(projectDir);
  const probe = opts.probe ?? defaultProbe(projectDir);
  const spec = PROVIDERS.find((p) => p.id === id || p.adapter === id);
  if (!spec) throw new Error(`Unknown provider ${id}.`);
  return inspect(spec, probe, true);
}

const STARTER_NAMES = ["Aria", "Mira", "Cass", "Rook", "Bram"];
const STARTER_JOBS: JobLine[] = ["fighter", "mage", "cleric", "thief", "bard"];

// The four familiar demo heroes, then four extra volunteers. Choosing a
// volunteer uses the same Tavern recruitment as a custom practice hero.
export const PRACTICE_HEROES = [
  { name: "Aria", job: "fighter", race: "human", build: "feminine", starter: true },
  { name: "Rook", job: "thief", race: "beastkin", build: "masculine", starter: true },
  { name: "Mira", job: "mage", race: "elf", build: "feminine", starter: true },
  { name: "Cass", job: "cleric", race: "fae", build: "feminine", starter: true },
  { name: "Lute", job: "bard", race: "dwarf", build: "masculine", starter: false },
  { name: "Kest", job: "fighter", race: "lizardfolk", build: "feminine", starter: false },
  { name: "Ember", job: "mage", race: "demonkin", build: "masculine", starter: false },
  { name: "Pip", job: "cleric", race: "automaton", build: "masculine", starter: false },
] as const;

function billingWhy(card: ProviderCard): string {
  return card.billing === "subscription"
    ? `${card.label} uses subscription quota (MP), not Gold.`
    : `${card.label} is pay-as-you-go and spends Gold.`;
}

function jobWhy(job: JobLine, card: ProviderCard): string {
  const role = job === "fighter" ? "Fighters change files, so a coding CLI is the best fit"
    : job === "mage" ? "Mages plan and research"
    : job === "cleric" ? "Clerics review and test, and a second AI company makes judging fair"
    : job === "thief" ? "Thieves scout and debug"
    : "Bards write docs";
  return `${role}. ${billingWhy(card)}`;
}

/** Propose a balanced starter party from whichever providers are Ready. */
export function proposeStarterParty(cards: ProviderCard[]): StarterPlan {
  const ready = cards.filter((c) => c.status === "ready");
  if (!ready.length) {
    return {
      heroes: [
        { name: "Aria", job: "fighter", adapter: "mock", billing: "subscription", why: "Practice Mode: simulated heroes, no CLI or key required." },
        { name: "Rook", job: "thief", adapter: "mock", billing: "subscription", why: "Practice Mode lets you walk Guild Town and fight demo quests." },
        { name: "Mira", job: "mage", adapter: "mock", billing: "subscription", why: "Simulated heroes spend no Gold and no MP." },
        { name: "Cass", job: "cleric", adapter: "mock", billing: "subscription", why: "Use Practice Mode now, then wire a real provider when you are ready." },
      ],
      practice: true,
      notes: [
        "No CLI or API is ready yet, so nobody hits a dead end: start in Practice / Demo Mode.",
        "Install a coding CLI or paste an API key, then run Guild Setup again.",
      ],
    };
  }

  const cliReady = ready.filter((c) => c.kind === "cli");
  const apiReady = ready.filter((c) => c.kind === "api");
  const pool = [...cliReady, ...apiReady];
  const used = new Set<string>();
  const companies = new Set<string>();
  const pick = (preferCli: boolean, needNewCompany: boolean): ProviderCard | undefined => {
    const unused = pool.filter((c) => !used.has(c.id));
    const ranked = unused.length ? unused : pool;
    const freshCompany = ranked.filter((c) => !companies.has(c.company));
    const cliFirst = (list: ProviderCard[]) => preferCli ? [...list.filter((c) => c.kind === "cli"), ...list.filter((c) => c.kind === "api")] : list;
    const choice = (needNewCompany && freshCompany.length ? cliFirst(freshCompany) : cliFirst(ranked))[0]
      ?? pool[0];
    if (!choice) return undefined;
    used.add(choice.id);
    companies.add(choice.company);
    return choice;
  };

  const heroes: StarterHero[] = [];
  const notes: string[] = [];
  const count = Math.min(5, Math.max(ready.length >= 3 ? 4 : ready.length === 2 ? 3 : 2, 2));
  for (let i = 0; i < count; i++) {
    const job = STARTER_JOBS[i];
    const preferCli = job === "fighter" || job === "thief";
    const card = pick(preferCli, companies.size < 3);
    if (!card) break;
    const hero: StarterHero = {
      name: STARTER_NAMES[i], job, adapter: card.adapter, billing: card.billing, why: `${card.label}: ${jobWhy(job, card)}`,
      model: card.model, adapterConfig: card.adapterConfig,
    };
    if (card.billing === "subscription") hero.mp = { max: 200, current: 200, refillHours: 5 };
    if (card.billing === "api") hero.adapterConfig = { ...(hero.adapterConfig ?? {}), billing: "api" };
    heroes.push(hero);
  }

  const uniqueCompanies = new Set(heroes.map((h) => PROVIDERS.find((p) => p.adapter === h.adapter && (!h.adapterConfig?.keyEnv || p.keyEnvs?.includes(h.adapterConfig.keyEnv)))?.company ?? h.adapter));
  if (uniqueCompanies.size >= 2) notes.push("Heroes come from more than one AI company, so the Council and Pincer can compare independent work.");
  else notes.push("Only one AI company is ready, so judging is less independent. Wiring a second provider later will help.");
  if (cliReady.length) notes.push("CLI heroes spend MP (subscription quota). API heroes spend Gold.");
  else notes.push("Only APIs are ready. API heroes can plan and review; they cannot change files yet. Practice Mode or a coding CLI covers building.");
  return { heroes, practice: false, notes };
}

function starterExtra(h: StarterHero): Partial<Character> {
  const extra: Partial<Character> = {};
  if (h.model) extra.model = h.model;
  if (h.adapterConfig) extra.adapterConfig = h.adapterConfig;
  if (h.mp) extra.mp = { ...h.mp, lastRefill: new Date().toISOString() };
  if (h.adapter === "mock") {
    extra.adapterConfig = { skill: "0.9", seed: "setup", pace: "700" };
    const preset = PRACTICE_HEROES.find((p) => p.name === h.name && p.job === h.job);
    if (preset) extra.look = { race: preset.race, build: preset.build };
  } else if (h.billing === "api") extra.adapterConfig = { ...(extra.adapterConfig ?? {}), billing: "api" };
  return extra;
}

export function applyStarterParty(world: World, plan: StarterPlan): Character[] {
  // A demo guild stays simulated even if Setup discovers a connected tool.
  if (world.practice && plan.heroes.some(h => h.adapter !== "mock")) return [];
  const joined: Character[] = [];
  for (const h of plan.heroes) {
    const existing = world.party.find((c) => c.id === h.name.toLowerCase() || c.name.toLowerCase() === h.name.toLowerCase());
    if (existing) {
      // Practice Mode heroes keep their names; upgrade them when a real provider is ready.
      if (existing.adapter === "mock" && h.adapter !== "mock") {
        existing.adapter = h.adapter;
        existing.job = h.job;
        if (h.model) existing.model = h.model; else delete existing.model;
        const extra = starterExtra(h);
        if (extra.adapterConfig) existing.adapterConfig = extra.adapterConfig; else delete existing.adapterConfig;
        if (extra.mp) existing.mp = extra.mp; else delete existing.mp;
        joined.push(existing);
      }
      continue;
    }
    joined.push(recruit(world, h.name, h.adapter, h.job, starterExtra(h)));
  }
  return joined;
}

/** Fast preflight: missing CLI, missing login, or missing key. No live spend. */
export async function preflightHero(c: Character, opts: DiscoverOpts = {}): Promise<string | null> {
  if (c.adapter === "mock") return null;
  if (c.adapter === "shell") {
    if (!c.adapterConfig?.command) return `${c.name} is a shell hero with no command. Recruit again with --cmd.`;
    return null;
  }
  const id = connectionId(c);
  if (c.adapter === "openai-compatible" && id !== "custom" && id !== "openai-api" && !c.adapterConfig?.keyEnv)
    return "This connection is unavailable. Check Guild Setup.";
  if (c.adapter === "openai-compatible" && (id === "custom" || c.adapterConfig?.keyEnv)) {
    const projectDir = opts.projectDir ?? process.cwd();
    if (!opts.probe) loadSecrets(projectDir);
    const env = opts.probe?.env ?? process.env;
    const keyEnv = c.adapterConfig?.keyEnv;
    if (keyEnv && !env[keyEnv]) {
      return `${c.name} cannot fight: ${keyEnv} is not set. Next: export ${keyEnv}, or paste that key, then try again.`;
    }
    if (id !== "custom" && keyEnv && PROVIDERS.some(p => p.id === id && p.keyEnvs?.includes(keyEnv))
        && rejectedFallback(opts.probe ?? defaultProbe(projectDir), id)) {
      return "This connection is unavailable. Check Guild Setup.";
    }
    return null;
  }
  const spec = PROVIDERS.find((p) => p.id === id && p.adapter === c.adapter);
  if (!spec) return "Unknown AI connection.";
  if (!opts.probe) loadSecrets(opts.projectDir ?? process.cwd());
  const card = await inspect(spec, opts.probe ?? defaultProbe(opts.projectDir), false);
  if (card.status === "ready") return null;
  return `${c.name} cannot fight: ${card.label} is ${statusWords(card.status)}. ${card.reason} Next: ${card.nextStep}`;
}

export async function preflightParty(party: Character[], opts: DiscoverOpts = {}): Promise<string | null> {
  for (const c of party) {
    const msg = await preflightHero(c, opts);
    if (msg) return msg;
  }
  return null;
}

export function statusWords(status: ProviderStatus): string {
  return status === "ready" ? "Ready"
    : status === "needs-login" ? "Installed, needs login"
    : status === "missing" ? "Missing CLI / No key"
    : status === "quota" ? "Quota / rate limit"
    : status === "invalid-key" ? "Invalid key"
    : "Unreachable";
}

export function formatDoctor(cards: ProviderCard[], platform: NodeJS.Platform = process.platform): string[] {
  const lines: string[] = [];
  for (const c of cards) {
    lines.push(`${c.label.padEnd(16)} ${statusWords(c.status)}`);
    lines.push(`  ${c.reason}`);
    if (c.status !== "ready") lines.push(`  Next: ${c.nextStep}`);
    if (c.status === "missing" || c.status === "needs-login") {
      lines.push(`  macOS:   ${c.commands.darwin}`);
      lines.push(`  Linux:   ${c.commands.linux}`);
      lines.push(`  Windows: ${c.commands.win32}`);
      if (c.id === "codex") lines.push("  API key fallback: set CODEX_API_KEY or OPENAI_API_KEY (the value is never printed).");
      if (c.id === "gemini-cli") lines.push("  API key fallback: set GEMINI_API_KEY or GOOGLE_API_KEY (the value is never printed).");
      void platform;
    }
    if (c.status === "quota") {
      lines.push("  Wait for the quota to refill, then run fcrpg test again. No key value is shown.");
    }
  }
  return lines;
}

/** Snapshot-safe: yes/no only, never keys. Ready adapters plus mock. */
export function connectionsFrom(cards: ProviderCard[]): Record<string, boolean> {
  const have: Record<string, boolean> = { mock: true, shell: true };
  for (const c of cards) {
    if (c.status === "ready") have[c.adapter] = true;
    else if (have[c.adapter] === undefined) have[c.adapter] = false;
  }
  return have;
}
