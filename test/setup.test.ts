import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { discoverProviders, proposeStarterParty, saveSecret, type Probe } from "../src/providers.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const run = (dir: string, ...a: string[]) => execFileSync(process.execPath, [cli, ...a], { cwd: dir, encoding: "utf8" });

test("doctor and setup stay non-interactive and never print secrets", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-"));
  const env = { ...process.env, ANTHROPIC_API_KEY: "sk-ant-secret-value-do-not-leak" };
  const doctor = execFileSync(process.execPath, [cli, "doctor"], { cwd: dir, encoding: "utf8", env });
  assert.match(doctor, /GUILD SETUP · DOCTOR|Ready|Missing/);
  assert.doesNotMatch(doctor, /sk-ant-secret-value-do-not-leak/);
  const json = execFileSync(process.execPath, [cli, "doctor", "--json"], { cwd: dir, encoding: "utf8", env });
  const parsed = JSON.parse(json) as { providers: Array<{ id: string; status: string }>; starter: { heroes: unknown[] } };
  assert.ok(parsed.providers.some((p) => p.id === "claude-code"));
  assert.ok(parsed.starter.heroes.length);
  assert.doesNotMatch(json, /sk-ant-secret-value-do-not-leak/);
  const setup = execFileSync(process.execPath, [cli, "setup"], { cwd: dir, encoding: "utf8", env });
  assert.match(setup, /GUILD SETUP/);
  assert.match(setup, /fcrpg setup --yes|Practice Mode|starter party/i);
  assert.equal(new Store(dir).exists(), true);
});

test("setup --practice --yes recruits simulated heroes without prompting", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-prac-"));
  const out = run(dir, "setup", "--practice", "--yes");
  assert.match(out, /PRACTICE MODE|Practice/);
  const w = new Store(dir).load();
  assert.ok(w.party.length >= 3);
  assert.ok(w.party.every((c) => c.adapter === "mock"));
});

test("init points at setup instead of a blank tavern", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-init-"));
  const out = run(dir, "init");
  assert.match(out, /NEW GAME/);
  assert.match(out, /fcrpg setup|Practice Mode|ready/);
});

test("after a key is saved, the starter plan is a real party instead of Practice Mode", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-key-"));
  const store = new Store(dir);
  store.init();
  const before = proposeStarterParty(await discoverProviders({
    projectDir: dir,
    probe: {
      findProgram: async () => null,
      run: async () => ({ code: 1, stdout: "", stderr: "" }),
      env: {},
      home: dir,
      fetch: async () => new Response("{}", { status: 500 }),
      platform: "linux",
      exists: () => false,
      cwd: dir,
    } satisfies Probe,
  }));
  assert.equal(before.practice, true);
  saveSecret(store, "ANTHROPIC_API_KEY", "sk-ant-setup-refresh-key");
  const after = proposeStarterParty(await discoverProviders({
    projectDir: dir,
    probe: {
      findProgram: async () => null,
      run: async () => ({ code: 1, stdout: "", stderr: "" }),
      env: { ANTHROPIC_API_KEY: "sk-ant-setup-refresh-key" },
      home: dir,
      fetch: async () => new Response("{}", { status: 500 }),
      platform: "linux",
      exists: () => false,
      cwd: dir,
    } satisfies Probe,
  }));
  assert.equal(after.practice, false);
  assert.ok(after.heroes.some((h) => h.adapter === "anthropic-api"));
  const json = execFileSync(process.execPath, [cli, "setup", "--json", "--yes", "--provider", "ANTHROPIC_API_KEY", "--key", "sk-ant-setup-refresh-key"], {
    cwd: dir, encoding: "utf8", env: { ...process.env, ANTHROPIC_API_KEY: "" },
  });
  const parsed = JSON.parse(json) as { starter: { practice: boolean; heroes: Array<{ adapter: string }> } };
  assert.equal(parsed.starter.practice, false);
  assert.ok(parsed.starter.heroes.some((h) => h.adapter === "anthropic-api"));
  assert.doesNotMatch(json, /sk-ant-setup-refresh-key/);
});

test("web provider endpoints list health, save keys without echoing them, and apply a party", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-web-"));
  testEnv(t, "OPENAI_API_KEY", "");
  testEnv(t, "FCRPG_SAVED_KEYS", "");
  testEnv(t, "FCRPG_CONFIG", join(dir, "profile"));
  const localFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://api.openai.com/v1/models") return new Response("rejected", { status: 401 });
    assert.equal(new URL(url).hostname, "127.0.0.1");
    return localFetch(url, options);
  });
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  const token = new URL(server.url).searchParams.get("t")!;
  const base = server.url.split("?")[0];
  const headers = { "x-fcrpg-token": token, "content-type": "application/json" };
  try {
    const providers = await (await fetch(`${base}api/providers`, { headers })).json() as {
      providers: Array<{ id: string; status: string; commands: { win32: string } }>;
      starter: { practice: boolean; heroes: Array<{ name: string; why: string }> };
    };
    assert.ok(providers.providers.length >= 6);
    assert.ok(providers.providers.every((p) => p.commands.win32));
    assert.ok(providers.starter.heroes.length);
    const dumped = JSON.stringify(providers);
    assert.doesNotMatch(dumped, /sk-|AIza/);

    const save = await (await fetch(`${base}api/cmd`, { method: "POST", headers, body: JSON.stringify({ cmd: "saveKey", provider: "openai-api", key: "sk-test-openai-not-real" }) })).json() as { ok: boolean; message: string; card?: { status: string } };
    assert.equal(save.ok, true, save.message);
    assert.doesNotMatch(JSON.stringify(save), /sk-test-openai-not-real/);
    assert.match(save.message, /not shown again/);
    assert.equal(save.card?.status, "invalid-key");
    const after = await (await fetch(`${base}api/providers`, { headers })).json() as typeof providers;
    assert.equal(after.providers.find(p => p.id === "openai-api")?.status, "invalid-key");
    assert.ok(!after.starter.heroes.some(h => h.why.startsWith("OpenAI API:")));

    const practice = await (await fetch(`${base}api/cmd`, { method: "POST", headers, body: JSON.stringify({ cmd: "practiceParty" }) })).json() as { ok: boolean; message: string };
    assert.equal(practice.ok, true, practice.message);
    const state = await (await fetch(`${base}api/state`, { headers })).json() as { party: Array<{ adapter: string }> };
    assert.ok(state.party.length >= 3);
    assert.ok(state.party.every((c) => c.adapter === "mock"));
  } finally {
    server.close();
  }
});

test("Guild Setup keeps a failed test visible in both languages until a successful recheck", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "sp-setup-cards-"));
  const project = join(root, "project");
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  testEnv(t, "FCRPG_SAVED_KEYS", "");
  for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY", "OPENROUTER_API_KEY"]) testEnv(t, name, "");
  const path = process.env.PATH;
  testEnv(t, "PATH", root);
  let status = 401, calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, "https://api.openai.com/v1/models");
    calls++;
    return new Response('{"data":[]}', { status });
  });
  const store = new Store(project);
  store.init();
  const server = await startPlay(project, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const card = "document.querySelector('.pcard[data-provider=openai-api]')";
    const label = (text: string) => waitFor(async () =>
      !!await page(`${card}?.querySelector('.st').textContent.includes('${text}')`), 10000, text);
    await page("G.cmd('knowledge',{level:'beginner'}).then(()=>G.go('setup')).then(()=>true)");
    await label("Needs a key");
    await page(`${card}.querySelector('input').value='sample-offline';${card}.querySelector('.tinybtn').click()`);
    assert.equal(calls, 0, "saving and checking needs confirmation");
    await page("document.querySelector('dialog [data-proceed]').click()");
    await label("Last check failed");
    assert.equal(await page(`${card}.classList.contains('ready')`), false);
    assert.equal(await page("G.api('/api/providers').then(r=>r.starter.practice)"), true);
    await page("G.go('title').then(()=>G.cmd('settings',{language:'ja'})).then(()=>G.go('setup')).then(()=>true)");
    await label("前回のテスト失敗");
    assert.equal(calls, 1, "returning to setup never sends a check");
    status = 200;
    await page(`${card}.querySelectorAll('.tinybtn')[1].click();document.querySelector('dialog [data-proceed]').click()`);
    await label("キーを確認済み");
    assert.equal(calls, 2);
    assert.equal(await page("G.api('/api/providers').then(r=>r.starter.practice)"), false);
    assert.equal(store.load().party.length, 0, "a connection test alone recruits nobody");
  }, path);
});
