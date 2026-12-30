import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { AskBook } from "../src/asks.ts";
import { battle, undoBattle } from "../src/battle.ts";
import { startPlay } from "../src/play.ts";
import { activeBattle, editProject } from "../src/project.ts";
import { dismissRecovery, inspectRecovery, recoveryView } from "../src/recovery.ts";
import { Store } from "../src/store.ts";
import { testEnv } from "./support/fake-cli.ts";
import { fileCheck } from "./support/checks.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const reply = (output: string) => ({ output, turns: 1, costGold: 0.15, costMp: 1 });

function project(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "guild-resume-"));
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
  w.enemies.push({ id: "one", name: "Party", description: "Remember party order", kind: "slime", level: 1,
    approved: true, status: "lurking", budget: { gold: 1 }, criteria: [
      { id: "file", description: "Save order", check: fileCheck("order.txt"), met: false },
      { id: "style", description: "Order looks right", owner: "reader", proof: "human", met: false },
    ] });
  store.save(w);
  return { store, w, git, cwd };
}

async function stopped(t: TestContext, dirty = false) {
  const { store, w, git, cwd } = project(t);
  const asks = new AskBook(store.chronicleDir);
  let calls = 0, first = "", token = "";
  const opts = { store, cwd, enemyId: "one", judge: { kind: "tests" as const } };
  const run = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    calls++;
    if (req.character.id === "maker") {
      first = req.cwd;
      writeFileSync(join(first, "order.txt"), "Mira, Ren");
      return reply("REQUEST: reader style Review the PRIVATE-ORDER");
    }
    token = req.prompt.match(/Respond on a line: ACK: (\S+)/)?.[1] ?? "";
    if (dirty) writeFileSync(join(first, "unfinished.txt"), "do not lose this");
    asks.create({ quest: "one", hero: "reader", tool: "Edit", move: "FORGE", need: "write", target: "sample", reason: "draft" });
    throw new Error("simulated shutdown");
  });
  await assert.rejects(editProject(store.root, () => battle({ ...opts, world: w, partyIds: ["maker", "reader"] }), "one"), /simulated shutdown/);
  assert.equal(calls, 2);
  assert.ok(token);
  run.mock.restore();
  const world = store.load(), r = world.recoveries![0];
  const resume = { ...opts, world, partyIds: ["reader"], recover: r.id };
  const dismiss = (discard: boolean) => editProject(store.root, async () => {
    const fresh = store.load();
    await dismissRecovery(store, fresh, r.quest, r.id, discard);
    store.save(fresh);
  });
  const command = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", windowsHide: true });
  return { world, r, resume, first, store, git, cwd, command, asks, dismiss, token };
}

test("a stopped Relay reports the confirmed draft and known costs without awarding proof or retrying", async (t) => {
  const { world, r, first, store, cwd, command } = await stopped(t);
  assert.equal(activeBattle(store.root), null);
  assert.equal(world.battles.length, 0);
  assert.equal(world.enemies[0].criteria[0].met, false);
  assert.equal(world.party[0].xp, 0);
  assert.deepEqual(r.pending, ["reader"]);
  assert.deepEqual(r.completed, ["maker"]);
  assert.equal(world.treasury.spent, 0.15);
  assert.equal(world.party[0].mp!.current, 4);
  assert.equal(world.party[1].mp!.current, 5);
  assert.equal(existsSync(join(cwd, "order.txt")), false);
  assert.equal(readFileSync(join(first, "order.txt"), "utf8"), "Mira, Ren");
  const brief = command("brief", "one");
  assert.equal(brief.status, 0);
  assert.match(brief.stdout, /Interrupted battle.*one/);
  assert.match(brief.stdout, /0.15 Gold, 1 MP.*may have been billed/);
  assert.ok(brief.stdout.includes(r.revision!));
  assert.doesNotMatch(brief.stdout, /PRIVATE-ORDER/);
  assert.match(command("recover", "one").stdout, /order\.txt/);
  assert.notEqual(command("battle", "one", "--party", "reader").status, 0);
  assert.notEqual(command("battle", "one", "--recover", r.id, "--party", "reader").status, 0);
  assert.notEqual(command("recover", "one", "--discard", r.id).status, 0);
  assert.equal(store.load().recoveries?.[0].id, r.id);
});

test("resuming pins the saved revision, issues a fresh request and keeps all authors out of judgment", async (t) => {
  const { r, resume, cwd, first, world, store, token, asks } = await stopped(t, true);
  assert.equal((await inspectRecovery(store, r)).dirty, true);
  for (const id of ["maker", "reader"]) {
    await assert.rejects(battle({ ...resume, partyIds: ["other"], judge: { kind: "character", id } }), /Anti-cheat/);
  }
  let calls = 0;
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    calls++;
    assert.equal(req.character.id, "reader");
    assert.notEqual(req.cwd, first);
    assert.equal(readFileSync(join(req.cwd, "order.txt"), "utf8"), "Mira, Ren");
    assert.ok(!existsSync(join(req.cwd, "unfinished.txt")));
    assert.match(req.prompt, /Review the PRIVATE-ORDER/);
    const next = req.prompt.match(/Respond on a line: ACK: (\S+)/)?.[1];
    assert.ok(next && next !== token);
    // A previous passing check cannot stand in for a new observation.
    writeFileSync(join(req.cwd, "review.txt"), "checked");
    return reply("ACK: " + next + " Read it.");
  });
  const report = await editProject(store.root, async () => {
    const result = await battle(resume);
    store.save(world);
    return result;
  }, "one");
  assert.equal(calls, 1);
  assert.deepEqual(asks.waiting(), []);
  assert.equal(asks.all()[0].decision, "deny");
  assert.equal(report.instance!.savePoints[0], r.revision);
  assert.equal(report.review, "pending");
  assert.deepEqual(report.awaitingYou, ["style"]);
  assert.equal(report.handoff!.team!.requests[0].status, "answered");
  assert.ok(report.participants!.includes("maker"));
  assert.equal(world.treasury.spent, 0.3);
  assert.equal(world.party[0].mp!.current, 4);
  assert.equal(world.party[1].mp!.current, 4);
  assert.ok(!store.load().recoveries?.length);
  assert.equal(readFileSync(join(first, "unfinished.txt"), "utf8"), "do not lose this");
  assert.equal(existsSync(join(cwd, "order.txt")), false);
  await undoBattle(world, store, report.id, cwd);
});

test("a second interruption replaces the decision ID and carries the confirmed cost only once", async (t) => {
  const { store, r, resume, dismiss, first } = await stopped(t);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => { throw new Error("interrupted again"); });
  await assert.rejects(battle({ ...resume, partyIds: ["reader", "other"] }), /new Relay/);
  assert.equal(run.mock.callCount(), 0);
  await assert.rejects(editProject(store.root, () => battle(resume), "one"), /interrupted again/);
  assert.equal(run.mock.callCount(), 1);
  const next = store.load();
  assert.equal(next.recoveries?.length, 1);
  const current = next.recoveries![0];
  assert.notEqual(current.id, r.id);
  assert.equal(current.revision, r.revision);
  assert.equal(current.uncertain, true);
  assert.equal(current.gold, 0.15);
  assert.equal(next.treasury.spent, 0.15);
  assert.deepEqual(current.requests, r.requests);
  assert.deepEqual(current.pending, ["reader"]);
  await assert.rejects(dismiss(true), /no longer current/);
  assert.ok(existsSync(first));
  assert.match((await inspectRecovery(store, current)).summary, /order\.txt/);
});

test("discard refuses unfinished edits and setting aside preserves the private copy and cost", async (t) => {
  const { dismiss, first, store } = await stopped(t, true);
  await assert.rejects(dismiss(true), /Unfinished edits/);
  assert.equal(store.load().recoveries?.length, 1);
  await dismiss(false);
  assert.equal(store.load().recoveries?.length, 0);
  assert.equal(store.load().treasury.spent, 0.15);
  assert.equal(readFileSync(join(first, "unfinished.txt"), "utf8"), "do not lose this");
  await assert.rejects(dismiss(true), /no longer current/);
});

test("a stale ID, changed plan, pause or moved base cannot launch a recovery", async (t) => {
  const { resume, world, git, store } = await stopped(t);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("unexpected"));
  await assert.rejects(battle({ ...resume, recover: "wrong" }), /no longer current/);
  const q = world.enemies[0];
  q.approved = false;
  await assert.rejects(battle(resume), /approval/);
  q.approved = true;
  q.description += " plus more";
  await assert.rejects(battle(resume), /plan changed/);
  q.description = "Remember party order";
  store.pause();
  await assert.rejects(battle(resume), /paused/);
  store.resume();
  git("commit", "-qm", "Changed", "--allow-empty");
  await assert.rejects(battle(resume), /project moved/);
  assert.equal(run.mock.callCount(), 0);
  assert.equal(store.load().recoveries?.length, 1);
});

test("two windows cannot resolve one interruption twice or answer its orphan prompts", async (t) => {
  const { store, cwd, r, first, asks } = await stopped(t);
  async function session() {
    const app = await startPlay(cwd, 0);
    t.after(() => app.close());
    const url = new URL(app.url), headers = { "x-fcrpg-token": url.searchParams.get("t")! };
    return async (body?: object) => (await fetch(url.origin + "/api/" + (body ? "cmd" : "state"),
      { headers, method: body ? "POST" : "GET", body: JSON.stringify(body) })).json();
  }
  const a = await session(), b = await session();
  const s = await a();
  assert.equal(s.recoveries[0].id, r.id);
  assert.equal(s.asks.length, 0);
  assert.doesNotMatch(JSON.stringify(s.recoveries), /PRIVATE-ORDER|adapterConfig/);
  assert.equal((await b({ cmd: "decide", id: asks.waiting()[0].id, decision: "allow" })).ok, false);
  assert.equal((await b({ cmd: "battle", id: r.quest, recover: r.id, party: ["reader"] })).ok, false);
  const body = { cmd: "dismissRecovery", id: r.quest, action: "discard", battle: r.id, confirm: true };
  const results = await Promise.all([a(body), b(body)]);
  assert.equal(results.filter((x) => x.ok).length, 1);
  assert.equal(store.load().recoveries?.length, 0);
  assert.ok(!existsSync(first));
  assert.ok(!existsSync(join(cwd, "order.txt")));
});

async function stoppedSiege(t: TestContext, mode: "chain" | "siblings" | "judge" | "recheck" | "same" = "chain") {
  const { cwd, store, w } = project(t);
  const q = w.enemies[0];
  q.parts = [
    { id: "order", name: "Party order", hero: "maker", criteria: ["file"] },
    { id: "proof", name: "Review", after: ["order"], hero: "reader", criteria: ["style"] },
    { id: "guide", name: "Guide", after: [mode === "siblings" ? "order" : "proof"], hero: mode === "same" ? "reader" : "other", criteria: [] },
  ];
  if (mode === "recheck") {
    // A check whose result changes while its command and the project HEAD stay fixed.
    const flag = join(cwd, ".fcrpg", "stop-check");
    q.criteria[0].check = `"${process.execPath}" -e "process.exit(require('node:fs').existsSync(process.argv[1])?1:0)" "${flag}"`;
  }
  store.save(w);
  const opts = { store, cwd, enemyId: q.id, partyIds: ["maker", "reader", "other"],
    formation: "siege" as const, judge: { kind: "tests" as const } };
  const copies = new Map<string, string>();
  const run = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    const hero = req.character.id;
    copies.set(hero, req.cwd);
    if (hero === "maker") writeFileSync(join(req.cwd, "order.txt"), "Mira, Ren");
    else {
      assert.equal(readFileSync(join(req.cwd, "order.txt"), "utf8"), "Mira, Ren");
      writeFileSync(join(req.cwd, hero + ".txt"), "original private work");
      if (hero === "reader" && mode !== "judge") throw new Error("stopped during a dependent turn");
    }
    return reply("private claim");
  });
  await assert.rejects(editProject(store.root, async () => {
    await battle({ ...opts, world: w });
    if (mode === "judge") throw new Error("stopped before report save");
  }, q.id), mode === "judge" ? /before report save/ : /dependent turn/);
  run.mock.restore();
  const world = store.load(), r = world.recoveries![0];
  const resume = { ...opts, world, recover: r.id };
  const continueWith = (attempt = resume) => editProject(store.root, async () => {
    const report = await battle(attempt);
    store.save(attempt.world);
    return report;
  }, q.id);
  return { cwd, store, r, world, resume, copies, continueWith };
}

test("Siege restores the joined prerequisite and runs only the unfinished chain in new copies", async (t) => {
  const { r, world, resume, copies, continueWith, cwd, store } = await stoppedSiege(t);
  const view = recoveryView(r);
  assert.ok(view.resumable);
  assert.deepEqual(view.siege!.jobs.map((a) => a.state), ["joined", "running", "waiting"]);
  assert.deepEqual(view.siege!.jobs.map((a) => a.gold), [0.15, 0, 0]);
  assert.equal(view.siege!.jobs[1].branch, "fcrpg/" + r.id + "-p2");
  assert.doesNotMatch(JSON.stringify(view.siege), /private claim|adapterConfig/);
  assert.equal(r.siege!.jobs[0].revision, r.revision);
  assert.deepEqual(r.pending, ["reader"]);
  assert.ok(world.party.every((c) => c.xp === 0));
  const called: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    const hero = req.character.id;
    called.push(hero);
    assert.equal(readFileSync(join(req.cwd, "order.txt"), "utf8"), "Mira, Ren");
    if (hero === "reader") {
      assert.ok(req.prompt.includes("Input order from maker at " + r.revision));
      assert.doesNotMatch(req.prompt, /private claim/);
      assert.ok(!existsSync(join(req.cwd, "reader.txt")));
    } else assert.equal(readFileSync(join(req.cwd, "reader.txt"), "utf8"), "new draft");
    writeFileSync(join(req.cwd, hero + ".txt"), "new draft");
    return reply("ready");
  });
  await assert.rejects(battle({ ...resume, partyIds: ["other", "reader", "maker"] }), /original Siege party/);
  await assert.rejects(battle({ ...resume, formation: "relay" }), /original Siege party/);
  await assert.rejects(battle({ ...resume, judge: { kind: "character", id: "maker" } }), /Anti-cheat/);
  assert.equal(called.length, 0);
  const report = await continueWith();
  const jobs = report.handoff!.team!.assignments;
  assert.deepEqual(called, ["reader", "other"]);
  assert.deepEqual(jobs.map((j) => j.state), ["joined", "joined", "joined"]);
  assert.equal(jobs[1].input, r.revision);
  assert.equal(jobs[2].input, jobs[1].revision);
  assert.deepEqual(report.contributors, ["maker", "reader", "other"]);
  assert.deepEqual(report.awaitingYou, ["style"]);
  assert.equal(report.review, "pending");
  assert.equal(world.treasury.spent, 0.45);
  assert.deepEqual(world.party.map((c) => c.mp!.current), [4, 4, 4]);
  assert.ok(!store.load().recoveries?.length);
  assert.equal(existsSync(join(cwd, "order.txt")), false);
  await undoBattle(world, store, report.id, cwd);
  assert.equal(readFileSync(join(copies.get("reader")!, "reader.txt"), "utf8"), "original private work");
});

test("a failed prerequisite recheck leaves the original Siege available and dispatches nobody", async (t) => {
  const { store, r, continueWith } = await stoppedSiege(t, "recheck");
  writeFileSync(join(store.root, "stop-check"), "changed");
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("unexpected"));
  await assert.rejects(continueWith(), /failed its checks/);
  assert.equal(run.mock.callCount(), 0);
  assert.deepEqual(store.load().recoveries, [r]);
  assert.equal(store.load().treasury.spent, 0.15);
  assert.match((await inspectRecovery(store, r)).summary, /order.txt/);
});

test("a second Siege interruption advances one join and preserves both previous charges", async (t) => {
  const { r, store, continueWith, resume } = await stoppedSiege(t);
  const called: string[] = [];
  const run = t.mock.method(ADAPTERS.mock, "run", async ({ character, cwd }: AdapterRequest) => {
    called.push(character.id);
    if (character.id === "other") throw new Error("stopped in the final part");
    writeFileSync(join(cwd, "checked.txt"), "checked");
    return reply("checked");
  });
  await assert.rejects(continueWith(), /final part/);
  run.mock.restore();
  const world = store.load(), latest = world.recoveries![0];
  assert.notEqual(latest.id, r.id);
  assert.notEqual(latest.revision, r.revision);
  assert.equal(latest.siege!.jobs[0].revision, r.revision);
  assert.equal(latest.siege!.jobs[1].revision, latest.revision);
  assert.deepEqual(latest.siege!.costs.map((x) => x.gold), [0.15, 0.15, 0]);
  assert.deepEqual(latest.pending, ["other"]);
  assert.equal(latest.gold, 0.3);
  assert.equal(world.treasury.spent, 0.3);
  await assert.rejects(battle({ ...resume, world }), /no longer current/);
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    called.push(req.character.id);
    assert.equal(readFileSync(join(req.cwd, "checked.txt"), "utf8"), "checked");
    writeFileSync(join(req.cwd, "guide.txt"), "done");
    return reply("guide");
  });
  const report = await continueWith({ ...resume, world, recover: latest.id });
  assert.deepEqual(called, ["reader", "other", "other"]);
  assert.equal(report.review, "pending");
  assert.equal(world.treasury.spent, 0.45);
});

test("an interrupted wave preserves sibling copies without importing unjoined work or erasing its cost", async (t) => {
  const { r, world, copies, continueWith } = await stoppedSiege(t, "siblings");
  const jobs = recoveryView(r).siege!.jobs;
  assert.deepEqual(jobs.map((j) => j.state), ["joined", "running", "running"]);
  assert.deepEqual(jobs.map((j) => j.gold), [0.15, 0, 0.15]);
  assert.deepEqual(r.pending, ["reader"]);
  assert.equal(r.gold, 0.3);
  const called: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ cwd, character }: AdapterRequest) => {
    called.push(character.id);
    assert.ok(!existsSync(join(cwd, "reader.txt")));
    assert.ok(!existsSync(join(cwd, "other.txt")));
    writeFileSync(join(cwd, character.id + ".txt"), "replacement");
    return reply("ready");
  });
  const report = await continueWith();
  assert.deepEqual(called.sort(), ["other", "reader"]);
  assert.equal(world.treasury.spent, 0.6);
  for (const id of called) {
    assert.equal(readFileSync(join(copies.get(id)!, id + ".txt"), "utf8"), "original private work");
    assert.equal(readFileSync(join(report.instance!.path, id + ".txt"), "utf8"), "replacement");
  }
});

test("a Siege stopped before its report rechecks every part without dispatching another worker", async (t) => {
  const { store, r, continueWith } = await stoppedSiege(t, "judge");
  assert.ok(r.siege!.jobs.every((job) => job.state === "joined"));
  assert.equal(store.load().battles.length, 0);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("unexpected"));
  const report = await continueWith();
  assert.equal(run.mock.callCount(), 0);
  assert.equal(report.review, "pending");
  assert.deepEqual(report.handoff!.passing, ["file"]);
  assert.deepEqual(report.awaitingYou, ["style"]);
  assert.equal(store.load().treasury.spent, 0.45);
  assert.equal(store.load().battles.length, 1);
});

test("a Siege cannot resume with forged part ownership, missing ancestry or an old split record", async (t) => {
  const { r, resume, world } = await stoppedSiege(t);
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("unexpected"));
  const bad = structuredClone(r);
  world.recoveries = [bad];
  bad.siege!.jobs[1].hero = "other";
  await assert.rejects(battle(resume), /plan changed/);
  bad.siege!.jobs[1].hero = "reader";
  bad.siege!.jobs[0].input = "1".repeat(40);
  await assert.rejects(battle(resume), /private copy/);
  assert.equal(recoveryView({ ...r, unsafe: true }).resumable, false);
  assert.equal(recoveryView({ ...r, kind: "split", siege: undefined }).resumable, false);
  world.recoveries = [r];
  world.enemies[0].guard = "changed after interruption";
  await assert.rejects(battle(resume), /plan changed/);
  assert.equal(run.mock.callCount(), 0);
});

test("a repeated owner picks up the next part without repeating their earlier join", async (t) => {
  const { r, store, continueWith, resume } = await stoppedSiege(t, "same");
  const first = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    if (existsSync(join(req.cwd, "review.txt"))) throw new Error("stopped on second job");
    writeFileSync(join(req.cwd, "review.txt"), "done");
    return reply("ready");
  });
  await assert.rejects(continueWith(), /second job/);
  first.mock.restore();
  const world = store.load(), next = world.recoveries![0];
  assert.notEqual(r.id, next.id);
  assert.deepEqual(next.siege!.costs.map((c) => c.mp), [1, 1, 0]);
  const last = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    assert.equal(req.character.id, "reader");
    assert.equal(readFileSync(join(req.cwd, "review.txt"), "utf8"), "done");
    writeFileSync(join(req.cwd, "guide.txt"), "last");
    return reply("ready");
  });
  const result = await continueWith({ ...resume, world, recover: next.id });
  assert.equal(last.mock.callCount(), 1);
  assert.deepEqual(result.contributors, ["maker", "reader"]);
  assert.deepEqual(world.party.map((c) => c.mp!.current), [4, 3, 5]);
});

test("the game requires explicit Siege confirmation and never discards unfinished branch copies", async (t) => {
  const { store, r, copies, cwd } = await stoppedSiege(t);
  const app = await startPlay(cwd, 0);
  t.after(() => app.close());
  const url = new URL(app.url), headers = { "x-fcrpg-token": url.searchParams.get("t")! };
  const post = async (body: object) => (await fetch(url.origin + "/api/cmd",
    { headers, method: "POST", body: JSON.stringify(body) })).json();
  const run = t.mock.method(ADAPTERS.mock, "run", async () => reply("unexpected"));
  const body = { cmd: "battle", id: r.quest, recover: r.id, party: r.siege!.party };
  assert.equal((await post(body)).ok, false);
  assert.equal((await post({ ...body, confirm: true, party: ["reader"] })).ok, false);
  assert.equal((await post({ ...body, confirm: true, formation: "relay" })).ok, false);
  assert.equal((await post({ ...body, confirm: true, party: [...body.party].reverse() })).ok, false);
  const dismiss = { cmd: "dismissRecovery", id: r.quest, battle: r.id, confirm: true };
  assert.equal((await post({ ...dismiss, action: "discard" })).ok, false);
  assert.equal((await post({ ...dismiss, action: "aside" })).ok, true);
  assert.equal((await post({ ...body, confirm: true })).ok, false);
  assert.equal(run.mock.callCount(), 0);
  assert.equal(readFileSync(join(copies.get("reader")!, "reader.txt"), "utf8"), "original private work");
  assert.match((await inspectRecovery(store, r)).summary, /order.txt/);
  assert.ok(!store.load().recoveries?.length);
});
