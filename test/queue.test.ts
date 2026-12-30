import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { warRoom } from "../src/stages.ts";
import { battle, keepBattle, undoBattle } from "../src/battle.ts";
import { startPlay } from "../src/play.ts";
import { claimProject, editProject } from "../src/project.ts";
import { prerequisiteContext, questQueue, setPrerequisites, validateQueue } from "../src/queue.ts";
import { Store } from "../src/store.ts";
import { reviewGoal, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";
import { fileCheck } from "./support/checks.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const reply = (output: string) => ({ output, turns: 1, costGold: 0.15, costMp: 1 });

function project(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "guild-queue-"));
  testEnv(t, "FCRPG_INSTANCES", mkdtempSync(join(tmpdir(), "guild-copies-")));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=fixture@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, windowsHide: true });
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "Initial", "--allow-empty");
  const store = new Store(cwd);
  store.init();
  const w = store.load();
  for (const id of ["maker", "reader", "other"]) w.party.push({
    id, name: id, job: "fighter", adapter: "mock", tier: 2, level: 8, xp: 0, totalXp: 0, status: [],
    records: {}, recruitedAt: "", mp: { current: 5, max: 5, refillHours: 24, lastRefill: new Date().toISOString() },
  });
  for (const id of ["order", "camp", "map"]) w.enemies.push({
    id, name: id, description: "Quest " + id, kind: "slime", status: "lurking", level: 1,
    approved: true, budget: { gold: 1 }, criteria: [
      { id: "save", description: "Save the file", check: fileCheck(id + ".txt"), met: false },
      { id: "style", description: "Confirm result", proof: "human", met: false },
    ],
  });
  const [order, camp, map] = w.enemies;
  setPrerequisites(w, camp, ["order"], []);
  store.save(w);
  const queue = () => questQueue(w, store);
  const fight = (id: string, hero = "maker") => editProject(store.root, async () => {
    const report = await battle({ world: w, enemyId: id, store, cwd, partyIds: [hero], judge: { kind: "tests" } });
    store.save(w);
    return report;
  }, id);
  const reviewStyle = (id: string) => editProject(store.root, async () => {
    const report = w.battles.find(b => b.id === id)!;
    const quest = w.enemies.find(q => q.id === report.enemyId)!;
    const before = structuredClone(quest.criteria);
    const draft = await vaultView(w, id, cwd);
    const view = await reviewGoal(w, id, cwd, false, draft.key, "style", "yes");
    assert.deepEqual(quest.criteria, before);
    assert.equal(report.review, "pending");
    store.save(w);
    return { id, key: view.key };
  });
  const keep = ({ id, key }: { id: string; key: string }) => editProject(store.root, async () => {
    await keepBattle(w, store, id, cwd, false, undefined, { key });
    store.save(w);
  });
  const command = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", windowsHide: true });
  return { store, cwd, w, order, camp, map, git, queue, fight, reviewStyle, keep, command };
}

function workers(t: TestContext) {
  return t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    const id = req.questId!;
    writeFileSync(join(req.cwd, id + ".txt"), id + " draft");
    return reply("SECRET-CLAIM. Unreviewed suggestion.");
  });
}

test("the quest queue waits for Keep, skips blocked work and sends only accepted evidence to the next worker", async (t) => {
  const { store, w, cwd, camp, queue, fight, reviewStyle, keep, command } = project(t);
  const calls = workers(t);
  const first = await queue();
  assert.deepEqual(first.rows.map((r) => r.id), ["order", "map", "camp"]);
  assert.equal(first.next, "order");
  await assert.rejects(fight("camp", "reader"), /kept in the Vault/);
  await assert.rejects(warRoom(w, store, camp, cwd), /kept in the Vault/);
  assert.equal(calls.mock.callCount(), 0);
  const report = await fight("order");
  assert.equal(report.verdict.outcome, "victory");
  assert.equal(report.review, "pending");
  assert.equal((await queue()).next, "map");
  await assert.rejects(fight("camp", "reader"), /kept in the Vault/);
  assert.equal(calls.mock.callCount(), 1);
  assert.equal(w.treasury.spent, 0.15);
  await assert.rejects(keepBattle(w, store, report.id, cwd), /check each goal/i);
  const reviewed = await reviewStyle(report.id);
  assert.equal((await queue()).next, "map");
  await keep(reviewed);
  assert.equal((await queue()).next, "camp");
  assert.equal(store.load().battles.length, 1);
  const info = command("brief", "camp");
  assert.equal(info.status, 0);
  assert.ok(info.stdout.includes(report.instance!.savePoints.at(-1)!));
  assert.match(info.stdout, /order\.txt/);
  assert.doesNotMatch(info.stdout, /SECRET-CLAIM/);
  const second = await fight("camp", "reader");
  const req = calls.mock.calls[1].arguments[0] as AdapterRequest;
  assert.match(req.prompt, /Kept quest inputs/);
  assert.match(req.prompt, /order\.txt/);
  assert.match(req.prompt, /"passed":\["save"\]/);
  assert.match(req.prompt, /"confirmed":\["style"\]/);
  assert.doesNotMatch(req.prompt, /SECRET-CLAIM/);
  assert.equal(readFileSync(join(req.cwd, "order.txt"), "utf8"), "order draft");
  assert.equal(second.review, "pending");
  assert.deepEqual(second.awaitingYou, ["style"]);
  assert.ok(!existsSync(join(cwd, "camp.txt")));
});

test("Undo, closing as done, dropped work and unverified victories never satisfy a quest link", async (t) => {
  const { store, w, cwd, order, camp, fight, queue } = project(t);
  workers(t);
  const r = await fight("order");
  await undoBattle(w, store, r.id, cwd);
  assert.equal((await queue()).rows.find((x) => x.id === camp.id)?.state, "blocked");
  for (const how of ["done", "dropped"] as const) {
    order.closed = how;
    await assert.rejects(prerequisiteContext(w, camp, cwd), /kept in the Vault/);
  }
  delete order.closed;
  r.review = "kept";
  r.verdict.outcome = "victory";
  for (const k of order.criteria) k.met = true;
  r.handoff!.needsVerification = true;
  await assert.rejects(prerequisiteContext(w, camp, cwd), /kept in the Vault/);
  r.handoff!.needsVerification = false;
  r.review = "nothing";
  await assert.rejects(prerequisiteContext(w, camp, cwd), /kept in the Vault/);
});

test("all prerequisites must land, and changed inputs stop launch and Keep without blocking unrelated commits", async (t) => {
  const { w, cwd, git, camp, queue, fight, reviewStyle, keep } = project(t);
  const calls = workers(t);
  setPrerequisites(w, camp, ["order", "map"], ["order"]);
  const first = await fight("order");
  await keep(await reviewStyle(first.id));
  assert.deepEqual((await queue()).rows.find((x) => x.id === "camp")?.blockedBy, ["map"]);
  const map = await fight("map");
  await keep(await reviewStyle(map.id));
  git("commit", "-qm", "Unrelated", "--allow-empty");
  assert.equal((await queue()).next, "camp");
  const head = git("rev-parse", "HEAD").toString().trim();
  git("switch", "--detach", "-q", first.instance!.base);
  await assert.rejects(fight("camp"), /unavailable or changed/);
  git("switch", "--detach", "-q", head);
  const waiting = await fight("camp");
  const reviewed = await reviewStyle(waiting.id);
  writeFileSync(join(cwd, "order.txt"), "revision");
  await assert.rejects(keep(reviewed), /unavailable or changed/);
  assert.equal(waiting.review, "pending");
  git("add", "order.txt");
  git("commit", "-qm", "Revise order");
  assert.equal((await queue()).rows.find((x) => x.id === "order")?.state, "changed");
  await assert.rejects(keep(reviewed), /unavailable or changed/);
  assert.equal(calls.mock.callCount(), 3);
});

test("quest links reject cycles, duplicates, missing quests and stale edits without changing the plan", (t) => {
  const { w, order, camp, map } = project(t);
  map.plan = "Original";
  setPrerequisites(w, order, ["map"], []);
  for (const ids of [["camp"], ["map"], ["missing"], ["order", "order"]]) {
    assert.throws(() => setPrerequisites(w, map, ids, []), /loop|distinct/);
    assert.equal(map.plan, "Original");
    assert.equal(map.requires, undefined);
  }
  assert.throws(() => setPrerequisites(w, camp, [], []), /changed/);
  assert.throws(() => validateQueue([...w.enemies, { ...order }]), /distinct/);
  w.settings = { playStyle: "adventurer" };
  map.scouting = "Old notes";
  setPrerequisites(w, camp, ["map"], ["order"]);
  assert.equal(camp.approved, false);
  assert.equal(map.scouting, "Old notes");
  camp.plan = "Old plan";
  setPrerequisites(w, camp, [], ["map"]);
  assert.equal(camp.plan, undefined);
});

test("the CLI queue remains readable under the writer and a hero cannot edit prerequisites", async (t) => {
  const { w, store, queue, command } = project(t);
  const release = claimProject(store.root, "order");
  try {
    const cli = command("queue", "--json");
    assert.equal(cli.status, 0);
    const live = JSON.parse(cli.stdout);
    assert.equal(live.next, null);
    assert.equal(live.rows.find((x: { id: string }) => x.id === "order").state, "active");
    assert.notEqual(command("queue", "camp", "--off").status, 0);
  } finally { release(); }
  store.pause();
  assert.equal((await queue()).next, null);
  store.resume();
  assert.notEqual(command("queue", "order", "--after", "camp").status, 0);
  assert.equal(command("queue", "camp", "--after", "order,map").status, 0);
  assert.deepEqual(store.load().enemies[1].requires, ["order", "map"]);
  assert.match(command("queue").stdout, /waiting for order, map/);
  assert.equal(command("queue", "camp", "--off").status, 0);
  assert.equal(store.load().enemies[1].requires, undefined);
  testEnv(t, "FCRPG_CHARACTER", w.party[0].id);
  assert.notEqual(command("queue", "camp", "--after", "order").status, 0);
  assert.equal(store.load().enemies[1].requires, undefined);
});

test("two windows cannot overwrite dependencies or send a blocked quest through planning or battle", async (t) => {
  const { cwd, store, fight, w } = project(t);
  const run = workers(t);
  async function session() {
    const app = await startPlay(cwd, 0);
    t.after(() => app.close());
    const url = new URL(app.url), headers = { "x-fcrpg-token": url.searchParams.get("t")! };
    return async (body?: object) => (await fetch(url.origin + "/api/" + (body ? "cmd" : "state?queue=1"),
      { headers, method: body ? "POST" : "GET", body: JSON.stringify(body) })).json();
  }
  const a = await session(), b = await session();
  const snapshot = await a();
  assert.equal(snapshot.queue.next, "order");
  const expectedPlan = snapshot.quests.find((q: { id: string }) => q.id === "camp").planKey;
  assert.equal((await b({ cmd: "plan", id: "camp", expectedPlan })).ok, false);
  assert.equal((await a({ cmd: "battle", id: "camp", expectedPlan, party: ["maker"] })).ok, false);
  assert.equal(run.mock.callCount(), 0);
  assert.equal((await a({ cmd: "questLinks", id: "map", requires: ["order"], expected: [] })).ok, true);
  assert.equal((await b({ cmd: "questLinks", id: "map", requires: ["camp"], expected: [] })).ok, false);
  assert.equal((await b({ cmd: "questLinks", id: "order", requires: ["map"], expected: [] })).ok, false);
  assert.deepEqual(store.load().enemies[2].requires, ["order"]);
  Object.assign(w, store.load());
  const report = await fight("order");
  assert.equal((await b({ cmd: "questLinks", id: "order", requires: [], expected: [] })).ok, false);
  assert.equal((await b({ cmd: "battle", id: "camp", expectedPlan, party: ["reader"] })).ok, false);
  const id = report.id;
  assert.equal((await a({ cmd: "keep", id })).ok, false);
  const { view: draft } = await a({ cmd: "vault", id });
  const { view } = await a({ cmd: "reviewGoal", id, key: draft.key, goal: "style", answer: "yes" });
  assert.equal(store.load().enemies[0].criteria.find(c => c.id === "style")!.met, false);
  assert.equal((await b({ cmd: "keep", id, key: draft.key })).ok, false);
  assert.equal((await b({ cmd: "battle", id: "camp", expectedPlan, party: ["reader"] })).ok, false);
  assert.equal((await a({ cmd: "keep", id, key: view.key })).ok, true);
  assert.equal((await b()).queue.next, "camp");
  assert.equal(run.mock.callCount(), 1);
});

test("an interrupted prerequisite holds its dependents while an independent quest stays ready", async (t) => {
  const { store, fight, cwd } = project(t);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => { throw new Error("interrupted turn"); });
  await assert.rejects(fight("order"), /interrupted turn/);
  const saved = store.load();
  const queue = await questQueue(saved, store);
  assert.equal(queue.next, "map");
  assert.equal(queue.rows.find((r) => r.id === "order")?.state, "interrupted");
  assert.equal(queue.rows.find((r) => r.id === "camp")?.state, "blocked");
  assert.throws(() => setPrerequisites(saved, saved.enemies[0], ["map"], []), /waiting draft/);
  await assert.rejects(prerequisiteContext(saved, saved.enemies[1], cwd), /kept in the Vault/);
  assert.equal(run.mock.callCount(), 1);
});

test("the read-only Chronicle shares prerequisite decisions without private notes or filenames", async (t) => {
  const { cwd, fight, reviewStyle, keep } = project(t);
  workers(t);
  const status = () => {
    const input = [
      { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      { method: "notifications/initialized" },
      { id: 2, method: "tools/call", params: { name: "party_status", arguments: {} } },
    ].map((message) => JSON.stringify({ jsonrpc: "2.0", ...message })).join("\n") + "\n";
    const output = execFileSync(process.execPath, [cli, "chronicle", "camp"], { cwd, input, windowsHide: true, encoding: "utf8" });
    assert.doesNotMatch(output, /order\.txt|SECRET-CLAIM|adapterConfig/);
    return JSON.parse(JSON.parse(output.trim().split("\n").at(-1)!).result.content[0].text).prerequisites;
  };
  assert.deepEqual(status(), [{ quest: "order", review: "waiting" }]);
  const report = await fight("order");
  assert.deepEqual(status(), [{ quest: "order", review: "pending" }]);
  await keep(await reviewStyle(report.id));
  assert.deepEqual(status(), [{ quest: "order", review: "kept", battle: report.id }]);
});

test("the Scout and Planner get kept inputs while fresh approval and role limits still apply", async (t) => {
  const { w, cwd, store, camp, fight, reviewStyle, keep, queue } = project(t);
  const worker = workers(t);
  const result = await fight("order");
  await keep(await reviewStyle(result.id));
  worker.mock.restore();
  w.settings = { playStyle: "adventurer" };
  const calls = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    assert.ok(req.desk);
    assert.ok(req.prompt.includes(result.instance!.savePoints.at(-1)!));
    assert.match(req.prompt, /order\.txt/);
    assert.doesNotMatch(req.prompt, /SECRET-CLAIM/);
    return reply(req.prompt.includes("[SCOUT]") ? "VERDICT: proceed" : "Check the order.");
  });
  await warRoom(w, store, camp, cwd);
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(camp.approved, false);
  assert.equal((await queue()).rows.find((r) => r.id === "camp")?.state, "approval");
  await assert.rejects(fight("camp"), /approval/);
  assert.equal(calls.mock.callCount(), 2);
});
