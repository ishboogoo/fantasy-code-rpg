import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runShell } from "../src/adapters/adapter.ts";
import { startPlay } from "../src/play.ts";
import { PELL, cantSpar, compare, pastMatches, planMatch, readyMatch, runMatch, sparQuests, type MatchPick, type PastCorner } from "../src/spar.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { browserPath, GROUND, guild, hero, starts } from "./support/spar.ts";

test("every sparring quest starts unsolved, the half-right change fails, and the prepared fight ends in a win", async () => {
  for (const q of sparQuests()) {
    const at = async (...layers: string[]) => {
      const dir = mkdtempSync(join(tmpdir(), "sp-spar-quest-"));
      for (const l of layers) cpSync(join(GROUND, q.id, l), dir, { recursive: true });
      const r = await Promise.all(q.criteria.map((k) => runShell(`"${process.execPath}" "${join(GROUND, q.id, "check.mjs")}" ${k.id}`, { cwd: dir })));
      return q.criteria.filter((_, i) => r[i].code === 0).length;
    };
    const [start, half, full] = await Promise.all([at("start"), at("start", "practice/1"), at("start", "practice/1", "practice/2")]);
    assert.ok(start < q.criteria.length && half < q.criteria.length, `${q.id} isn't won too early (${start}, ${half})`);
    assert.equal(full, q.criteria.length, `${q.id} can be won`);
    for (const words of [q.name, q.story, q.practice.says, ...q.criteria]) assert.ok(words.en && words.ja, `${q.id} is written in both languages`);
  }
});

test("code that ends the check early doesn't pass it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-spar-early-"));
  mkdirSync(join(dir, "src")); writeFileSync(join(dir, "src", "sign.js"), "process.exit(0);\n");
  assert.equal((await runShell(`"${process.execPath}" "${join(GROUND, "shop-sign", "check.mjs")}" opens`, { cwd: dir })).code, 1);
});

test("a first fight needs no heroes and no AI, and leaves nothing behind but its own result", async (t) => {
  const { dir, store } = guild();
  const before = readFileSync(join(store.root, "world.json"), "utf8");
  // A temp folder of this test's own, so other tests' matches don't show up in it.
  const temp = mkdtempSync(join(tmpdir(), "sp-spar-temp-")), env = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
  t.after(() => { for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  Object.assign(process.env, { TMPDIR: temp, TEMP: temp, TMP: temp });
  const seen: number[] = [];
  const plan = planMatch(store.load(), store.root, { quest: "shop-sign", heroes: [] });
  assert.equal(plan.aiRuns, 0);
  assert.equal(plan.corners[0].hero.id, PELL.id);
  const { state } = await runMatch({ store, plan, pace: 5, onState: (s) => seen.push(s.corners[0].passing.length) });
  assert.deepEqual(state.corners[0].passing, ["opens", "closes", "sunday"]);
  assert.equal(state.corners[0].sentBack, 1, "the first try was sent back");
  assert.ok(new Set(seen).size > 2, "the conditions fall one by one while you watch");
  assert.equal(readFileSync(join(store.root, "world.json"), "utf8"), before, "the guild is untouched");
  assert.equal(existsSync(join(dir, "src")), false, "nothing lands in the project");
  assert.deepEqual(readdirSync(temp), [], "the scratch folder is gone");
  assert.equal(pastMatches(store).length, 1);
});

test("the plan refuses what can't be a fair or safe match", async () => {
  const { dir, store } = guild(hero("ann"), hero("tired", { mp: { max: 5, current: 0, refillHours: 5, lastRefill: new Date().toISOString() } }), hero("api", { adapter: "anthropic-api" }), hero("cmd", { adapter: "shell", adapterConfig: { command: "true" } }), hero("sim", { adapter: "mock" }));
  const w = store.load(), plan = (p: Partial<MatchPick>) => () => planMatch(w, store.root, { quest: "shop-sign", heroes: ["ann"], ...p });
  assert.deepEqual(w.party.map((c) => cantSpar(w, c)), [null, "tired", "hands", "command", null]);
  for (const id of ["tired", "api", "cmd"]) assert.throws(plan({ heroes: [id] }));
  // A rest that has already finished must not keep the hero off the ground.
  const rested = w.party.find((c) => c.id === "tired")!;
  rested.mp = { max: 5, current: 0, refillHours: 5, lastRefill: new Date(Date.now() - 6 * 3_600_000).toISOString() };
  assert.equal(cantSpar(w, rested), null);
  assert.equal(rested.mp.current, 5);
  assert.doesNotThrow(plan({ heroes: ["tired"] }));
  assert.throws(plan({ quest: "nope" }), /no such sparring quest/);
  assert.throws(plan({ heroes: ["ann", "ann"] }), /two different heroes/);
  assert.throws(plan({ heroes: ["ann", "sim"], spell: "feather-step" }), /one hero/);
  assert.throws(plan({ heroes: ["sim"], spell: "feather-step" }), /can't read spells/);
  // A spell that came with the project stays sealed here too.
  mkdirSync(join(store.root, "spells")); writeFileSync(join(store.root, "spells", "odd-one.md"), "---\nname: odd-one\n---\nDo odd things.\n");
  assert.throws(plan({ spell: "odd-one" }), /sealed/);
  assert.throws(plan({ spell: readFileSync(join(store.root, "spells", "odd-one.md"), "utf8") }), /sealed/, "by its text either");
  store.pause();
  await assert.rejects(readyMatch(store, plan({ heroes: ["sim"] })(), dir), /paused/);
  store.resume();
  // A guild that arrived with someone's files can't spend the player's AI before they trust it.
  writeFileSync(join(store.root, "world.json"), JSON.stringify({ ...w, id: "someone-elses" }));
  await assert.rejects(readyMatch(store, plan({})(), dir), /no record of making this guild/);
  await readyMatch(store, plan({ heroes: ["sim"] })(), dir);
});

test("who did better goes by conditions met, and a damaged or foreign list of matches is read safely", () => {
  const c = (passed: number, extra: Partial<PastCorner> = {}): PastCorner => ({ hero: "a", name: "A", practice: false, passed, of: 4, steps: 9, turns: 9, mp: 9, gold: 0, files: 1, sentBack: 0, seconds: 1, ...extra });
  assert.equal(compare([c(4)]), null);
  assert.equal(compare([c(3), c(4)]), 1);
  assert.equal(compare([c(4, { steps: 2 }), c(4, { steps: 40 })]), "even", "fewer moves win nothing");
  assert.equal(compare([c(4), c(4, { foul: true })]), 0);
  assert.equal(compare([c(4), c(0, { unfinished: true })]), null);
  const { store } = guild();
  for (const bad of ["{", "[]", '{"matches":5}', '{"matches":[null,5,{},{"quest":"shop-sign"}]}']) { writeFileSync(join(store.root, "sparring.json"), bad); assert.deepEqual(pastMatches(store), []); }
  writeFileSync(join(store.root, "sparring.json"), JSON.stringify({ matches: [{ id: "x\n\ny", at: "t", quest: "shop-sign", kind: "heroes", better: 0, corners: [{ name: "a".repeat(99), passed: 1e9 }, { passed: "5" }] }] }));
  const [m] = pastMatches(store);
  assert.equal(m.corners[0].name.length, 24); assert.equal(m.corners[0].passed, 3); assert.equal(m.corners[1].passed, 0);
});

test("in the browser game a match starts only for the number of AI runs shown, and never beside a battle", async () => {
  const { dir, store } = guild(hero("ann"), hero("sim", { adapter: "mock", adapterConfig: { pace: "400" } }));
  const w = store.load();
  w.enemies.push({ id: "q1", name: "Fix it", kind: "goblin", level: 1, description: "", status: "lurking", approved: true, budget: { gold: 1, maxTurns: 4 }, criteria: [{ id: "a", description: "a", met: false }] });
  store.save(w);
  const server = await startPlay(dir, 0), url = new URL(server.url), token = url.searchParams.get("t")!;
  const busy = async () => (await fetch(`${url.origin}/api/busy`, { headers: { "x-fcrpg-token": token } })).json();
  const cmd = async (b: Record<string, unknown>) => await (await fetch(`${url.origin}/api/cmd`, { method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify(b) })).json() as { ok: boolean; message: string };
  const ground = async () => await (await fetch(`${url.origin}/api/spar`, { headers: { "x-fcrpg-token": token } })).json() as { busy: boolean; match: { done: boolean } | null; heroes: Array<{ id: string }>; quests: Array<Record<string, unknown>>; past: unknown[] };
  try {
    assert.equal((await fetch(`${url.origin}/api/spar`)).status, 403, "needs the play key");
    const g = await ground();
    assert.deepEqual(g.heroes.map((h) => h.id), ["ann", "sim", "pell"]);
    assert.equal(g.quests[0].practice, undefined, "the prepared fight isn't given away");
    const from = starts().length;
    const state = await (await fetch(`${url.origin}/api/state`, { headers: { "x-fcrpg-token": token } })).json();
    const expectedPlan = state.quests.find((q: { id: string }) => q.id === "q1").planKey;
    assert.match((await cmd({ cmd: "spar", quest: "shop-sign", heroes: ["ann"], aiRuns: 0 })).message, /different number of AI runs/);
    assert.equal(starts().length, from);
    assert.equal((await cmd({ cmd: "spar", quest: "shop-sign", heroes: ["sim"] })).ok, true);
    assert.deepEqual(await busy(), { busy: true });
    assert.match((await cmd({ cmd: "battle", id: "q1", expectedPlan, party: ["sim"] })).message, /Sparring Ground/);
    assert.match((await cmd({ cmd: "spar", quest: "shop-sign", heroes: ["sim"] })).message, /already on/);
    await waitFor(async () => !(await ground()).busy, 15000, "the match");
    assert.deepEqual(await busy(), { busy: false });
    assert.equal((await ground()).past.length, 1);
    // Ann needs a CLI for the run-count check above. The sparring stand-in
    // can't judge or debrief a regular battle, so use a separate mock judge.
    const roster = store.load();
    roster.party.find((c) => c.id === "ann")!.adapter = "mock";
    store.save(roster);
    assert.equal((await cmd({ cmd: "battle", id: "q1", expectedPlan, party: ["sim"] })).ok, true, "and then a battle can start");
    assert.deepEqual(await busy(), { busy: true });
    assert.match((await cmd({ cmd: "spar", quest: "shop-sign", heroes: ["sim"] })).message, /battle is under way/);
    await waitFor(async () => !(await (await fetch(`${url.origin}/api/state`, { headers: { "x-fcrpg-token": token } })).json() as { fighting: string | null }).fighting, 15000, "the battle");
    assert.equal(store.load().battles.find((b) => b.enemyId === "q1")?.verdict.judgedBy, "ann");
    assert.equal(starts().length, from, "neither the match nor the battle launches the CLI");
  } finally { server.close(); }
});

test("a new player walks up to the training dummy and wins a first fight with the keyboard alone", { skip: skipBrowser }, async () => {
  const { dir } = guild(), server = await startPlay(dir, 0);
  const press = (key: string) => `window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`;
  try {
    const isolatedPath = process.env.PATH;
    await withGame(server.url, async (page) => {
      await page("G.pref('town.x', '876'), G.pref('town.y', '322'), G.go('town')");
      await page(press("e")); await page(press("Enter"));
      await waitFor(async () => Boolean(await page("document.querySelector('.spar-rows')")), 5000, "the ground");
      assert.match(String(await page("document.querySelector('#scene').innerText")), /Nothing\. A practice hero[\s\S]*no XP/);
      for (let i = 0; i < 3; i++) await page(press("ArrowDown"));
      await page(press("Enter"));
      await waitFor(async () => /met all 3 conditions/.test(String(await page("document.querySelector('#scene').innerText"))), 20000, "the win");
      assert.match(String(await page("document.querySelector('#scene').innerText")), /5 turns · 1 file changed · /);
      await page(press("Enter"));
      await waitFor(async () => (await page("G.current()")) === "setup", 5000, "the way on: a party of your own");
    }, browserPath);
    assert.equal(process.env.PATH, isolatedPath, "only Chrome gets the system path");
  } finally { server.close(); }
});
