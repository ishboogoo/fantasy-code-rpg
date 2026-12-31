import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import {
  applyStarterParty, commandFor, connectionsFrom, discoverProviders, ensureSecretsIgnored, formatDoctor, loadSecrets,
  preflightHero, proposeStarterParty, PROVIDERS, redact, saveSecret, tavernRecruit, testProvider, type Probe, type ProviderCard,
} from "../src/providers.ts";
import type { Character, World } from "../src/types.ts";

function probe(over: Partial<Probe> & { bins?: Record<string, string | null>; runs?: Record<string, { code: number; stdout: string; stderr: string }>; env?: NodeJS.ProcessEnv; files?: string[] } = {}): Probe {
  const bins = over.bins ?? {};
  const runs = over.runs ?? {};
  const files = new Set(over.files ?? []);
  return {
    findProgram: async (name) => (name in bins ? bins[name] : null),
    run: async (cmd, args) => runs[`${cmd} ${args.join(" ")}`] ?? { code: 1, stdout: "", stderr: "no" },
    env: over.env ?? {},
    home: over.home ?? "/tmp/nobody",
    fetch: over.fetch ?? (async () => new Response("{}", { status: 500 })),
    platform: over.platform ?? "linux",
    exists: (p) => files.has(p),
    cwd: over.cwd ?? "/tmp",
  };
}

function card(over: Partial<ProviderCard>): ProviderCard {
  return {
    id: "claude-code", adapter: "claude-code", kind: "cli", label: "Claude Code", company: "anthropic", billing: "subscription",
    status: "ready", reason: "ok", nextStep: "go", commands: { darwin: "a", win32: "b", linux: "c" }, keyPresent: false, ...over,
  };
}

test("OS commands cover macOS, Linux and Windows PowerShell", () => {
  const claude = PROVIDERS.find((p) => p.id === "claude-code")!;
  assert.match(claude.commands.darwin, /claude\.ai\/install\.sh/);
  assert.match(claude.commands.linux, /claude\.ai\/install\.sh/);
  assert.match(claude.commands.win32, /install\.ps1/);
  const key = PROVIDERS.find((p) => p.id === "anthropic-api")!;
  assert.match(key.commands.darwin, /^export ANTHROPIC_API_KEY=/);
  assert.match(key.commands.win32, /^\$env:ANTHROPIC_API_KEY=/);
  assert.equal(commandFor(claude.commands, "win32"), claude.commands.win32);
  assert.equal(commandFor(claude.commands, "darwin"), claude.commands.darwin);
});

test("discovery distinguishes missing, needs-login and ready without printing secrets", async () => {
  const missing = await discoverProviders({ probe: probe({ bins: { claude: null, codex: null, gemini: null } }) });
  assert.equal(missing.find((c) => c.id === "claude-code")?.status, "missing");
  assert.equal(missing.find((c) => c.id === "anthropic-api")?.status, "missing");

  const needs = await discoverProviders({
    probe: probe({
      bins: { claude: "/bin/claude", codex: "/bin/codex", gemini: "/bin/gemini" },
      runs: {
        "claude auth status": { code: 1, stdout: '{"authMethod":"none"}', stderr: "" },
        "codex login status": { code: 1, stdout: "Not logged in", stderr: "" },
      },
    }),
  });
  assert.equal(needs.find((c) => c.id === "claude-code")?.status, "needs-login");
  assert.equal(needs.find((c) => c.id === "codex")?.status, "needs-login");
  assert.equal(needs.find((c) => c.id === "gemini-cli")?.status, "needs-login");

  const ready = await discoverProviders({
    probe: probe({
      bins: { claude: "/bin/claude", codex: "/bin/codex", gemini: "/bin/gemini" },
      env: { ANTHROPIC_API_KEY: "sk-ant-secret-value-do-not-leak", GEMINI_API_KEY: "AIzaSecretGeminiKey999" },
      runs: {
        "claude auth status": { code: 0, stdout: '{"authMethod":"claude.ai"}', stderr: "" },
        "codex login status": { code: 0, stdout: "Logged in using ChatGPT", stderr: "" },
      },
    }),
  });
  assert.equal(ready.find((c) => c.id === "claude-code")?.status, "ready");
  assert.equal(ready.find((c) => c.id === "codex")?.status, "ready");
  assert.equal(ready.find((c) => c.id === "gemini-cli")?.status, "ready");
  assert.equal(ready.find((c) => c.id === "anthropic-api")?.status, "ready");
  const dumped = JSON.stringify(ready);
  assert.doesNotMatch(dumped, /sk-ant-secret-value-do-not-leak|AIzaSecretGeminiKey999/);
  assert.equal(ready.find((c) => c.id === "anthropic-api")?.keyPresent, true);
});

test("live API checks classify invalid keys, quota and unreachable hosts", async () => {
  const env = { ANTHROPIC_API_KEY: "sk-ant-secret-value-do-not-leak" };
  const invalid = await testProvider("anthropic-api", {
    probe: probe({ env, fetch: async () => new Response(JSON.stringify({ error: { message: "invalid api key" } }), { status: 401 }) }),
  });
  assert.equal(invalid.status, "invalid-key");
  assert.doesNotMatch(JSON.stringify(invalid), /sk-ant-secret/);

  const quota = await testProvider("anthropic-api", {
    probe: probe({ env, fetch: async () => new Response("rate limit exceeded", { status: 429 }) }),
  });
  assert.equal(quota.status, "quota");

  const down = await testProvider("anthropic-api", {
    probe: probe({ env, fetch: async () => { throw new Error("fetch failed"); } }),
  });
  assert.equal(down.status, "unreachable");

  const ok = await testProvider("anthropic-api", {
    probe: probe({ env, fetch: async () => new Response(JSON.stringify({ data: [] }), { status: 200 }) }),
  });
  assert.equal(ok.status, "ready");
  assert.match(ok.reason, /no tokens|spends no tokens/i);
});

test("starter party prefers cross-company CLIs and explains MP vs Gold", () => {
  const plan = proposeStarterParty([
    card({ id: "claude-code", adapter: "claude-code", company: "anthropic", kind: "cli", billing: "subscription", label: "Claude Code" }),
    card({ id: "codex", adapter: "codex", company: "openai", kind: "cli", billing: "subscription", label: "Codex CLI" }),
    card({ id: "gemini-cli", adapter: "gemini-cli", company: "google", kind: "cli", billing: "subscription", label: "Gemini CLI" }),
  ]);
  assert.equal(plan.practice, false);
  assert.ok(plan.heroes.length >= 3);
  const companies = new Set(plan.heroes.map((h) => h.adapter));
  assert.ok(companies.size >= 2, "cross-company diversity");
  assert.ok(plan.heroes.some((h) => h.job === "fighter"));
  assert.ok(plan.heroes.some((h) => h.job === "cleric"));
  assert.ok(plan.heroes.every((h) => /MP|Gold|subscription|pay-as-you-go/.test(h.why)));
  assert.ok(plan.notes.some((n) => /Council|Pincer|company/.test(n)));
});

test("failed CLI tests persist across scans and block recruitment and preflight until a successful recheck", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "sp-cli-check-"));
  const env = { FCRPG_CONFIG: join(cwd, "profile") };
  const ok = { code: 0, stdout: "Logged in", stderr: "" };
  const runs = { "codex login status": ok, "codex --version": ok };
  const fresh = (dir = cwd) => probe({ env, cwd: dir, bins: { codex: "codex" }, runs });
  const hero: Character = { id: "aria", name: "Aria", adapter: "codex", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" };
  const status = async (p = fresh()) => (await discoverProviders({ probe: p })).find(c => c.id === "codex")!.status;
  runs["codex login status"] = { code: 1, stdout: "", stderr: "Not logged in" };
  assert.equal(await status(), "needs-login");
  assert.equal((await testProvider("codex", { probe: fresh() })).status, "needs-login");
  runs["codex login status"] = ok;
  assert.equal(await status(), "ready", "ordinary discovery must not record failed tests");
  for (const [code, stderr, expected] of [[1, "private example", "unreachable"], [127, "", "unreachable"], [1, "quota", "quota"]] as const) {
    runs["codex --version"] = { code, stdout: "", stderr };
    const card = await testProvider("codex", { probe: fresh() });
    assert.equal(card.status, expected);
    assert.doesNotMatch(JSON.stringify(card), /private example/);
    runs["codex --version"] = ok;
    assert.equal(await status(), expected);
    assert.equal(proposeStarterParty(await discoverProviders({ probe: fresh() })).practice, true);
    await assert.rejects(tavernRecruit("codex", { probe: fresh() }), /unavailable/);
    assert.match(String(await preflightHero(hero, { probe: fresh() })), /cannot fight/);
    assert.equal(await status(fresh(join(cwd, "sibling"))), "ready");
    assert.equal((await testProvider("codex", { probe: fresh() })).status, "ready");
    assert.equal(await status(), "ready");
    assert.equal(await preflightHero(hero, { probe: fresh() }), null);
  }
});

test("a slow CLI failure cannot replace a newer successful test", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "sp-late-cli-"));
  const env = { FCRPG_CONFIG: join(cwd, "profile") };
  const ok = { code: 0, stdout: "Logged in", stderr: "" };
  const current = probe({ env, cwd, bins: { codex: "codex" }, runs: { "codex login status": ok, "codex --version": ok } });
  let release!: (result: typeof ok) => void, running!: () => void;
  const pending = new Promise<typeof ok>(resolve => { release = resolve; });
  const started = new Promise<void>(resolve => { running = resolve; });
  const older: Probe = { ...current, run: async (_, args) => {
    if (args[0] !== "--version") return ok;
    running();
    return pending;
  } };
  const slow = testProvider("codex", { probe: older });
  await started;
  assert.equal((await testProvider("codex", { probe: current })).status, "ready");
  release({ code: 1, stdout: "", stderr: "failed" });
  assert.equal((await slow).status, "ready");
  assert.equal((await tavernRecruit("codex", { probe: current })).adapter, "codex");
  // Even if both login checks start together, only the newest test counts.
  const fails: Probe = { ...current, run: async (_, args) => args[0] === "--version" ? { ...ok, code: 127 } : ok };
  await Promise.all([testProvider("codex", { probe: fails }), testProvider("codex", { probe: current })]);
  assert.equal((await tavernRecruit("codex", { probe: current })).adapter, "codex");
});

test("API failures survive local discovery, block fallback recruitment and require a successful retest", async () => {
  const root = mkdtempSync(join(tmpdir(), "sp-health-"));
  const env = { FCRPG_CONFIG: join(root, "profile"), OPENAI_API_KEY: "offline-sample" };
  let calls = 0, status = 401;
  const p = probe({ env, cwd: join(root, "first"), bins: { codex: "codex" },
    fetch: async () => { calls++; return new Response(status === 200 ? '{"data":[]}' : "offline-sample", { status }); } });
  const first = await testProvider("openai-api", { probe: p });
  assert.equal(first.status, "invalid-key");
  // A fresh probe has no in-memory cache and must still see the failed test.
  const resumed = probe({ env: { ...env }, cwd: p.cwd, bins: { codex: "codex" } });
  const local = await discoverProviders({ probe: resumed });
  assert.equal(local.find(c => c.id === "openai-api")!.status, "invalid-key");
  assert.equal(proposeStarterParty(local).practice, true, "no implicit Codex fallback using a rejected key");
  assert.doesNotMatch(JSON.stringify(local), /offline-sample/);
  await assert.rejects(tavernRecruit("openai-api", { probe: resumed }), /unavailable/);
  assert.equal(calls, 1);
  const sibling = probe({ env, cwd: join(root, "second") });
  assert.equal(proposeStarterParty(await discoverProviders({ probe: sibling })).practice, false);
  env.OPENAI_API_KEY = "replacement";
  assert.equal(proposeStarterParty(await discoverProviders({ probe: p })).practice, true);
  status = 429;
  await testProvider("openai-api", { probe: p });
  assert.equal((await discoverProviders({ probe: p })).find(c => c.id === "openai-api")?.status, "quota");
  status = 200;
  await testProvider("openai-api", { probe: p });
  const after = await discoverProviders({ probe: p });
  assert.equal(after.find(c => c.id === "openai-api")!.keyChecked, true);
  assert.equal(proposeStarterParty(after).practice, false);
  env.OPENAI_API_KEY = "another";
  assert.ok(!(await discoverProviders({ probe: p })).find(c => c.id === "openai-api")!.keyChecked);
  assert.equal(calls, 3);
});

test("a late success cannot hide a newer failure or disclose an upstream message", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "sp-late-check-"));
  const env = { FCRPG_CONFIG: join(cwd, "profile"), ANTHROPIC_API_KEY: "old" };
  let release!: (response: Response) => void;
  const hold = new Promise<Response>(done => { release = done; });
  const old = testProvider("anthropic-api", { probe: probe({ env, cwd, fetch: () => hold }) });
  env.ANTHROPIC_API_KEY = "new";
  const newer = probe({ env, cwd, fetch: async () => new Response("sensitive-content", { status: 400 }) });
  const current = await testProvider("anthropic-api", { probe: newer });
  assert.equal(current.status, "unreachable");
  assert.doesNotMatch(JSON.stringify(current), /sensitive-content/);
  release(new Response('{"data":[]}', { status: 200 }));
  assert.equal((await old).status, "unreachable");
  assert.equal(proposeStarterParty(await discoverProviders({ probe: newer })).practice, true);
  const proxy = probe({ env, cwd, fetch: async () => new Response("<html>Sign in</html>", { status: 200 }) });
  assert.equal((await testProvider("anthropic-api", { probe: proxy })).status, "unreachable");
  assert.equal(proposeStarterParty(await discoverProviders({ probe: proxy })).practice, true);
});

test("zero ready providers proposes Practice Mode instead of a dead end", () => {
  const plan = proposeStarterParty([
    card({ status: "missing" }),
    card({ id: "openai-api", adapter: "openai-compatible", kind: "api", billing: "api", status: "missing", company: "openai", label: "OpenAI API" }),
  ]);
  assert.equal(plan.practice, true);
  assert.ok(plan.heroes.every((h) => h.adapter === "mock"));
  assert.ok(plan.notes.some((n) => /Practice/.test(n)));
});

test("applying a starter party recruits named heroes once", () => {
  const world: World = { version: 1, party: [], enemies: [], treasury: { gold: 5, spent: 0 }, battles: [] };
  const plan = proposeStarterParty([]);
  const first = applyStarterParty(world, plan);
  assert.ok(first.length >= 3);
  assert.equal(applyStarterParty(world, plan).length, 0);
});

test("local secrets load from .fcrpg and .env, and saving never echoes the key", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-sec-"));
  const store = new Store(dir);
  store.init();
  writeFileSync(join(dir, ".env"), "OPENAI_API_KEY=from-dotenv\n");
  const env: NodeJS.ProcessEnv = {};
  loadSecrets(dir, env);
  assert.equal(env.OPENAI_API_KEY, "from-dotenv");
  saveSecret(store, "ANTHROPIC_API_KEY", "sk-ant-local-secret", env);
  assert.equal(env.ANTHROPIC_API_KEY, "sk-ant-local-secret");
  const saved = readFileSync(join(dir, ".fcrpg", "secrets.env"), "utf8");
  assert.match(saved, /ANTHROPIC_API_KEY=/);
  const again: NodeJS.ProcessEnv = {};
  loadSecrets(dir, again);
  assert.equal(again.ANTHROPIC_API_KEY, "sk-ant-local-secret");
});

test("preflight names the missing login instead of a stack trace", async () => {
  const hero: Character = { id: "aria", name: "Aria", adapter: "claude-code", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" };
  const msg = await preflightHero(hero, {
    probe: probe({
      bins: { claude: "/bin/claude" },
      runs: { "claude auth status": { code: 1, stdout: '{"authMethod":"none"}', stderr: "" } },
    }),
  });
  assert.match(String(msg), /Aria cannot fight/);
  assert.match(String(msg), /needs login|not signed in/);
  assert.match(String(msg), /claude auth login/);
  const mock: Character = { ...hero, adapter: "mock" };
  assert.equal(await preflightHero(mock, { probe: probe() }), null);
});

test("saving a key writes .fcrpg/.gitignore so Git does not list secrets.env", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-sec-git-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  const store = new Store(dir);
  store.init();
  saveSecret(store, "ANTHROPIC_API_KEY", "sk-ant-local-secret-value");
  ensureSecretsIgnored(store);
  const listed = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: dir, encoding: "utf8" });
  assert.doesNotMatch(listed, /\.fcrpg\/secrets\.env/);
  assert.match(readFileSync(join(dir, ".fcrpg", ".gitignore"), "utf8"), /^secrets\.env$/m);
});

test("custom openai-compatible heroes use their own endpoint and keyEnv", async () => {
  const local: Character = {
    id: "mira", name: "Mira", adapter: "openai-compatible", job: "mage", tier: 1, level: 1, xp: 0, totalXp: 0,
    records: {}, status: [], recruitedAt: "", adapterConfig: { baseUrl: "http://127.0.0.1:11434/v1" },
  };
  assert.equal(await preflightHero(local, { probe: probe({ env: {} }) }), null);

  const proxy: Character = {
    ...local, adapterConfig: { baseUrl: "https://llm.example.test/v1", keyEnv: "PROXY_API_KEY" },
  };
  const missing = await preflightHero(proxy, { probe: probe({ env: {} }) });
  assert.match(String(missing), /PROXY_API_KEY/);
  assert.doesNotMatch(String(missing), /OPENAI_API_KEY/);
  assert.equal(await preflightHero(proxy, { probe: probe({ env: { PROXY_API_KEY: "proxy-secret" } }) }), null);
});

test("practice heroes upgrade to real starter providers", () => {
  const world: World = { version: 1, party: [], enemies: [], treasury: { gold: 5, spent: 0 }, battles: [] };
  applyStarterParty(world, proposeStarterParty([]));
  assert.ok(world.party.every((c) => c.adapter === "mock"));
  const real = proposeStarterParty([
    card({ id: "claude-code", adapter: "claude-code", company: "anthropic", kind: "cli", billing: "subscription", label: "Claude Code" }),
  ]);
  const upgraded = applyStarterParty(world, real);
  assert.ok(upgraded.length >= 1);
  assert.ok(world.party.some((c) => c.name === "Aria" && c.adapter === "claude-code"));
  assert.ok(world.party.every((c) => c.adapter !== "mock" || !real.heroes.some((h) => h.name === c.name)));
});

test("doctor lines include every OS command and connections stay yes/no", async () => {
  const cards = await discoverProviders({ probe: probe() });
  const lines = formatDoctor(cards).join("\n");
  assert.match(lines, /macOS:/);
  assert.match(lines, /Windows:/);
  const have = connectionsFrom(cards);
  assert.equal(have.mock, true);
  assert.equal(have["claude-code"], false);
  assert.equal(redact("key sk-ant-abcdefghijk"), "key [redacted]");
});

test("doctor names Codex and Gemini install, login, and API-key fallback without printing secrets", async () => {
  const missing = await discoverProviders({
    probe: probe({
      bins: { claude: null, codex: null, gemini: null },
      env: { CODEX_API_KEY: "sk-codex-secret-do-not-leak", GEMINI_API_KEY: "AIzaSecretGeminiKey999" },
    }),
  });
  const lines = formatDoctor(missing).join("\n");
  assert.match(lines, /npm install -g @openai\/codex/);
  assert.match(lines, /npm install -g @google\/gemini-cli/);
  assert.match(lines, /CODEX_API_KEY/);
  assert.match(lines, /GEMINI_API_KEY/);
  assert.doesNotMatch(lines, /sk-codex-secret-do-not-leak|AIzaSecretGeminiKey999/);

  const needs = await discoverProviders({
    probe: probe({
      bins: { claude: "/bin/claude", codex: "/bin/codex", gemini: "/bin/gemini" },
      runs: {
        "claude auth status": { code: 1, stdout: '{"authMethod":"none"}', stderr: "" },
        "codex login status": { code: 1, stdout: "Not logged in", stderr: "" },
      },
    }),
  });
  const needLines = formatDoctor(needs).join("\n");
  assert.match(needLines, /codex login/);
  assert.match(needLines, /gemini/);
  assert.match(needLines, /CODEX_API_KEY|OPENAI_API_KEY/);
  assert.match(needLines, /GEMINI_API_KEY|GOOGLE_API_KEY/);

  const keyed = await discoverProviders({
    probe: probe({
      bins: { codex: "/bin/codex", gemini: "/bin/gemini" },
      env: { CODEX_API_KEY: "sk-codex-secret-do-not-leak" },
      runs: { "codex login status": { code: 1, stdout: "Not logged in", stderr: "" } },
    }),
  });
  assert.equal(keyed.find((c) => c.id === "codex")?.status, "ready");
  assert.doesNotMatch(JSON.stringify(keyed), /sk-codex-secret-do-not-leak/);
});
