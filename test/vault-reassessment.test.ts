import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle } from "../src/battle.ts";
import { questQueue } from "../src/queue.ts";
import { previewAssessment, reassess } from "../src/reassessment.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { recheckBattle, reviewGoal, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";

async function combinedDraft(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-reassess-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(root, "copies"));
  const cwd = join(root, "project");
  mkdirSync(cwd);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", windowsHide: true }).trim();
  git("init", "-q", "-b", "main");
  writeFileSync(join(cwd, "verify.cjs"), "if (!require('node:fs').existsSync('widget.txt')) process.exitCode = 1;");
  git("add", "verify.cjs");
  const move = (state: string) => {
    writeFileSync(join(cwd, "setting.txt"), state);
    git("add", "setting.txt");
    git("commit", "-qm", state);
    return git("rev-parse", "HEAD");
  };
  move("original");
  const store = new Store(cwd);
  store.init();
  const w = store.load();
  w.party.push(newCharacter("Maker", "mock", "fighter", { tier: 2, level: 8 }));
  for (const name of ["First", "Second"]) w.party.push(newCharacter(name, "mock", "mage", { tier: 1 }));
  w.enemies.push({
    id: "widget", name: "Add widget", description: "Make a widget", status: "lurking", kind: "golem",
    level: 1, budget: { gold: 1 }, approved: true, criteria: [
      { id: "works", description: "Widget exists", proof: "command", check: "node verify.cjs", met: false },
      { id: "fit", description: "Fits the layout", proof: "judge", met: false },
      { id: "looks", description: "Do you like it?", proof: "human", met: false },
    ],
  }, {
    id: "next", name: "Use widget", description: "Use the widget", status: "lurking", kind: "golem",
    level: 1, budget: { gold: 1 }, requires: ["widget"], criteria: [{ id: "use", description: "Use it", met: false }],
  });
  store.save(w);
  const yes = '{"verdicts":{"fit":true}}';
  const replies = { second: yes, onRead: () => {} };
  const calls: AdapterRequest[] = [];
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    calls.push(req);
    if (req.prompt.startsWith("[JUDGE]")) {
      replies.onRead();
      const output = req.character.id === "second" ? replies.second : yes;
      return { output, turns: 1, costGold: 0, costMp: 0 };
    }
    assert.equal(req.character.id, "maker");
    writeFileSync(join(req.cwd, "widget.txt"), "draft");
    return { output: "Finished\nDONE: fit", turns: 1, costGold: 0, costMp: 0 };
  });
  const b = await battle({ world: w, store, cwd, enemyId: "widget", partyIds: ["maker"], judge: { kind: "auto" } });
  assert.equal(b.verdict.outcome, "victory");
  assert.equal(b.review, "pending");
  assert.deepEqual(b.vault?.votes, [{ id: "fit", yes: 2, received: 2, expected: 2 }]);
  // A prior helper can be in the authorship history without appearing in the final lineup.
  w.party.push(newCharacter("Helper", "mock", "cleric", { tier: 2 }));
  b.participants = [...(b.participants ?? ["maker"]), "helper"];
  store.save(w);
  calls.length = 0;
  const view = () => vaultView(w, b.id, cwd);
  const preview = (key: string) => previewAssessment(w, store, b.id, cwd, false, key);
  const send = (key: string, ticket: string) => reassess(w, store, b.id, cwd, false, key, ticket);
  const answer = (key: string) => reviewGoal(w, b.id, cwd, false, key, "looks", "yes");
  const keep = (key: string, partial = false) => keepBattle(w, store, b.id, cwd, false, undefined, { key, partial });
  const dependent = async () => (await questQueue(w, store)).rows.find(r => r.id === "next")?.state;
  const head = move("updated");
  const moved = await view();
  assert.ok(moved.needsCheck);
  await assert.rejects(preview(moved.key));
  const checked = await recheckBattle(w, store, b.id, cwd, false, moved.key);
  assert.ok(checked.combined && !checked.needsCheck && !checked.complete);
  assert.equal(checked.goals.find(g => g.id === "works")?.passed, true);
  assert.equal(checked.goals.find(g => g.id === "fit")?.met, false);
  assert.equal(calls.length, 0);
  store.save(w);
  return { w, store, cwd, git, head, b, calls, replies, move, checked, view, preview, send, answer, keep, dependent };
}

test("only the approved independent readers see the combined draft, and only Keep unlocks the next quest", async t => {
  const { w, store, cwd, git, head, b, calls, checked, preview, send, answer, keep, dependent } = await combinedDraft(t);
  const reviewed = await answer(checked.key);
  assert.equal(reviewed.complete, false);
  await assert.rejects(keep(reviewed.key), /unfinished/);
  const plan = await preview(reviewed.key);
  assert.deepEqual(plan.readers.map(r => r.id).sort(), ["first", "second"]);
  assert.ok(plan.readers.every(r => r.destination && r.gold >= 0 && r.mp >= 0));
  assert.match(plan.prompt, /Fits the layout/);
  assert.equal(calls.length, 0);
  const result = await send(reviewed.key, plan.ticket);
  assert.deepEqual(calls.map(r => r.character.id).sort(), ["first", "second"]);
  for (const request of calls) {
    assert.equal(request.prompt, plan.prompt);
    assert.equal(request.desk, true);
    assert.equal(request.permissions.write, false);
  }
  assert.deepEqual(result.goals.find(g => g.id === "fit")?.vote, { id: "fit", yes: 2, received: 2, expected: 2 });
  assert.equal(result.goals.find(g => g.id === "looks")?.answer, "yes");
  assert.ok(result.complete);
  assert.notEqual(result.key, reviewed.key);
  await assert.rejects(send(result.key, plan.ticket));
  assert.equal(calls.length, 2);
  assert.equal(b.review, "pending");
  assert.equal(w.enemies[0].criteria.find(c => c.id === "looks")?.met, false);
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.ok(!existsSync(join(cwd, "widget.txt")));
  assert.equal(await dependent(), "blocked");
  store.save(w);
  const saved = store.load();
  const reopened = await vaultView(saved, b.id, cwd);
  assert.ok(reopened.complete);
  await keepBattle(saved, store, b.id, cwd, false, undefined, { key: reopened.key });
  assert.equal(readFileSync(join(cwd, "widget.txt"), "utf8"), "draft");
  assert.equal(git("rev-parse", "HEAD"), result.revision);
  assert.equal((await questQueue(saved, store)).next, "next");
});

test("a preview cannot authorize changed answers, a different panel or a hero acting for the player", async t => {
  const { w, calls, checked, preview, send, answer } = await combinedDraft(t);
  const plan = await preview(checked.key);
  const current = await answer(checked.key);
  await assert.rejects(send(checked.key, plan.ticket));
  await assert.rejects(send(current.key, plan.ticket));
  const fresh = await preview(current.key);
  await assert.rejects(send(current.key, ""));
  w.enemies[0].approved = false;
  await assert.rejects(send(current.key, fresh.ticket));
  w.enemies[0].approved = true;
  const second = w.party.find(c => c.id === "second")!;
  second.status.push("resting");
  await assert.rejects(send(current.key, fresh.ticket));
  second.status.pop();
  testEnv(t, "FCRPG_CHARACTER", "maker");
  await assert.rejects(preview(current.key));
  await assert.rejects(send(current.key, fresh.ticket));
  assert.equal(calls.length, 0);
});

for (const [kind, response, received] of [["split", '{"verdicts":{"fit":false}}', 2], ["missing", "No readable reply", 1]] as const) {
  test(`a ${kind} vote leaves the goal unmet even after a human Yes and a partial Keep`, async t => {
    const { b, replies, checked, preview, send, answer, keep, dependent } = await combinedDraft(t);
    replies.second = response;
    const plan = await preview(checked.key);
    const result = await send(checked.key, plan.ticket);
    const fit = result.goals.find(g => g.id === "fit")!;
    assert.deepEqual(fit.vote, { id: "fit", yes: 1, received, expected: 2 });
    assert.equal(fit.ask, false);
    assert.equal(fit.met, false);
    const reviewed = await answer(result.key);
    assert.equal(reviewed.complete, false);
    await assert.rejects(keep(reviewed.key), /unfinished/);
    await keep(reviewed.key, true);
    assert.ok(b.vault?.partial);
    assert.notEqual(b.verdict.outcome, "victory");
    assert.equal(await dependent(), "blocked");
  });
}

test("a restart during a review shows the outstanding request without repeating it or accepting partial votes", async t => {
  const { checked, preview, send, replies, store, b, cwd, calls } = await combinedDraft(t);
  const ticket = (await preview(checked.key)).ticket;
  const snapshots: ReturnType<typeof store.load>[] = [];
  replies.onRead = () => { snapshots.push(store.load()); };
  await send(checked.key, ticket);
  assert.equal(snapshots.length, 2);
  const [first, second] = snapshots;
  const panel = (w: typeof first) => w.battles.find(v => v.id === b.id)!.vault!;
  assert.deepEqual(panel(first).pendingAssessment?.readers.map(r => r.status), ["reserved", "waiting"]);
  assert.deepEqual(panel(second).pendingAssessment?.readers.map(r => r.status), ["answered", "reserved"]);
  assert.equal(panel(second).pendingAssessment?.votes[0].received, 1);
  assert.equal(panel(second).assessment, undefined);
  assert.equal(panel(store.load()).pendingAssessment, undefined);
  assert.equal(panel(store.load()).assessment?.votes[0].received, 2);

  // Reopen the last durable save just before the second provider responded.
  store.save(second);
  const reopened = store.load();
  const view = await vaultView(reopened, b.id, cwd);
  assert.ok(view.interrupted && !view.complete);
  assert.equal(view.goals.find(g => g.id === "fit")?.met, false);
  assert.equal(view.readers?.[1].status, "reserved");
  await assert.rejects(reassess(reopened, store, b.id, cwd, false, view.key, ticket), /expired/);
  const next = await previewAssessment(reopened, store, b.id, cwd, false, view.key);
  assert.deepEqual(next.interrupted, view.readers);
  assert.notEqual(next.ticket, ticket);
  assert.equal(calls.length, 2);
  assert.equal(JSON.stringify(panel(reopened)).includes(next.prompt), false);
});

test("a project change during the first reply invalidates the assessment", async t => {
  const { checked, preview, send, move, replies, view, dependent, calls, b } = await combinedDraft(t);
  const plan = await preview(checked.key);
  replies.onRead = () => {
    replies.onRead = () => {};
    move("changed again");
  };
  await assert.rejects(send(checked.key, plan.ticket));
  assert.ok(calls.length > 0);
  const stale = await view();
  assert.ok(stale.needsCheck && !stale.complete);
  assert.equal(stale.goals.find(g => g.id === "fit")?.met, false);
  assert.equal(b.review, "pending");
  assert.equal(await dependent(), "blocked");
});

test("the CLI can preview without calling, ask once and still require the player's own answer", async t => {
  const { cwd, checked, store, b, git, head } = await combinedDraft(t);
  const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
  const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath, [cli, "assess", b.id, checked.key, ...args, "--json"],
    { cwd, encoding: "utf8", windowsHide: true }));
  const plan = run();
  assert.equal(plan.readers.length, 2);
  assert.equal(store.load().battles.at(-1)?.vault?.assessment, undefined);
  const report = run(plan.ticket);
  assert.equal(report.goals.find((g: { id: string }) => g.id === "fit").met, true);
  assert.equal(report.complete, false);
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.equal(store.load().battles.at(-1)?.review, "pending");
});

test("connected reviewers require an affordable, unchanged route. No files or charges go to a preview", async t => {
  const { w, checked, b, preview, send, store } = await combinedDraft(t);
  const [author, first, second] = w.party;
  author.adapter = "codex";
  await assert.rejects(preview(checked.key), /independent/);
  const cfg = { baseUrl: "http://127.0.0.1:19995/v1", priceIn: "1", priceOut: "2" };
  for (const c of [first, second]) Object.assign(c, { adapter: "openai-compatible", model: "fixture", adapterConfig: { ...cfg } });
  const calls: AdapterRequest[] = [];
  const before = w.treasury.spent;
  const reservations: number[] = [];
  t.mock.method(ADAPTERS["openai-compatible"], "run", async (req: AdapterRequest) => {
    calls.push(req);
    const saved = store.load();
    const active = saved.battles.at(-1)?.vault?.pendingAssessment?.readers.find(r => r.status === "reserved");
    if (active?.id === req.character.id && saved.treasury.spent > before) reservations.push(active.gold);
    return { output: '{"verdicts":{"fit":true}}', tokens: { input: 50, output: 25 },
      turns: 1, costGold: 0.0001, costMp: 0 };
  });
  w.treasury.gold = before;
  await assert.rejects(preview(checked.key), /Gold/);
  w.treasury.gold = before + 1;
  const changed = await preview(checked.key);
  first.adapterConfig!.priceIn = "5";
  await assert.rejects(send(checked.key, changed.ticket));
  const expired = await preview(checked.key);
  b.vault!.invitation!.until = 0;
  await assert.rejects(send(checked.key, expired.ticket));
  const fresh = await preview(checked.key);
  assert.equal(w.treasury.spent, before);
  assert.ok(fresh.amount > 0);
  assert.equal(calls.length, 0);
  assert.ok(!fresh.prompt.includes("DONE: fit"));
  assert.match(fresh.prompt, /updated/);
  const result = await send(checked.key, fresh.ticket);
  assert.equal(calls.length, 2);
  assert.deepEqual(reservations, fresh.readers.map(r => r.gold));
  assert.ok(calls.every(c => c.tavernTokens === fresh.tokens && c.prompt === fresh.prompt && c.desk));
  assert.equal(w.treasury.spent, +(before + 0.0002).toFixed(6));
  assert.equal(result.goals.find(g => g.id === "fit")?.met, true);
});
