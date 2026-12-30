import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { battle } from "../src/battle.ts";
import { keptVictory } from "../src/enemies.ts";
import { startPlay } from "../src/play.ts";
import { practiceEnemies } from "../src/practice.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

const species = ["goblin", "lich", "mimic", "golem", "wyvern", "dragon", "slime", "orc",
  "hydra", "phoenix", "treant", "wisp", "spider", "minotaur", "specter", "grimoire"];
const G = runInNewContext(readFileSync(join(import.meta.dirname, "../src/web/bestiary.js"), "utf8") + "\nG", { G: {} });

test("titles choose artwork within a family without changing a project's enemies", () => {
  const enemy = Object.freeze({ id: "any", name: "Repair links on our homepage", kind: "goblin", stage: 2 });
  assert.equal(G.species(enemy), "spider");
  assert.equal(G.species({ ...enemy, kind: "dragon" }), "dragon");
  assert.equal(G.species({ ...enemy, custom: "mine" }), "goblin");
  assert.equal(G.species({ kind: "wyvern", name: "データの復元" }), "phoenix");
  assert.equal(G.species({ id: "q9", kind: "dragon", name: "Share a calendar" }), "dragon");
});

test("sixteen different practice foes are ready from the start, and wins still need the player", async t => {
  const root = mkdtempSync(join(tmpdir(), "practice-foes-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const board = practiceEnemies();
  assert.deepEqual(board.slice(0, 6).map(q => q.kind), species.slice(0, 6));
  assert.deepEqual(board.map(q => G.species(q)), species);
  assert.equal(new Set(board.map(q => q.kind)).size, 8);
  for (const [index, q] of board.entries()) {
    assert.equal(q.id, `q${index + 1}`);
    assert.equal(q.approved, true);
    assert.equal(q.fleet?.find(m => m.role === "boss")?.kind, q.kind);
    assert.equal(G.species(q.fleet?.find(m => m.role === "boss")), species[index]);
    assert.equal(q.status, "lurking");
    assert.deepEqual(q.budget, { gold: 1, maxTurns: 6 });
    assert.deepEqual(q.criteria.map(k => k.proof), ["judge", "judge", "human"]);
  }
  for (const q of board.slice(3)) {
    const dir = join(root, q.id), store = new Store(dir);
    store.init();
    const world = store.load();
    world.practice = true;
    world.enemies = practiceEnemies();
    for (const job of ["fighter", "cleric"] as const) world.party.push({
      id: job, name: job, job, adapter: "mock", adapterConfig: { skill: "1" }, tier: 1, level: 2,
      xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
    });
    const r = await battle({ world, store, enemyId: q.id, partyIds: ["fighter"],
      judge: { kind: "character", id: "cleric" }, cwd: dir, isolate: false });
    assert.equal(r.verdict.outcome, "victory");
    assert.deepEqual(r.awaitingYou, ["looks"]);
    assert.equal(keptVictory(r), false);
    assert.equal(world.enemies.find(e => e.id === q.id)?.kind, q.kind);
  }
});

test("Japanese practice posters match the queue and preserve player edits and real project names", async t => {
  const dir = mkdtempSync(join(tmpdir(), "practice-board-")), store = new Store(dir);
  testEnv(t, "FCRPG_CONFIG", join(dir, "profile"));
  store.init();
  const world = store.load();
  world.practice = true;
  world.settings = { language: "ja", playStyle: "tactician" };
  world.enemies = practiceEnemies();
  world.enemies[4].criteria[0].description = "My own wording";
  store.save(world);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  const token = new URL(server.url).searchParams.get("t")!;
  const read = async () => (await fetch(new URL("/api/state?queue=1", server.url), { headers: { "x-fcrpg-token": token } })).json();
  const state = await read();
  for (const [i, q] of state.quests.entries()) {
    assert.match(q.name, /[ぁ-ん]/);
    assert.equal(G.species(q), species[i]);
    assert.equal(q.request, q.name);
    assert.equal(state.queue.rows[i].name, q.name);
    assert.match(q.conditions[2].text, /[ぁ-ん]/);
  }
  assert.equal(state.quests[4].conditions[0].text, "My own wording");
  assert.equal(store.load().enemies[5].name, "Build a team calendar");
  world.practice = false;
  store.save(world);
  assert.equal((await read()).quests[5].name, "Build a team calendar");
});

test("board pages expose every quest, keep focus and open the right War Room", { skip: skipBrowser }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "practice-pages-")), store = new Store(dir);
  testEnv(t, "FCRPG_CONFIG", join(dir, "profile"));
  store.init();
  const w = store.load();
  w.practice = true;
  w.settings = { language: "en", knowledge: "beginner", playStyle: "tactician" };
  w.enemies = practiceEnemies();
  w.enemies[13].requires = ["q7"];
  store.save(w);
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const press = (key: string) => page(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(key)},bubbles:true,cancelable:true}))`);
    const selected = "document.querySelector('.poster.sel .qname').textContent";
    const titles = "Array.from(document.querySelectorAll('.poster .qname'), el=>el.textContent)";
    await page("G.go('board').then(()=>true)");
    assert.deepEqual(await page(titles), w.enemies.slice(0, 6).map(q => q.name));
    assert.equal(await page("document.querySelector('.board-prev').disabled"), true);
    await page("document.querySelector('.board-next').click()");
    assert.deepEqual(await page(titles), w.enemies.slice(6, 12).map(q => q.name));
    await press("PageDown");
    assert.deepEqual(await page(titles), w.enemies.slice(12).map(q => q.name));
    assert.equal(await page("document.querySelector('.board-next').disabled"), true);
    await press("ArrowLeft");
    assert.equal(await page(selected), w.enemies[11].name);
    await press("ArrowRight");
    assert.equal(await page("document.activeElement.matches('.poster.sel')"), true);
    await press(" ");
    await waitFor(async () => !!await page("G.current()==='warroom' && document.querySelector('#scene').innerText.includes('Fix broken links')"), 8000, "the selected quest");
    await page("G.go('board').then(()=>true)");
    assert.equal(await page(selected), w.enemies[12].name);
    await press("PageUp");
    assert.equal(await page(selected), w.enemies[6].name);
    await press("PageDown");
    await press("ArrowRight");
    await press("Enter");
    await waitFor(async () => !!await page("G.current()==='queue' && !!document.querySelector('.queue-list')"), 8000, "a blocked quest's prerequisites");
    assert.equal(store.load().battles.length, 0);
  });
});
