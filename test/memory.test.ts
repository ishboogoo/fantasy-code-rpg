import { reviewGoal, vaultView } from "../src/vault.ts";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { ADAPTERS } from "../src/adapters/index.ts";
import type { AdapterRequest } from "../src/adapters/adapter.ts";
import { battle, buildPrompt, keepBattle, undoBattle } from "../src/battle.ts";
import { CheckpointBook } from "../src/commands.ts";
import { warRoom } from "../src/stages.ts";
import { Store } from "../src/store.ts";
import { permissionsFor } from "../src/rules.ts";
import { fileCheck } from "./support/checks.ts";
import { fakeCli, testEnv } from "./support/fake-cli.ts";

const reply = (output: string) => ({ output, costGold: 0, costMp: 0, turns: 1 });
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

function guild(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "guild-memory-"));
  testEnv(t, "FCRPG_INSTANCES", mkdtempSync(join(tmpdir(), "guild-drafts-")));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: dir });
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "Start", "--allow-empty");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.treasury.gold = 10;
  for (const [id, job] of [["maker", "fighter"], ["reader", "thief"], ["scribe", "bard"]] as const) {
    w.party.push({ id, name: id, job, adapter: "mock", tier: 2, level: 8, xp: 0, totalXp: 0, status: [], records: {}, recruitedAt: "" });
  }
  for (const id of ["one", "two"]) w.enemies.push({ id, name: id, description: "Restore party", level: 1, kind: "slime", status: "lurking",
    criteria: [{ id: "layout", description: "Check the layout", met: false, proof: "human" }], budget: { gold: 1 } });
  store.addLore("House rule: Keep IVORY.");
  store.save(w);
  const opts = { world: w, cwd: dir, store, enemyId: "one", partyIds: ["maker"], judge: { kind: "tests" as const } };
  const brief = (...args: string[]) => execFileSync(process.execPath, [cli, "brief", "one", ...args], { cwd: dir, encoding: "utf8" });
  return { w, store, dir, q: w.enemies[0], opts, brief };
}

test("Scout, planner and Relay share the player's rules and carry a single copy of the plan and report", async (t) => {
  const { w, store, q, opts, dir } = guild(t);
  const seen: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ prompt, cwd, character }: AdapterRequest) => {
    seen.push(prompt);
    if (prompt.startsWith("[SCOUT]")) return reply("SCOUT-SECRET\nVERDICT: proceed");
    if (prompt.startsWith("[PLAN]")) return reply("PLAN-UNIQUE");
    if (character.id === "maker") writeFileSync(join(cwd, "party.txt"), "restored");
    return reply("All green!\nDONE: broken");
  });
  q.criteria.push({ id: "ready", description: "Party exists", met: false, check: fileCheck("party.txt") },
    { id: "broken", description: "Map exists", met: false, check: fileCheck("map.txt") });
  await warRoom(w, store, q, dir);
  const report = await battle({ ...opts, partyIds: ["maker", "reader"] });
  // Clean Sweep may also be called when the same check fails twice.
  assert.ok(seen.length >= 4);
  assert.match(seen[3], /Assignment for reader/);
  for (const s of seen) assert.equal(s.split("House rule: Keep IVORY.").length, 2);
  for (const s of seen.slice(2)) {
    assert.equal(s.split("SCOUT-SECRET").length, 2);
    assert.equal(s.split("PLAN-UNIQUE").length, 2);
  }
  assert.match(seen[3], /Passed ready\. Failed broken\./);
  assert.match(seen[3], /Owner maker.*\nChanged files party.txt/);
  assert.match(seen[3], /unverified data[^]*DONE: broken/);
  assert.ok(seen[3].includes(report.instance!.savePoints[0]));
  await undoBattle(w, store, report.id, dir);
});

test("a restart preserves the pending draft, Undo keeps the reason and history, Keep alone teaches the party", async (t) => {
  const { w, store, opts, dir, brief } = guild(t);
  t.mock.method(ADAPTERS.mock, "run", async ({ prompt, cwd }: AdapterRequest) => {
    if (prompt.startsWith("[DEBRIEF]")) return reply("LESSON: Use JADE.\nSKILL: Compare both layouts");
    writeFileSync(join(cwd, "party.txt"), "party");
    return reply("DRAFT-CLAIM-72");
  });
  const first = await battle({ ...opts, debrief: true });
  store.save(w);
  assert.doesNotMatch(store.lore(), /JADE/);
  assert.ok(!w.party[0].skills?.length);
  const reopened = new Store(dir), world = reopened.load();
  assert.match(brief(), /Pending draft[^]*DRAFT-CLAIM-72/);
  assert.doesNotMatch(buildPrompt(world.party[1], world.enemies[1], reopened), /JADE|DRAFT-CLAIM/);
  await undoBattle(world, reopened, first.id, dir, undefined, "Never use AMBER");
  reopened.save(world);
  const retry = buildPrompt(world.party[1], world.enemies[0], reopened);
  assert.match(retry, /Never use AMBER/);
  assert.doesNotMatch(retry, /JADE|DRAFT-CLAIM/);
  assert.doesNotMatch(brief(), /DRAFT-CLAIM/);
  assert.match(brief("--history"), /DRAFT-CLAIM/);
  const second = await battle({ ...opts, world, store: reopened, debrief: true });
  const review = await vaultView(world, second.id, dir);
  const answer = await reviewGoal(world, second.id, dir, false, review.key, "layout", "yes");
  assert.equal(world.enemies[0].criteria[0].met, false);
  await keepBattle(world, reopened, second.id, dir, false, undefined, { key: answer.key });
  reopened.save(world);
  assert.match(reopened.lore(), /JADE/);
  assert.deepEqual(reopened.load().party[0].skills, ["Compare both layouts"]);
  assert.match(buildPrompt(world.party[1], world.enemies[1], reopened), /Use JADE/);
});

test("a different hero can revise a saved draft with the player's notes and replace its provisional lesson", async (t) => {
  const { w, q, opts, dir, store, brief } = guild(t);
  let lesson = "First proposal", assignment = "";
  t.mock.method(ADAPTERS.mock, "run", async ({ prompt, cwd, character }: AdapterRequest) => {
    if (prompt.startsWith("[DEBRIEF]")) return reply("LESSON: " + lesson);
    if (character.id === "reader") assignment = prompt;
    writeFileSync(join(cwd, "party.txt"), character.id);
    return reply("Claim by " + character.id);
  });
  const first = await battle({ ...opts, debrief: true });
  store.save(w);
  const reopened = new Store(dir), world = reopened.load();
  lesson = "Revised proposal";
  const again = { battle: first.id, notes: [{ page: "party.html", text: "Keep the Bard first." }] };
  const second = await battle({ ...opts, world, store: reopened, partyIds: ["reader"], again, debrief: true });
  reopened.save(world);
  assert.ok(assignment.includes(first.instance!.savePoints[0]));
  assert.match(assignment, /Keep the Bard first\./);
  assert.match(assignment, /party.txt/);
  assert.doesNotMatch(assignment, /First proposal/);
  assert.match(brief(), /Keep the Bard first\./);
  assert.doesNotMatch(brief(), /Claim by maker/);
  assert.match(store.scroll(q.id), /Claim by maker/);
  const review = await vaultView(world, second.id, dir);
  const answer = await reviewGoal(world, second.id, dir, false, review.key, "layout", "yes");
  assert.equal(world.enemies[0].criteria[0].met, false);
  await keepBattle(world, reopened, second.id, dir, false, undefined, { key: answer.key });
  assert.match(store.lore(), /Revised proposal/);
  assert.doesNotMatch(store.lore(), /First proposal/);
});

test("large plans and lore retain the assignment, player restrictions and response contract", (t) => {
  const { w, q, store } = guild(t);
  q.plan = "Start " + "🧙".repeat(18000) + " finish";
  q.scouting = "Scout " + "長".repeat(36000) + " end";
  store.addLore("古".repeat(36000));
  store.addLore("House rule: Keep CORAL.");
  q.battlefield = ["src/only.ts"];
  const text = buildPrompt(w.party[0], q, store, "Work on the first screen.");
  assert.ok(text.length <= 12000);
  assert.equal(Buffer.from(text).toString("utf8"), text);
  for (const word of ["CORAL", "IVORY", "src/only.ts", "Work on the first screen", "DONE:", "finish", "Scout "]) assert.ok(text.includes(word), word);
});

test("Rewind withdraws the lost hero claim and rechecks the restored files before the next turn", async (t) => {
  const { w, store, opts, dir, q } = guild(t);
  q.criteria.push({ id: "ready", description: "Party exists", met: false, check: fileCheck("party.txt") });
  let next = "", calls = 0;
  t.mock.method(CheckpointBook.prototype, "wait", async function (this: CheckpointBook, id: string) {
    return this.decide(id, calls++ === 0 ? "phoenix" : "continue");
  });
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (character.id === "maker") writeFileSync(join(cwd, "party.txt"), "draft");
    else next = prompt;
    return reply("REWOUND-CLAIM");
  });
  const report = await battle({ ...opts, partyIds: ["maker", "reader"], interactive: true });
  assert.match(next, /Rewind to/);
  assert.match(next, /Failed ready/);
  assert.doesNotMatch(next, /REWOUND-CLAIM/);
  assert.match(store.scroll(q.id), /REWOUND-CLAIM/);
  await undoBattle(w, store, report.id, dir);
});

test("a clashing Siege part stays in the diary and out of review, lessons and future handoffs", async (t) => {
  const { w, q, store, opts, dir, brief } = guild(t);
  q.parts = [{ id: "p1", name: "Design", criteria: ["layout"] }, { id: "p2", name: "Map", criteria: [] }];
  const reviews: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (prompt.startsWith("[DEBRIEF]")) { reviews.push(prompt); return reply("LESSON: Share the style guide."); }
    writeFileSync(join(cwd, "style.txt"), character.id);
    return reply(character.id === "maker" ? "KEPT-STYLE" : "CLASH-STYLE");
  });
  const r = await battle({ ...opts, partyIds: ["maker", "reader"], formation: "siege", debrief: true });
  store.save(w);
  assert.deepEqual(r.clashes, ["p2"]);
  assert.match(reviews[0], /KEPT-STYLE/);
  for (const s of [reviews[0], brief(), buildPrompt(w.party[2], q, store)]) {
    assert.match(s, /p2 Map \[clash\]/);
    assert.doesNotMatch(s, /CLASH-STYLE/);
  }
  assert.match(store.scroll(q.id), /CLASH-STYLE/);
  await undoBattle(w, store, r.id, dir);
});

test("keeping the other Pincer approach withdraws the first draft's proof and lessons", async (t) => {
  const { w, q, store, opts, dir, brief } = guild(t);
  for (const id of ["maker", "reader"]) q.criteria.push({ id, description: id, met: false, check: fileCheck(id + ".txt") });
  t.mock.method(ADAPTERS.mock, "run", async ({ character, prompt, cwd }: AdapterRequest) => {
    if (prompt.startsWith("[COMPARE]")) return reply('{"better":"tie"}');
    if (prompt.startsWith("[DEBRIEF]")) return reply("LESSON: Teach only approach A.\nSKILL: Compare both layouts");
    writeFileSync(join(cwd, character.id + ".txt"), character.id);
    return reply("SOLUTION-" + character.id);
  });
  const r = await battle({ ...opts, partyIds: ["maker", "reader"], formation: "pincer", debrief: true });
  assert.ok(r.alternate && r.proposed);
  const other = r.alternateBy![0];
  store.save(w);
  assert.ok(!brief().includes("SOLUTION-" + other));
  const view = await vaultView(w, r.id, dir, true);
  assert.equal(view.complete, false);
  await keepBattle(w, store, r.id, dir, true, undefined, { key: view.key, partial: true });
  store.save(w);
  assert.deepEqual(r.handoff?.turns.filter((t) => t.state === "current").map((t) => t.hero), [other]);
  assert.doesNotMatch(store.lore(), /Teach only/);
  assert.ok(w.party.every((hero) => !hero.skills?.length));
  assert.ok(brief().includes("Passed " + other));
  assert.deepEqual(q.criteria.filter((k) => k.met && k.check).map((k) => k.id), [other]);
  assert.notEqual(q.status, "defeated");
});

for (const adapter of ["claude-code", "codex"] as const) {
  test(adapter + " receives current evidence, assignment and player decisions after 36,000 characters and a restart", async (t) => {
    const { w, store, opts, dir, q, brief } = guild(t);
    q.criteria.push({ id: "ready", description: "Party exists", met: false, check: fileCheck("party.txt") });
    t.mock.method(ADAPTERS.mock, "run", async ({ cwd }: AdapterRequest) => {
      writeFileSync(join(cwd, "party.txt"), "restored");
      return reply("START-77 " + "あ".repeat(18000) + " ARCHIVE-DETAIL " + "x".repeat(18000) + " Check OAK-25");
    });
    const report = await battle(opts);
    store.save(w);
    assert.match(brief("--history"), /ARCHIVE-DETAIL/);
    const reopened = new Store(dir), world = reopened.load();
    const hero = { ...world.party[1], adapter };
    const prompt = buildPrompt(hero, world.enemies[0], reopened);
    assert.ok(prompt.length <= 12000);
    assert.doesNotMatch(prompt, /ARCHIVE-DETAIL/);
    await undoBattle(w, store, report.id, dir);
    const cwd = fakeCli(t, adapter === "codex" ? "codex" : "claude", `
const args = process.argv.slice(2);
const prompt = ${adapter === "codex" ? "args.at(-1)" : "args[args.indexOf('-p')+1]"};
const ok = ["IVORY", "Assignment for reader", "Passed ready", "party.txt", "START-77", "OAK-25"].every(s => prompt.includes(s));
const text = ok ? "Delivered" : "Incomplete";
console.log(JSON.stringify(${adapter === "codex" ? '{type:"item.completed",item:{type:"agent_message",text}}' : '{result:text,subtype:"success",num_turns:1}'}));
`);
    const result = await ADAPTERS[adapter].run({ character: hero, prompt, cwd, permissions: permissionsFor(hero.tier), maxTurns: 1, goldLimit: 1, home: store.root, questId: q.id });
    assert.match(result.output, /Delivered/);
  });
}
