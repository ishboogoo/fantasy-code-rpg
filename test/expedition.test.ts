import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle } from "../src/battle.ts";
import { expeditions } from "../src/expedition.ts";
import { notebook, type Plan } from "../src/notebook.ts";
import { recommendParty } from "../src/party.ts";
import { startPlay } from "../src/play.ts";
import { questQueue, setPrerequisites } from "../src/queue.ts";
import { recruit } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { reviewGoal, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

function guild(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-expedition-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  testEnv(t, "FCRPG_INSTANCES", join(root, "copies"));
  const dir = join(root, "project");
  execFileSync("git", ["init", "-q", "-b", "main", dir], { windowsHide: true });
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false",
    "commit", "--allow-empty", "-qm", "Initial"], { cwd: dir, windowsHide: true });
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const job of ["fighter", "mage", "cleric", "bard"] as const) recruit(w, job, "mock", job, { tier: 2 });
  recruit(w, "rest", "mock", "mage", { tier: 2, status: ["resting"] });
  recruit(w, "advisor", "openai-compatible", "mage", { tier: 2 });
  store.save(w);
  let plan: Plan;
  const ref = () => ({ scope: "guild", id: plan?.id, revision: plan?.revision });
  function note(action: string, data: object, pin = false) {
    plan = notebook(dir, w, { ...ref(), action, ...data }, "en").book!.plans[0];
    if (pin) note("pin", { line: plan.lines.at(-1)!.id, pinned: true });
  }
  note("create", { title: "Private working title" });
  note("add", { kind: "option", job: "mage", text: "Private waiting list" });
  note("add", { kind: "decision", job: "fighter", text: "Allow one booking" }, true);
  const api = expeditions(dir, store);
  const propose = () => api.propose(w, ref());
  const review = (steps: unknown = propose().steps) => api.review(w, { ...ref(), steps });
  const accept = (ticket: string) => api.approve(w, { ticket, confirm: true });
  return { w, dir, store, note, ref, api, propose, review, accept };
}

test("the Tavern proposes a fork and join using only selected pins, with editable roles and independent proof", async t => {
  const { w, store, note, propose, review, accept } = guild(t);
  note("draw", { sketch: { kind: "diagram", title: "Wire", items: [
    ["step", "Request", 0, 1, 7, 2], ["store", "Record", 16, 1, 8, 2]], arrows: [[1, 2]] } }, true);
  note("draw", { sketch: { kind: "mockup", title: "Layout", items: [
    ["heading", "Seats", 0, 0, 8, 2], ["button", "Go", 12, 2, 4, 1]], arrows: [] } }, true);
  note("guide", { guide: { title: "Rehearsal", steps: [
    { action: "Open the browser", expect: "A window", stuck: "Look in the task bar" }] } }, true);
  note("add", { kind: "check", job: "cleric", text: "Verify double booking" }, true);
  const proposal = propose();
  assert.doesNotMatch(JSON.stringify(proposal), /Private/);
  assert.deepEqual(proposal.steps.map(s => s.after), [[], [1], [2], [2], [2, 3, 4]]);
  assert.deepEqual(proposal.steps.map(s => s.lead), ["mage", "fighter", "bard", "bard", "cleric"]);
  const steps = proposal.steps;
  Object.assign(steps[2], { lead: "fighter", title: "Check the screen", pins: [3], goal: "Review the release", check: "ignored" });
  const { rows, ticket } = review(steps);
  assert.ok(rows[2].risks.length);
  assert.match(rows[2].request, /Layout/);
  assert.doesNotMatch(rows[2].request, /Wire|Allow one booking|Rehearsal/);
  assert.match(rows.at(-1)!.request, /Verify double booking/);
  assert.equal(store.load().enemies.length, 0);
  steps[2].goal = "Not approved";
  const { ids } = await accept(ticket);
  const saved = store.load();
  assert.deepEqual(ids, rows.map(r => r.id));
  assert.deepEqual(saved.enemies.map(q => q.request), rows.map(r => r.request));
  assert.deepEqual(saved.enemies[4].requires, ids.slice(1, 4));
  for (const q of saved.enemies) {
    assert.equal(q.approved, false);
    assert.deepEqual(q.criteria.map(k => k.proof), ["judge", "human"]);
    assert.ok(q.criteria.every(k => !k.check && !k.met));
  }
  assert.equal(saved.battles.length, 0);
  assert.equal(saved.treasury.spent, 0);
  assert.deepEqual(propose().existing, ids);
  assert.throws(() => review(), /already/);
  await assert.rejects(accept(ticket), /expired/);
  w.enemies[2].approved = true;
  setPrerequisites(w, w.enemies[2], [ids[0]], [ids[1]]);
  assert.equal(w.enemies[2].approved, false);
});

test("bad links, empty drafts, missing permissions and oversized requests cannot partially queue work", t => {
  const { w, store, propose, review, note } = guild(t);
  const { steps } = propose();
  for (const bad of [{ after: [2] }, { after: [1, 1] }, { after: [0] }, { pins: [-1] }, { pins: [2] },
    { type: "constructor" }, { review: " " }, { goal: "x".repeat(601) }, { lead: "rest" }, { lead: "advisor" }]) {
    assert.throws(() => review([steps[0], { ...steps[1], ...bad }]));
  }
  assert.throws(() => review(steps.map(s => ({ ...s, pins: [] }))));
  assert.throws(() => review(steps.map(s => ({ ...s, after: [] }))));
  assert.throws(() => review(Array(9).fill(steps[0])));
  w.party = [];
  assert.ok(propose().steps.every(s => !s.lead));
  for (let i = 0; i < 4; i++) note("add", { kind: "note", job: "mage", text: "x".repeat(960) }, true);
  const large = propose().steps;
  large[0].goal = "x".repeat(200);
  assert.throws(() => review(large), /too long/);
  assert.equal(store.load().enemies.length, 0);
});

test("declined, stale, paused and expired reviews never create quests", async t => {
  const { w, api, store, review, note, accept } = guild(t);
  const first = review().ticket;
  await assert.rejects(api.approve(w, { ticket: first }), /expired/);
  note("add", { kind: "option", job: "mage", text: "Alternate" });
  await assert.rejects(accept(first), /changed/);
  const second = review().ticket;
  w.party[0].name = "New name";
  await assert.rejects(accept(second), /expired/);
  const third = review().ticket;
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now + 301_000);
  await assert.rejects(accept(third), /expired/);
  clock.mock.restore();
  const last = review().ticket;
  store.pause();
  await assert.rejects(accept(last), /expired/);
  assert.equal(store.load().enemies.length, 0);
});

test("two open guilds cannot trade previews or enqueue the same proposal twice", async t => {
  const { dir, store, ref, propose } = guild(t);
  const a = await startPlay(dir), b = await startPlay(dir);
  t.after(() => { a.close(); b.close(); });
  async function cmd(address: string, body: object) {
    const url = new URL(address);
    const response = await fetch(url.origin + "/api/cmd", { method: "POST",
      headers: { "x-fcrpg-token": url.searchParams.get("t")! }, body: JSON.stringify(body) });
    return response.json();
  }
  const request = { cmd: "reviewQuests", ...ref(), steps: propose().steps };
  const first = await cmd(a.url, request), second = await cmd(b.url, request);
  const confirm = (ticket: string) => ({ cmd: "approveChain", ticket, confirm: true });
  assert.ok(first.ticket && second.ticket);
  assert.equal((await cmd(b.url, confirm(first.ticket))).ok, false);
  const both = await Promise.all([cmd(a.url, confirm(first.ticket)), cmd(b.url, confirm(second.ticket))]);
  assert.equal(both.filter(v => v.ok).length, 1);
  assert.equal(store.load().enemies.length, 3);
});

test("the assigned scout cannot judge, and a dependent quest waits for a reviewed Keep and its own approval", async t => {
  const { w, dir, store, review, accept } = guild(t);
  const { ids } = await accept(review().ticket);
  const [first, second] = w.enemies;
  assert.equal(recommendParty(w, first).members[0].id, "mage");
  const run = (n: number, judge: string) => battle({ world: w, enemyId: ids[n], store, cwd: dir,
    partyIds: [n ? "fighter" : "mage"], judge: { kind: "character", id: judge } });
  const calls = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => ({
    output: req.prompt.startsWith("[JUDGE]") ? '{"verdicts":{"deliver":true},"quality":1}' : "Current flow and entry points",
    costGold: 0, costMp: 0, turns: 1,
  }));
  await assert.rejects(run(0, "cleric"), /approval/);
  first.approved = true;
  await assert.rejects(run(0, "mage"), /judge/);
  assert.equal(calls.mock.callCount(), 0);
  const report = await run(0, "cleric");
  assert.equal(report.verdict.judgedBy, "cleric");
  assert.deepEqual(report.awaitingYou, ["review"]);
  assert.equal(report.review, "pending");
  const state = async () => (await questQueue(w, store)).rows.find(r => r.id === second.id)!.state;
  assert.equal(await state(), "blocked");
  await assert.rejects(keepBattle(w, store, report.id, dir), /check each goal/i);
  const before = structuredClone(first.criteria);
  const draft = await vaultView(w, report.id, dir);
  const view = await reviewGoal(w, report.id, dir, false, draft.key, "review", "yes");
  assert.deepEqual(first.criteria, before);
  assert.equal(report.review, "pending");
  assert.equal(await state(), "blocked");
  await keepBattle(w, store, report.id, dir, false, undefined, { key: view.key });
  assert.equal(await state(), "approval");
  await assert.rejects(run(1, "mage"), /approval/);
});

test("the player can edit a proposal, cancel review and queue the exact preview in the browser", { skip: skipBrowser }, async t => {
  const { dir, store } = guild(t);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 10000, s);
    async function click(box: string, key: string) {
      const s = `document.querySelector('${box} [data-act="${key}"]:not(:disabled)')`;
      await wait(s); await page(s + ".click()");
    }
    await page("G.go('table').then(()=>true)");
    await click(".rt-right", "resume");
    await click(".rt-right", "preview");
    await click(".rt-right", "chain");
    await click(".chain-left", "add");
    await click(".chain-left", "remove");
    await click(".chain-left", "step");
    await page("(()=>{const f=document.querySelector('.chain-fields input'); f.value='Map seats'; f.dispatchEvent(new Event('input'))})()");
    await click(".chain-head", "preview");
    await click(".chain-head", "edit");
    assert.equal(store.load().enemies.length, 0);
    await click(".chain-head", "preview");
    await click(".chain-head", "approve");
    await wait("document.querySelector('.chain-owner')");
    assert.match(String(await page("document.querySelector('.queue-detail').innerText")), /Map seats/);
    assert.equal(store.load().enemies.length, 3);
    await page("document.querySelector('.queue-actions button').click()");
    await wait("G.current()==='warroom' && document.querySelector('.slot')?.innerText.includes('mage')");
    assert.equal(store.load().battles.length, 0);
  });
});
