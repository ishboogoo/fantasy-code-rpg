import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { findOnPath } from "../src/adapters/adapter.ts";
import { battle, undoBattle } from "../src/battle.ts";
import { canUse, capabilities } from "../src/capabilities.ts";
import { eligibleCombos } from "../src/combos.ts";
import { Council } from "../src/council.ts";
import { checkParty, recommendParty } from "../src/party.ts";
import { startPlay } from "../src/play.ts";
import { connectionId, preflightHero, PROVIDERS, tavernRecruit } from "../src/providers.ts";
import { partyScreen } from "../src/render.ts";
import { newCharacter } from "../src/roster.ts";
import { permissionsFor } from "../src/rules.ts";
import { Store } from "../src/store.ts";
import type { AdapterKind } from "../src/types.ts";
import { testEnv, writeCli } from "./support/fake-cli.ts";

// All provider processes are local fixtures. Only the mock sender is
// scripted in-process. The receiver goes through its production adapter.
const bin = mkdtempSync(join(tmpdir(), "relay-fixtures-"));
const worker = String.raw`
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "auth") { console.log('{"authMethod":"fixture"}'); return; }
if (args[0] === "login") { console.log("Signed in to fixture"); return; }
const codex = args[0] === "exec", gemini = args.includes("--approval-mode");
const prompt = !args.length ? fs.readFileSync(0, "utf8") : codex ? args.at(-1) : args[args.indexOf("-p")+1];
if (codex && args[args.indexOf("--sandbox")+1] !== "workspace-write") throw Error("wrong sandbox");
if (gemini && (!args.includes("--sandbox") || !args.includes("yolo"))) throw Error("wrong approval mode");
if (args.length && !codex && !gemini && !args.includes("--allowedTools")) throw Error("missing tool limits");
const token = prompt.match(/Respond on a line: ACK: (\S+)/)?.[1];
if (!token || !prompt.includes("Keep party order") || !prompt.includes("Confirm row 17") ||
    !prompt.includes("Project rule IVORY") || fs.readFileSync("draft.txt", "utf8") !== "17") throw Error("handoff missing");
fs.writeFileSync("received.txt", "17");
const text = "ACK: " + token + " Reviewed row 17";
if (codex) console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text}}));
else if (gemini) console.log(JSON.stringify({type:"message",role:"assistant",content:text}));
else if (args.length) console.log(JSON.stringify({result:text,subtype:"success",num_turns:1}));
else console.log(text);
`;
const fixtures = ["claude", "codex", "gemini"].map((name) => [name, writeCli(bin, name, worker)]);
const gitPath = findOnPath("git").find((p) => process.platform !== "win32" || /\.exe$/i.test(p));
assert.ok(gitPath);
if (process.platform !== "win32") symlinkSync(gitPath, join(bin, "git"));
const fixturePath = process.platform === "win32" ? bin + delimiter + dirname(gitPath) : bin;
const script = join(bin, "command.cjs");
writeFileSync(script, worker);

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "relay-provider-"));
  // Windows prefers any matching .exe over even the first .cmd on PATH.
  // Refuse to start a test if a provider can resolve outside our fixtures.
  testEnv(t, "PATH", fixturePath);
  for (const [name, file] of fixtures) assert.deepEqual(findOnPath(name), [file]);
  testEnv(t, "FCRPG_INSTANCES", mkdtempSync(join(tmpdir(), "relay-work-")));
  for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GOOGLE_API_KEY", "OPENROUTER_API_KEY"])
    testEnv(t, name, "dummy-fixture");
  testEnv(t, "GEMINI_API_KEY", "");
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, windowsHide: true });
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "Initial", "--allow-empty");
  const store = new Store(cwd);
  store.init();
  store.addLore("Project rule IVORY");
  const world = store.load();
  world.treasury.gold = 10;
  world.enemies.push({ id: "one", name: "Keep party order", description: "Keep party order", kind: "slime",
    questType: "build", level: 1, status: "lurking", budget: { gold: 1 },
    criteria: [{ id: "style", owner: "owner", description: "Check party order", proof: "human", met: false }] });
  return { cwd, store, world };
}

const routes = [
  ...PROVIDERS.map(({ id, adapter }) => ({ id, adapter })),
  { id: "mock", adapter: "mock" } as const, { id: "shell", adapter: "shell" } as const,
];
const endpoints: Record<string, string> = {
  "anthropic-api": "https://api.anthropic.com/v1/messages",
  "openai-api": "https://api.openai.com/v1/chat/completions",
  "openrouter-api": "https://openrouter.ai/api/v1/chat/completions",
  "gemini-api": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
};
assert.deepEqual(new Set(routes.map((p) => p.adapter)), new Set(Object.keys(ADAPTERS)));
for (const { adapter, id } of routes) {
  test("Relay hands the same draft and player check to " + id, async (t) => {
    const { cwd, store, world } = fixture(t);
    const owner = newCharacter("Owner", adapter, "fighter", { tier: 2, level: 8 });
    if (adapter === "shell") owner.adapterConfig = { command: '"' + process.execPath + '" "' + script + '"' };
    if (adapter === "mock") owner.adapterConfig = { skill: "1", seed: "relay" };
    if (adapter !== "shell") Object.assign(owner, await tavernRecruit(id, { projectDir: cwd }));
    assert.equal(connectionId(owner), id);
    world.party.push(newCharacter("Sender", "mock", "fighter", { tier: 2 }), owner);
    store.save(world);
    const mock = ADAPTERS.mock.run;
    t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
      if (req.character.id !== "sender") return mock(req);
      writeFileSync(join(req.cwd, "draft.txt"), "17");
      return { output: "REQUEST: owner style Confirm row 17", turns: 1, costGold: 0, costMp: 0 };
    });
    let calls = 0;
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      calls++;
      const anthropic = adapter === "anthropic-api";
      assert.equal(url, endpoints[id]);
      const body = JSON.parse(String(init.body));
      assert.equal(body.model, owner.model);
      assert.ok(owner.model);
      assert.equal(body.tools, undefined);
      const prompt = body.messages[0].content;
      for (const key of ["Keep party order", "Project rule IVORY", "Confirm row 17", "draft.txt"]) assert.ok(prompt.includes(key), key);
      const [, token] = prompt.match(/Respond on a line: ACK: (\S+)/);
      const text = "ACK: " + token + " Reviewed supplied text";
      return Response.json(anthropic ? { content: [{ type: "text", text }] } : { choices: [{ message: { content: text } }] });
    });
    const r = await battle({ cwd, store, world, partyIds: ["sender", "owner"], enemyId: "one", judge: { kind: "tests" } });
    const req = r.handoff!.team!.requests[0];
    assert.equal(req.status, "answered");
    assert.equal(req.to, "owner");
    assert.equal(req.revision, r.instance!.savePoints[0]);
    assert.equal(r.review, "pending");
    assert.deepEqual(r.awaitingYou, ["style"]);
    assert.equal(world.enemies[0].criteria[0].met, false);
    const textOnly = adapter === "anthropic-api" || adapter === "openai-compatible";
    assert.equal(calls, textOnly ? 1 : 0);
    assert.equal(existsSync(join(r.instance!.path, "received.txt")), !textOnly && adapter !== "mock");
    if (textOnly) assert.equal(r.instance!.savePoints.length, 1);
    assert.equal(existsSync(join(cwd, "draft.txt")), false);
    await undoBattle(world, store, r.id, cwd);
    assert.equal(req.status, "superseded");
  });
}

test("a keyless custom API uses no default account and a missing explicit key stops before dispatch", async (t) => {
  const { cwd } = fixture(t);
  const character = newCharacter("Guest", "openai-compatible", "mage", {
    model: "fixture", adapterConfig: { baseUrl: "https://example.invalid/v1" },
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    calls++;
    assert.equal(new Headers(init.headers).has("authorization"), false);
    return Response.json({ choices: [{ message: { content: "Local" } }] });
  });
  const run = () => ADAPTERS["openai-compatible"].run({ character, prompt: "Check", cwd,
    permissions: permissionsFor(0), maxTurns: 1, goldLimit: 0.1 });
  assert.equal((await run()).output, "Local");
  character.adapterConfig!.keyEnv = "MISSING_FIXTURE_KEY";
  testEnv(t, "MISSING_FIXTURE_KEY", "");
  assert.ok((await run()).error);
  assert.equal(calls, 1);
});

test("Council and party screens distinguish file access from rank and text review", (t) => {
  const { store, world } = fixture(t);
  const api = newCharacter("Owner", "anthropic-api", "fighter", { tier: 4 });
  const coder = newCharacter("Builder", "codex", "mage", { tier: 1 });
  world.party.push(api, coder);
  assert.deepEqual(capabilities(api).tools, []);
  assert.equal(canUse(coder, "write"), true);
  assert.equal(canUse(coder, "exec"), false);
  assert.equal(capabilities(newCharacter("Shell", "shell", "fighter", { tier: 4 })).mode, "unavailable");
  assert.equal(capabilities({ adapter: "constructor" as AdapterKind, tier: 4 }).mode, "unavailable");
  const q = world.enemies[0];
  assert.equal(recommendParty(world, q, 2, new Council(store.chronicleDir)).members[0].id, coder.id);
  assert.ok(checkParty(world, q, [{ id: api.id, role: "lead" }]).some((line) => line.includes("supplied text")));
  assert.match(partyScreen(world), /Text only/);
});

test("a shared transport earns no cross-provider combo for the same or an unknown company", async (t) => {
  const { cwd } = fixture(t);
  const a = newCharacter("One", "gemini-cli", "mage");
  const b = newCharacter("Two", "openai-compatible", "fighter");
  Object.assign(b, await tavernRecruit("gemini-api", { projectDir: cwd }));
  assert.equal(b.adapterConfig?.keyEnv, "GOOGLE_API_KEY");
  assert.equal(connectionId(b), "gemini-api");
  assert.equal(eligibleCombos([a, b])[0].cross, false);
  Object.assign(b, await tavernRecruit("openai-api", { projectDir: cwd }));
  assert.equal(eligibleCombos([a, b])[0].cross, true);
  b.adapterConfig = { baseUrl: "https://example.invalid/api.openai.com" };
  assert.equal(connectionId(b), "custom");
  assert.equal(eligibleCombos([a, b])[0].cross, false);
});

test("the Tavern saves the selected API for recruits and visitors and declines an unavailable route", async (t) => {
  const { cwd, store } = fixture(t);
  const app = await startPlay(cwd, 0);
  t.after(() => app.close());
  const headers = { "x-fcrpg-token": new URL(app.url).searchParams.get("t")! };
  const api = async (path: string, body?: object) => (await fetch(app.url.split("?")[0] + "api/" + path,
    { headers, method: body ? "POST" : "GET", body: JSON.stringify(body) })).json();
  const choices = await api("tavern");
  assert.doesNotMatch(JSON.stringify(choices), /dummy-fixture|keyEnv|baseUrl|adapterConfig|https:/);
  assert.ok(choices.some((p: { id: string }) => p.id === "openrouter-api"));
  const args = { cmd: "recruit", job: "mage", name: "Mira", provider: "gemini-api", baseUrl: "https://example.invalid" };
  assert.equal((await api("cmd", args)).ok, true);
  const hero = store.load().party[0];
  assert.equal(connectionId(hero), "gemini-api");
  assert.ok(hero.model);
  const card = await api("cmd", { cmd: "heroExport", id: hero.id });
  const data = Buffer.from(JSON.stringify(card.hero)).toString("base64");
  assert.equal((await api("cmd", { cmd: "heroImport", data, provider: "openrouter-api" })).ok, true);
  const guest = store.load().party[1];
  assert.equal(connectionId(guest), "openrouter-api");
  assert.equal(guest.adapterConfig?.keyEnv, "OPENROUTER_API_KEY");
  const state = await api("state");
  assert.doesNotMatch(JSON.stringify(state.party), /dummy-fixture|keyEnv|baseUrl|adapterConfig/);
  assert.equal(state.party[1].mode, "text");
  testEnv(t, "OPENROUTER_API_KEY", "");
  assert.ok(await preflightHero(guest, { projectDir: cwd }));
  for (const provider of ["openrouter-api", "constructor", "", "openai-compatible"]) {
    assert.equal((await api("cmd", { ...args, name: "Another", provider })).ok, false);
  }
  assert.equal(store.load().party.length, 2);
});
