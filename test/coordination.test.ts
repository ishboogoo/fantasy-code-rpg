import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { ADAPTERS } from "../src/adapters/index.ts";
import { AskBook } from "../src/asks.ts";
import { battle, undoBattle } from "../src/battle.ts";
import { CheckpointBook } from "../src/commands.ts";
import { startPlay } from "../src/play.ts";
import { activeBattle, claimProject } from "../src/project.ts";
import { Store } from "../src/store.ts";
import type { Character } from "../src/types.ts";
import { testEnv } from "./support/fake-cli.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const reply = (output: string) => ({ output, costGold: 0, costMp: 0, turns: 1 });

function project(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "guild-team-"));
  testEnv(t, "FCRPG_INSTANCES", mkdtempSync(join(tmpdir(), "guild-turns-")));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: dir });
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "Start", "--allow-empty");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.settings = { playStyle: "adventurer" };
  for (const [id, job] of [["maker", "fighter"], ["helper", "cleric"]] as const) {
    w.party.push({ id, name: id, job, adapter: "mock", tier: 2, level: 8, xp: 0, totalXp: 0, status: [], records: {}, recruitedAt: "" });
  }
  for (const id of ["one", "two"]) w.enemies.push({ id, name: id, description: "Write a note", level: 1, kind: "slime", status: "lurking",
    criteria: [{ id: "ok", description: "Correct note", met: false, proof: "human" }], budget: { gold: 1 } });
  store.save(w);
  return { dir, store, w };
}

async function session(t: TestContext, dir: string) {
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  // Synchronous CLI checks can block this test's server past its idle timeout.
  // A fresh socket keeps the next observation about the writer, not the pool.
  const url = new URL(server.url), headers = { "x-fcrpg-token": url.searchParams.get("t")!, connection: "close" };
  const state = async () => await (await fetch(url.origin + "/api/state", { headers })).json() as {
    fighting: string | null; quests: Array<{ id: string; planKey: string; approved: boolean }>;
  };
  const plan = async (id: string) => (await state()).quests.find(q => q.id === id)!.planKey;
  const post = async (body: object) => await (await fetch(url.origin + "/api/cmd",
    { headers, method: "POST", body: JSON.stringify(body) })).json() as { ok: boolean; message: string };
  const cmd = async (cmd: string, id: string, party = ["maker"]) => post({ cmd, id, party,
    expectedPlan: cmd === "approve" || cmd === "battle" ? await plan(id) : undefined });
  return { state, cmd, post, plan };
}

async function until(done: () => Promise<boolean>) {
  const end = Date.now() + 20_000;
  while (!await done()) {
    if (Date.now() > end) assert.fail("timed out waiting for the game");
    await delay(40);
  }
}

test("a second War Room cannot overwrite, approve, replan or launch a different team's plan", async t => {
  const { dir, store, w } = project(t);
  const q = w.enemies[0];
  q.approved = false;
  q.parts = [{ id: "first", name: "Draft", criteria: ["ok"] }, { id: "second", name: "Check", criteria: [] }];
  store.save(w);
  const a = await session(t, dir), b = await session(t, dir);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("Note ready."));
  const id = q.id, original = await a.plan(id);
  const save = (expectedPlan: string, owner: string, after: string[]) => ({
    cmd: "teamPlan", id, expectedPlan, owners: [{ condition: "ok", owner }],
    after: [{ id: "first", after: [] }, { id: "second", after }],
  });
  const depart = (expectedPlan?: string) => ({ cmd: "battle", id, expectedPlan, party: ["maker", "helper"], formation: "relay" });
  const stale = async (body: object) => {
    const result = await a.post(body);
    assert.equal(result.ok, false);
    assert.match(result.message, /plan changed/i);
  };
  assert.equal(original, await b.plan(id));
  await stale({ cmd: "approve", id });
  await stale({ cmd: "approve", id, expectedPlan: await a.plan("two") });
  assert.equal((await b.post(save(original, "helper", ["first"]))).ok, true);
  const saved = store.load();
  assert.equal(saved.enemies[0].criteria[0].owner, "helper");
  assert.deepEqual(saved.enemies[0].parts![1].after, ["first"]);
  await stale(save(original, "maker", []));
  await stale({ cmd: "approve", id, expectedPlan: original });
  await stale({ cmd: "plan", id, expectedPlan: original });
  assert.deepEqual(store.load(), saved);
  const updated = await a.plan(id);
  assert.equal((await b.cmd("approve", id)).ok, true);
  const firstApproval = await a.plan(id);
  // The assignment and IDs stay the same. Only the order of the two parts changes.
  assert.equal((await b.post(save(firstApproval, "helper", []))).ok, true);
  assert.equal((await b.cmd("approve", id)).ok, true);
  const current = await a.plan(id);
  await stale(depart(firstApproval));
  await stale(depart(updated));
  await stale(depart());
  assert.equal(run.mock.callCount(), 0);
  assert.equal(store.load().battles.length, 0);
  assert.equal((await b.cmd("approve", "two")).ok, true, "an unrelated quest stays independent");
  assert.equal((await a.post(depart(current))).ok, true);
  await until(async () => !(await a.state()).fighting);
  assert.ok(run.mock.callCount() > 0);
  assert.equal(store.load().battles[0].review, "pending");
});

test("planning on another device invalidates an old approval even when the goal IDs are unchanged", async t => {
  const { dir, store, w } = project(t);
  w.enemies[0].approved = false;
  w.enemies[0].plan = "First proposal";
  store.save(w);
  const a = await session(t, dir), b = await session(t, dir);
  t.mock.method(ADAPTERS.mock, "run", async () => reply("Second proposal"));
  const id = "one", expectedPlan = await a.plan(id);
  const plan = await b.post({ cmd: "plan", id, expectedPlan });
  assert.equal(plan.ok, true, plan.message);
  assert.equal(store.load().enemies[0].plan, "Second proposal");
  const old = await a.post({ cmd: "approve", id, expectedPlan });
  assert.equal(old.ok, false);
  assert.equal(store.load().enemies[0].approved, false);
  assert.equal((await a.cmd("approve", id)).ok, true);
  assert.equal(store.load().enemies[0].approved, true);
});

test("two game servers and the CLI share one project writer through the last save", async (t) => {
  const { dir, store } = project(t);
  const first = await session(t, dir), second = await session(t, dir);
  let finish!: () => void;
  let hold = new Promise<void>((resolve) => { finish = resolve; });
  let turns = 0;
  t.mock.method(ADAPTERS.mock, "run", async ({ prompt, cwd }: Parameters<typeof ADAPTERS.mock.run>[0]) => {
    if (prompt.startsWith("[DEBRIEF]")) return reply("");
    turns++;
    await hold;
    writeFileSync(join(cwd, "draft.txt"), "draft");
    return reply("Note ready.");
  });
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8", windowsHide: true });
  assert.equal((await first.cmd("battle", "one")).ok, true);
  try {
    await until(async () => turns === 1);
    assert.equal((await second.cmd("battle", "two")).ok, false);
    assert.equal((await second.state()).fighting, "one", "the other window can watch");
    assert.equal((await second.cmd("closeQuest", "two")).ok, false);
    assert.equal(run("battle", "two", "--party", "maker").status, 1);
    assert.equal(run("fund", "1").status, 1);
    assert.equal(run("party").status, 0);
    assert.equal(run("asks").status, 0);
    assert.equal(turns, 1);
  } finally {
    finish();
    await until(async () => !(await first.state()).fighting && !(await second.state()).fighting);
  }
  const waiting = store.load().battles[0];
  hold = new Promise<void>((resolve) => { finish = resolve; });
  assert.equal((await second.cmd("battle", "two")).ok, true);
  try {
    await until(async () => turns === 2);
    assert.equal((await first.cmd("keep", waiting.id)).ok, false);
    assert.equal(run("undo", waiting.id).status, 1);
    assert.ok(existsSync(waiting.instance!.path));
    assert.equal(existsSync(join(dir, "draft.txt")), false);
  } finally {
    finish();
    await until(async () => !(await second.state()).fighting);
  }
  const reports = store.load().battles;
  assert.deepEqual(reports.map((r) => [r.enemyId, r.review]), [["one", "pending"], ["two", "pending"]]);
  assert.equal((await first.cmd("undo", reports[0].id)).ok, true);
  assert.equal(run("undo", reports[1].id).status, 0);
  assert.deepEqual(store.load().battles.map((r) => r.review), ["undone", "undone"]);
});

test("a CLI battle can be watched and answered, and a killed writer does not strand the project", async (t) => {
  const { dir, store } = project(t);
  const game = await session(t, dir);
  const other = await session(t, project(t).dir);
  const book = new CheckpointBook(store.chronicleDir);
  const run = () => spawn(process.execPath, [cli, "battle", "one", "--party", "maker", "--interactive"],
    { cwd: dir, windowsHide: true, stdio: "ignore" });
  for (const interrupt of [true, false]) {
    const prior = new Set(book.waiting().map((c) => c.id));
    const child = run();
    const exit = once(child, "exit");
    try {
      const current = () => book.waiting().find((c) => !prior.has(c.id));
      await until(async () => !!current() || child.exitCode !== null);
      const checkpoint = current();
      assert.ok(checkpoint, "the CLI reached a save point");
      assert.equal((await game.state()).fighting, "one");
      assert.equal((await game.cmd("battle", "two")).ok, false);
      assert.equal((await other.cmd("approve", "two")).ok, true, "a different project stays available");
      if (interrupt) child.kill("SIGKILL");
      else assert.equal((await game.cmd("checkpoint", checkpoint.id)).ok, true);
      const [code] = await exit;
      if (!interrupt) assert.equal(code, 0);
    } finally {
      if (child.exitCode === null && child.signalCode === null) { child.kill("SIGKILL"); await exit; }
    }
    assert.equal((await game.state()).fighting, null);
    assert.equal((await game.cmd("approve", "two")).ok, true);
    assert.equal(store.load().battles.length, interrupt ? 0 : 1);
    if (interrupt) {
      const draft = store.load().recoveries?.[0];
      assert.ok(draft?.revision, "the stopped writer left its confirmed save point");
      assert.equal((await game.cmd("battle", "one", ["maker"])).ok, false, "retry requires a player decision");
      execFileSync(process.execPath, [cli, "recover", "one", "--discard", draft.id, "--yes"], { cwd: dir });
      assert.equal(book.waiting().length, 0, "the expired checkpoint cannot ask again");
    }
  }
});

test("watching a project during repeated handoffs cannot strand the writer", async () => {
  const root = mkdtempSync(join(tmpdir(), "guild-watch-"));
  const workers = Array.from({ length: 2 }, () => new Worker(new URL("./support/watch-project.ts", import.meta.url), { workerData: root }));
  try {
    await Promise.all(workers.map((worker) => once(worker, "message")));
    for (let i = 0; i < 50; i++) {
      const release = claimProject(root, "one");
      try { assert.equal(activeBattle(root), "one"); }
      finally { release(); }
    }
    assert.equal(activeBattle(root), null);
  } finally { await Promise.all(workers.map((worker) => worker.terminate())); }
});

test("a stale reply or timeout cannot replace a player's answer from another session", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "guild-answers-"));
  const player = new AskBook(root), other = new AskBook(root);
  const ask = player.create({ hero: "maker", need: "write", move: "FORGE", tool: "Edit", target: "notes.md", reason: "edit" });
  // Both windows saw the same waiting question before the first answer landed.
  t.mock.method(other, "get", () => ask);
  player.decide(ask.id, "deny");
  assert.throws(() => other.decide(ask.id, "allow"), /already answered/);
  assert.equal((await other.wait(ask.id, 0)).status, "decided");
  assert.equal(player.get(ask.id)?.decision, "deny");

  const first = new CheckpointBook(root), second = new CheckpointBook(root);
  const cp = first.create({ hero: "maker", battle: "battle", quest: "one", turn: 1, sha: "abc",
    commands: ["continue", "guard"], bench: [], lockable: ["notes.md"], statuses: [] });
  t.mock.method(second, "get", () => cp);
  first.decide(cp.id, "guard", { files: ["notes.md"] });
  assert.throws(() => second.decide(cp.id, "continue"), /already answered/);
  assert.equal((await second.wait(cp.id, 0)).decision, "guard");
  assert.deepEqual(first.get(cp.id)?.files, ["notes.md"]);
});

test("failed battle preparation leaves the guild free to try again", async (t) => {
  const { dir } = project(t);
  const a = await session(t, dir);
  assert.equal((await a.cmd("battle", "one", ["missing"])).ok, false);
  assert.equal((await a.state()).fighting, null);
  assert.equal((await a.cmd("approve", "two")).ok, true);
});

test("a cleanup helper cannot judge the work it edited, even on a later revision", async (t) => {
  const { w, store, dir } = project(t);
  w.enemies[0].criteria[0].proof = "judge";
  const judges: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ character, cwd, prompt }: Parameters<typeof ADAPTERS.mock.run>[0]) => {
    if (prompt.startsWith("[JUDGE]")) { judges.push(character.id); return reply('{"verdicts":{"ok":true},"quality":1}'); }
    writeFileSync(join(cwd, character.id + ".txt"), "edited");
    return reply(character.id === "maker" ? "Cannot find module example" : "Fixed it.");
  });
  const opts = { world: w, store, cwd: dir, enemyId: "one", partyIds: ["maker"], judge: { kind: "auto" as const } };
  const first = await battle(opts);
  assert.ok(existsSync(join(first.instance!.path, "helper.txt")));
  assert.deepEqual(judges, [], "with nobody independent the player decides");
  assert.deepEqual(first.awaitingYou, ["ok"]);
  assert.deepEqual(first.participants, ["maker", "helper"]);
  assert.deepEqual(first.party.map((p) => p.characterId), ["maker"], "cleanup does not change XP shares");
  const extra = (id: string): Character => ({ ...w.party[0], id, name: id, job: "bard", records: {} });
  w.party.push(extra("revision"), extra("referee"));
  store.save(w);
  const next = store.load();
  await assert.rejects(battle({ ...opts, world: next, partyIds: ["revision"], judge: { kind: "character", id: "helper" },
    again: { battle: first.id, notes: [] } }), /Anti-cheat/);
  const revised = await battle({ ...opts, world: next, partyIds: ["revision"], again: { battle: first.id, notes: [] } });
  assert.deepEqual(judges, ["referee"]);
  assert.equal(revised.verdict.judgedBy, "referee");
  await undoBattle(next, store, revised.id, dir);
});
