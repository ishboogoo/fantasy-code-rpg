import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { paneState } from "../src/pane.ts";
import { startPlay } from "../src/play.ts";
import { claimProject } from "../src/project.ts";
import { moveFor } from "../src/hooks.ts";
import { baseXp } from "../src/rules.ts";

test("the browser server needs its one-time key, and never sends hero settings", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-play-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "anthropic-api", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [],
    recruitedAt: "", adapterConfig: { baseUrl: "https://secret.example", priceIn: "3" } });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    const base = server.url.split("?")[0];
    const token = new URL(server.url).searchParams.get("t")!;
    assert.equal((await fetch(`${base}api/state`)).status, 403);
    assert.equal((await fetch(base)).status, 403, "the page itself needs the key");
    assert.equal((await fetch(`${base}gen/hero.js`)).status, 200, "art generators are public");
    const state = await (await fetch(`${base}api/state`, { headers: { "x-fcrpg-token": token } })).json();
    assert.equal(state.party[0].company, "Claude");
    assert.doesNotMatch(JSON.stringify(state), /secret\.example/);
    // Events appended to the Chronicle stream to the page.
    store.event({ type: "battle_start", battle: "long" });
    for (let i = 0; i < 220; i++) store.event({ type: "say", text: "still checking" });
    const res = await fetch(`${base}api/events?t=${token}`);
    const reader = res.body!.getReader();
    store.event({ type: "action", hero: "aria", move: "FORGE", target: "src/a.ts", allowed: true });
    let got = "";
    const deadline = Date.now() + 3000;
    while (!got.includes("FORGE") && Date.now() < deadline) got += new TextDecoder().decode((await reader.read()).value);
    assert.match(got, /FORGE/);
    assert.match(got, /battle_start[\s\S]+event: live/);
    assert.ok(got.includes("event: live\n") && got.indexOf("event: live\n") < got.indexOf("FORGE"));
    await reader.cancel();
  } finally {
    server.close();
  }
});

test("the desktop stop check requires the play key and reports another session's battle without its details", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "sp-busy-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  const url = new URL(server.url);
  const endpoint = url.origin + "/api/busy";
  const headers = { "x-fcrpg-token": url.searchParams.get("t")! };
  const read = async () => (await fetch(endpoint, { headers })).json();
  assert.equal((await fetch(endpoint)).status, 403);
  assert.equal((await fetch(endpoint, { headers, method: "POST" })).status, 405);
  assert.deepEqual(await read(), { busy: false });
  const release = claimProject(store.root, "other-quest");
  try {
    assert.deepEqual(await read(), { busy: true });
  } finally { release(); }
  assert.deepEqual(await read(), { busy: false });
});

test("the desktop language is a fallback until a guild saves its own choice", async (t) => {
  for (const key of ["FCRPG_DESKTOP", "FCRPG_DESKTOP_LANG"]) {
    const previous = process.env[key];
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  delete process.env.FCRPG_DESKTOP;
  process.env.FCRPG_DESKTOP_LANG = "ja";
  const dir = mkdtempSync(join(tmpdir(), "sp-play-language-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  const base = new URL(server.url);
  const headers = { "x-fcrpg-token": base.searchParams.get("t")!, "content-type": "application/json" };
  const state = new URL("/api/state", base);
  async function check(language: string) {
    const res = await fetch(state, { headers });
    assert.equal(res.headers.get("content-language"), language);
    assert.equal((await res.json()).settings.language, language);
    assert.equal(paneState(store, null).lang, language, "the guild pane follows the game");
  }
  await check("en"); // A standalone browser ignores the desktop preference.
  process.env.FCRPG_DESKTOP = "1";
  await check("ja");
  assert.equal(store.load().settings?.language, undefined);
  const res = await fetch(new URL("/api/cmd", base), {
    method: "POST", headers, body: JSON.stringify({ cmd: "settings", language: "en" }),
  });
  assert.equal((await res.json()).ok, true);
  assert.equal(store.load().settings?.language, "en");
  await check("en");
});

test("the play state reports enemy evolution stages from settled failures", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-play-stage-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, fails] of [["s0", 0], ["s1", 1], ["s2", 2]] as const) {
    w.enemies.push({ id, name: id, kind: "slime", level: 1, description: id, status: "lurking", budget: {},
      criteria: [{ id: "works", description: "it works", met: false }] });
    for (let i = 0; i < fails; i++) {
      w.battles.push({
        id: `${id}-b${i}`, enemyId: id, party: [], costGold: 0, costMp: 0, turns: 1,
        verdict: { outcome: "defeat", correctness: 0, quality: 0.5, notes: "", judgedBy: "tests" },
        xpAwarded: {}, promotions: [], curses: [], at: "", review: "nothing",
      });
    }
  }
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    const token = new URL(server.url).searchParams.get("t")!;
    const base = server.url.split("?")[0];
    const state = await (await fetch(`${base}api/state`, { headers: { "x-fcrpg-token": token } })).json() as { quests: Array<{ id: string; stage: number }> };
    assert.deepEqual(state.quests.map((q) => [q.id, q.stage]), [["s0", 0], ["s1", 1], ["s2", 2]]);
  } finally {
    server.close();
  }
});

test("tool calls become named moves", () => {
  assert.deepEqual(moveFor("claude", "Edit", { file_path: "src/a.ts" }), { move: "FORGE", target: "src/a.ts" });
  assert.equal(moveFor("claude", "Bash", { command: "npm test" }).move, "TRIAL");
  assert.equal(moveFor("gemini", "read_file", { absolute_path: "src/a.ts" }).move, "SCAN");
  assert.equal(moveFor("codex", "apply_patch", { command: "*** Begin Patch\n*** Update File: src/b.ts\n" }).target, "src/b.ts");
});

test("the browser can run the whole loop: request, approve, battle, keep", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-play2-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, job] of [["aria", "fighter"], ["mira", "mage"], ["cass", "cleric"]] as const) {
    w.party.push({ id, name: id, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { skill: "1", seed: "t" } });
  }
  store.save(w);
  const server = await startPlay(dir, 0);
  const token = new URL(server.url).searchParams.get("t")!;
  const base = server.url.split("?")[0];
  const cmd = async (b: Record<string, unknown>) => (await fetch(`${base}api/cmd`, { method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify(b) })).json();
  try {
    const r = await cmd({ cmd: "request", text: "Login page crashes when the email field is empty" });
    assert.equal(r.ok, true, r.message);
    const id = r.quest;
    assert.equal((await cmd({ cmd: "suggest", id })).members[0].role, "lead");
    const before = await (await fetch(`${base}api/state`, { headers: { "x-fcrpg-token": token } })).json();
    const expectedPlan = before.quests.find((q: { id: string }) => q.id === id).planKey;
    const fight = await cmd({ cmd: "battle", id, expectedPlan });
    assert.equal(fight.ok, true, fight.message);
    assert.equal((await cmd({ cmd: "approve", id, expectedPlan })).ok, false, "changes wait while a battle is under way");
    let state: { fighting: string | null; battles: Array<{ outcome: string }> } = { fighting: id, battles: [] };
    for (let i = 0; i < 50 && (state.fighting || !state.battles.length); i++) {
      await new Promise((res) => setTimeout(res, 100));
      state = await (await fetch(`${base}api/state`, { headers: { "x-fcrpg-token": token } })).json();
    }
    assert.equal(state.battles.length, 1);
    const rec = await cmd({ cmd: "recruit", name: "Rook", job: "thief", adapter: "mock", race: "beastkin", build: "masculine" });
    assert.equal(rec.ok, true, rec.message);
    assert.equal((await cmd({ cmd: "settings", language: "ja" })).settings.language, "ja");
    assert.equal((await cmd({ cmd: "nonsense" })).ok, false);
  } finally {
    server.close();
  }
});

test("the boss buttons work only in the practice guild, and never change the XP a quest pays", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-play-phases-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.enemies.push({ id: "q1", name: "Fix typo", kind: "slime", level: 1, description: "Fix typo", status: "lurking", budget: { gold: 1, maxTurns: 12 },
    criteria: [{ id: "works", description: "it works", met: false }] });
  store.save(w);
  const asked = baseXp(store.load().enemies[0]!);
  const server = await startPlay(dir, 0);
  try {
    const base = server.url.split("?")[0];
    const headers = { "x-fcrpg-token": new URL(server.url).searchParams.get("t")!, "content-type": "application/json" };
    const untouched = JSON.stringify(store.load().enemies);
    for (const cmd of ["reinforce", "evolve", "enrage", "healBoss"]) {
      const r = await (await fetch(`${base}api/cmd`, { method: "POST", headers, body: JSON.stringify({ cmd, id: "q1" }) })).json() as { ok: boolean; message: string };
      assert.equal(r.ok, false, `${cmd} is refused in a real guild`);
      assert.match(r.message, /practice guild/);
    }
    assert.equal(JSON.stringify(store.load().enemies), untouched, "nothing about the quest changed");
    const practice = store.load();
    practice.practice = true;
    store.save(practice);
    for (let i = 0; i < 6; i++) for (const cmd of ["reinforce", "evolve", "enrage", "healBoss"]) {
      const r = await (await fetch(`${base}api/cmd`, { method: "POST", headers, body: JSON.stringify({ cmd, id: "q1" }) })).json() as { ok: boolean };
      assert.equal(r.ok, true, cmd);
    }
    const q = store.load().enemies[0]!;
    assert.equal(q.stage, 2, "the buttons really ran");
    assert.ok((q.fleet?.length ?? 0) > 6);
    assert.equal(baseXp(q), asked);
  } finally {
    server.close();
  }
});
