import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { discoverProviders, proposeStarterParty, saveSecret, type Probe } from "../src/providers.ts";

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

test("web provider endpoints list health, save keys without echoing them, and apply a party", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-setup-web-"));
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

    const practice = await (await fetch(`${base}api/cmd`, { method: "POST", headers, body: JSON.stringify({ cmd: "practiceParty" }) })).json() as { ok: boolean; message: string };
    assert.equal(practice.ok, true, practice.message);
    const state = await (await fetch(`${base}api/state`, { headers })).json() as { party: Array<{ adapter: string }> };
    assert.ok(state.party.length >= 3);
    assert.ok(state.party.every((c) => c.adapter === "mock"));
  } finally {
    server.close();
  }
});
