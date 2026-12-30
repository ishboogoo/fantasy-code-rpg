import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADAPTERS } from "../src/adapters/index.ts";
import type { AdapterRequest } from "../src/adapters/adapter.ts";
import { battle, undoBattle } from "../src/battle.ts";
import { assignments, planTeam, relayResult, settleRequests } from "../src/delegation.ts";
import { Store } from "../src/store.ts";
import { editProject } from "../src/project.ts";
import { parsePart } from "../src/stages.ts";
import { fileCheck, containsCheck } from "./support/checks.ts";
import { testEnv } from "./support/fake-cli.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const reply = (output: string) => ({ output, costGold: 0, costMp: 0, turns: 1 });
const ack = (prompt: string) => {
  const id = /Respond on a line: ACK: (\S+)/.exec(prompt)?.[1];
  assert.ok(id, prompt.slice(-700));
  return "ACK: " + id + " Updated the contract.";
};

function project(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "team-"));
  testEnv(t, "FCRPG_INSTANCES", mkdtempSync(join(tmpdir(), "team-battles-")));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd });
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "Start", "--allow-empty");
  const store = new Store(cwd);
  store.init();
  const world = store.load();
  world.treasury.gold = 10;
  for (const id of ["maker", "reader", "other", "scout", "judge"]) {
    world.party.push({ id, name: id, job: "fighter", adapter: "mock", tier: 2, level: 8, xp: 0, totalXp: 0, status: [], records: {}, recruitedAt: "" });
  }
  world.enemies.push({ id: "one", name: "Restore party", description: "Keep the order", level: 1, kind: "slime", status: "lurking",
    criteria: [{ id: "api", description: "Contract", check: fileCheck("contract.txt"), met: false },
      { id: "display", description: "Player checks order", proof: "human", met: false }], budget: { gold: 1, maxTurns: 4 } });
  store.save(world);
  const opts = { world, cwd, store, enemyId: "one", partyIds: ["maker", "reader"], judge: { kind: "character" as const, id: "judge" } };
  const q = world.enemies[0];
  const parts = (...rows: string[]) => { q.parts = rows.map((s, i) => parsePart(s, q, i)); };
  const run = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  return { world, q, store, cwd, opts, parts, run };
}

test("Relay delivers a named request on the matching revision and only the check verifies the response", async (t) => {
  const { q, opts, store, world, cwd, run } = project(t);
  q.criteria[0].owner = "reader";
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (character.id === "maker") {
      writeFileSync(join(cwd, "notes.md"), "Need API");
      return reply("REQUEST: reader api Please implement the missing contract");
    }
    assert.equal(character.id, "reader");
    assert.match(prompt, /Please implement the missing contract/);
    assert.match(prompt, /Failed api/);
    writeFileSync(join(cwd, "contract.txt"), "OK");
    return reply(ack(prompt));
  });
  const r = await battle(opts);
  const req = r.handoff!.team!.requests[0];
  assert.equal(req.status, "verified");
  assert.equal(req.revision, r.instance!.savePoints[0]);
  assert.equal(req.answeredAt, r.instance!.savePoints[1]);
  assert.deepEqual(r.awaitingYou, ["display"]);
  assert.equal(r.review, "pending");
  store.save(world);
  assert.match(run("brief", "one"), /maker → reader \[api\] verified/);
  const reopened = new Store(cwd).load();
  assert.deepEqual(reopened.battles[0].handoff?.team?.requests[0], req);
  await undoBattle(reopened, store, r.id, cwd);
  assert.equal(reopened.battles[0].handoff?.team?.requests[0].status, "superseded");
});

test("the read-only Chronicle shows live routing, withholds messages and drops undone work", async (t) => {
  const { q, opts, store, world, cwd } = project(t);
  q.criteria[0].owner = "reader";
  const status = () => {
    const messages = [
      { id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fixture", version: "1" } } },
      { method: "notifications/initialized" },
      { id: 2, method: "tools/list" },
      { id: 3, method: "tools/call", params: { name: "party_status", arguments: {} } },
      { id: 4, method: "tools/call", params: { name: "party_status", arguments: { quest: "two" } } },
      { id: 5, method: "tools/call", params: { name: "approve" } },
    ];
    const input = messages.map((m) => JSON.stringify({ jsonrpc: "2.0", ...m })).join("\n") + "\n";
    const text = execFileSync(process.execPath, [cli, "chronicle", "one"], { cwd, input, encoding: "utf8" });
    assert.doesNotMatch(text, /PRIVATE-NOTE|Updated the contract|contract\.txt/);
    const [, list, call, other, approve] = text.trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(list.result.tools.map((tool: { name: string }) => tool.name), ["party_status"]);
    assert.equal(other.error.code, -32602);
    assert.equal(approve.error.code, -32602);
    return JSON.parse(call.result.content[0].text);
  };
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (character.id === "maker") return reply("REQUEST: reader api PRIVATE-NOTE");
    const live = status();
    assert.equal(live.review, "active");
    assert.equal(live.requests[0].to, "reader");
    assert.equal(live.requests[0].status, "open");
    writeFileSync(join(cwd, "contract.txt"), "OK");
    return reply(ack(prompt));
  });
  const r = await editProject(store.root, async () => {
    const report = await battle(opts);
    store.save(world);
    return report;
  }, q.id);
  const waiting = status();
  assert.equal(waiting.review, "pending");
  assert.equal(waiting.requests[0].status, "verified");
  await undoBattle(world, store, r.id, cwd);
  store.save(world);
  assert.deepEqual(status(), { quest: "one", review: "undone" });
});

for (const mode of ["off", "on", "spent"] as const) {
  test("a regression returns to its owner at most once within the approved allowance · " + mode, async (t) => {
    const { q, opts, store, world, cwd } = project(t);
    q.criteria[0].check = containsCheck("contract.txt", "good");
    if (mode === "spent") q.budget.maxTurns = 1;
    const calls: string[] = [];
    t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd, maxTurns }: AdapterRequest) => {
      calls.push(character.id);
      writeFileSync(join(cwd, "contract.txt"), character.id === "maker" ? "good" : "broken");
      if (calls.length === 3) {
        assert.equal(maxTurns, 3);
        assert.match(prompt, /The command check failed/);
        return reply(ack(prompt));
      }
      return reply("Check the contract");
    });
    const r = await battle({ ...opts, returnOnce: mode !== "off" });
    assert.deepEqual(calls, mode === "on" ? ["maker", "reader", "maker"] : ["maker", "reader"]);
    assert.equal(r.handoff?.team?.requests.at(-1)?.status, mode === "on" ? "verified" : "player");
    assert.equal(r.party.length, 2);
    assert.equal(world.party[0].records.fighter?.battles, 1);
    await undoBattle(world, store, r.id, cwd);
  });
}

test("an obsolete or wrong-hero ACK cannot answer a live request or grant approval", (t) => {
  const { world, q } = project(t);
  const team = assignments(q, world.party.slice(0, 2), false);
  relayResult(team, "b1", "reader", "v0", "v1", "REQUEST: maker api Fix contract", [], ["api"], false);
  const old = team.requests[0];
  relayResult(team, "b1", "reader", "v1", "v2", "ACK: " + old.id + " done", [], ["api"], false);
  assert.equal(old.status, "superseded");
  relayResult(team, "b1", "maker", "v2", "v2", "ACK: " + old.id + " DONE: api", [], ["api"], false);
  assert.equal(team.requests[1].status, "player");
  assert.equal(team.requests[1].reply, undefined);
  relayResult(team, "b1", "reader", "v2", "v2", "REQUEST: judge api Please approve", [], ["api"], false);
  settleRequests(team, []);
  assert.equal(team.requests.at(-1)?.reason, "owner");
  assert.ok(team.requests.every((r) => r.status !== "open"));
  assert.ok(q.criteria.every((k) => !k.met));
});

test("Siege runs independent jobs together and a dependent hero receives the producer's merged revision", async (t) => {
  const { opts, store, world, cwd, parts } = project(t);
  parts("Contract [api] @maker", "Show order [display] @reader after p1", "Docs @other");
  let launched = 0;
  let release!: () => void;
  const both = new Promise<void>((res) => { release = res; });
  const prompts: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (character.id !== "reader") {
      assert.ok(!existsSync(join(cwd, "contract.txt")));
      if (++launched === 2) release();
      await both;
      writeFileSync(join(cwd, character.id === "maker" ? "contract.txt" : "guide.md"), "new");
    } else {
      assert.equal(readFileSync(join(cwd, "contract.txt"), "utf8"), "new");
      prompts.push(prompt);
      writeFileSync(join(cwd, "party.txt"), "consumer");
    }
    return reply("Ready");
  });
  const r = await battle({ ...opts, partyIds: ["maker", "reader", "other"], formation: "siege" });
  const jobs = r.handoff!.team!.assignments;
  assert.deepEqual(jobs.map((j) => j.state), ["joined", "joined", "joined"]);
  assert.ok(prompts[0].includes("Input p1 from maker at " + jobs[0].revision));
  assert.equal(jobs[1].input, jobs[2].revision);
  assert.deepEqual(jobs[1].files, ["party.txt"]);
  assert.equal(r.verdict.judgedBy, "tests");
  assert.deepEqual(r.awaitingYou, ["display"]);
  await undoBattle(world, store, r.id, cwd);
});

test("Siege retires clean inherited copies without claiming work or removing later edits", async (t) => {
  const { opts, store, world, cwd, parts } = project(t);
  parts("Contract [api] @maker", "Read [display] @reader after p1", "Review @other after p1", "Inspect @scout after p1");
  const git = (dir: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8", windowsHide: true }).trim();
  const base = git(cwd, "rev-parse", "HEAD");
  const copies = new Map<string, string>();
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    assert.equal(req.base, base, "checks still use the starting commit of the whole battle");
    copies.set(req.character.id, req.cwd);
    const contract = join(req.cwd, "contract.txt");
    if (req.character.id === "maker") writeFileSync(contract, "new");
    else assert.equal(readFileSync(contract, "utf8"), "new");
    return reply("Ready");
  });
  // At turn_end the worker has already finished and its save point has been
  // checked. Simulate the player continuing in two of those private copies.
  const emit = store.event.bind(store);
  t.mock.method(store, "event", (e: Record<string, unknown>) => {
    emit(e);
    if (e.type !== "turn_end" || (e.hero !== "other" && e.hero !== "scout")) return;
    const dir = copies.get(e.hero)!;
    writeFileSync(join(dir, "contract.txt"), "private edit");
    if (e.hero === "scout") git(dir, "commit", "-qam", "private commit");
  });
  const report = await battle({ ...opts, partyIds: ["maker", "reader", "other", "scout"], formation: "siege" });
  const [maker, ...readers] = report.handoff!.team!.assignments;
  assert.deepEqual(report.contributors, ["maker"]);
  assert.deepEqual(report.instance!.savePoints, [maker.revision]);
  assert.notEqual(maker.revision, base);
  for (const job of readers) {
    assert.equal(job.input, maker.revision);
    assert.deepEqual(job.files, []);
  }
  const saves = readFileSync(store.eventsFile, "utf8").trim().split("\n").map(line => JSON.parse(line)).filter(e => e.type === "save_point");
  assert.ok(saves.length && saves.every(e => e.hero === "maker"));
  assert.equal(existsSync(copies.get("reader")!), false);
  assert.equal(git(cwd, "branch", "--list", "fcrpg/" + report.id + "-p2"), "");
  for (const id of ["other", "scout"]) assert.equal(readFileSync(join(copies.get(id)!, "contract.txt"), "utf8"), "private edit");
  assert.notEqual(git(copies.get("scout")!, "rev-parse", "HEAD"), maker.revision);
  assert.equal(readFileSync(join(report.instance!.path, "contract.txt"), "utf8"), "new");
  await undoBattle(world, store, report.id, cwd);
});

test("a failed prerequisite blocks only its descendants, with no reward or call for waiting heroes", async (t) => {
  const { opts, store, world, cwd, parts } = project(t);
  parts("Contract [api] @maker", "Show [display] @reader after p1", "Verify @scout after p2", "Docs @other");
  const acts: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ character, cwd }: AdapterRequest) => {
    acts.push(character.id);
    writeFileSync(join(cwd, character.id + ".md"), "draft");
    return reply("DONE: api");
  });
  const r = await battle({ ...opts, partyIds: ["maker", "reader", "scout", "other"], formation: "siege" });
  assert.deepEqual(acts.sort(), ["maker", "other"]);
  assert.deepEqual(r.handoff?.team?.assignments.map((j) => j.state), ["joined", "blocked", "blocked", "joined"]);
  assert.equal(r.xpAwarded.reader, undefined);
  assert.ok(!r.awaitingYou?.includes("display"));
  assert.ok(existsSync(join(r.instance!.path, "other.md")));
  await undoBattle(world, store, r.id, cwd);
});

test("a changed interface invalidates a concurrent consumer before merge and keeps unrelated work", async (t) => {
  const { opts, store, world, cwd, parts } = project(t);
  parts("Contract [api] @maker", "Consume [display] @reader after p1", "Revise @scout after p1", "Docs @other");
  t.mock.method(ADAPTERS.mock, "run", async ({ character, cwd }: AdapterRequest) => {
    const id = character.id;
    writeFileSync(join(cwd, id === "reader" ? "stale.txt" : id === "other" ? "guide.md" : "contract.txt"), id);
    return reply(id + " claims success");
  });
  const r = await battle({ ...opts, formation: "siege", partyIds: ["maker", "reader", "other", "scout"] });
  const jobs = r.handoff!.team!.assignments;
  assert.equal(jobs[0].state, "changed");
  assert.equal(jobs[1].state, "blocked");
  assert.equal(jobs[1].blockedBy, "p1");
  assert.equal(jobs[2].state, "joined");
  assert.equal(jobs[3].state, "joined");
  assert.ok(!existsSync(join(r.instance!.path, "stale.txt")));
  assert.equal(readFileSync(join(r.instance!.path, "contract.txt"), "utf8"), "scout");
  assert.ok(existsSync(join(r.instance!.path, "guide.md")));
  assert.ok(!r.contributors?.includes("reader"));
  await undoBattle(world, store, r.id, cwd);
});

test("the CLI records named owners and dependencies, rejecting missing, duplicate or circular inputs", async (t) => {
  const { opts, store, world, q, parts, run } = project(t);
  run("assign", "one", "api", "maker");
  run("split", "one", "--part", "API [api] @maker", "--part", "Screen [display] @reader after p1");
  const saved = store.load().enemies[0];
  assert.deepEqual(saved.parts![1].after, ["p1"]);
  assert.equal(saved.criteria[0].owner, "maker");
  assert.throws(() => parts("A [api]", "B [display] after unknown"), /prerequisites/);
  assert.throws(() => parts("A [unknown]", "B"), /current condition/);
  assert.throws(() => planTeam(world, q, [{ condition: "api", owner: "maker" }, { condition: "api", owner: "reader" }]));
  for (const [a, b] of [["A [api]", "B [api]"], ["A after p2", "B after p1"], ["A after p9", "B"], ["A @judge", "B"]]) {
    parts(a, b);
    await assert.rejects(battle({ ...opts, formation: "siege" }), /one part|prerequisite|missing from/);
  }
  assert.equal(world.battles.length, 0);
});
