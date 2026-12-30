import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle, undoBattle } from "../src/battle.ts";
import { keptInput, prerequisiteContext, questQueue } from "../src/queue.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { containsCheck, failCheck } from "./support/checks.ts";
import { testEnv } from "./support/fake-cli.ts";

function project(t: TestContext, initial = "") {
  const root = mkdtempSync(join(tmpdir(), "guild-current-checks-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(root, "drafts"));
  const cwd = join(root, "project");
  mkdirSync(cwd);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, windowsHide: true });
  git("init", "-q", "-b", "main");
  writeFileSync(join(cwd, "widgets.txt"), initial);
  git("add", "widgets.txt");
  git("commit", "-qm", "Initial");
  const store = new Store(cwd);
  store.init();
  const world = store.load();
  world.party.push(newCharacter("Maker", "mock", "fighter", { tier: 2, level: 8 }));
  world.enemies.push({
    id: "widgets", name: "Widgets", description: "Show both widgets", level: 1, kind: "golem", status: "lurking",
    budget: { gold: 1 }, criteria: [
      ...["A", "B"].map(id => ({ id, description: id, check: containsCheck("widgets.txt", id), met: initial.includes(id) })),
      { id: "layout", description: "Layout", proof: "human", met: true },
      { id: "copy", description: "Copy", proof: "judge", met: true },
    ],
  }, {
    id: "next", name: "Next", description: "Use both widgets", level: 1, kind: "orc", status: "lurking",
    requires: ["widgets"], budget: { gold: 1 }, criteria: [{ id: "use", description: "Use both", met: false }],
  });
  store.save(world);
  const [q, next] = world.enemies;
  let draft = "";
  const worker = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    writeFileSync(join(req.cwd, "widgets.txt"), draft);
    return { output: "Updated widgets", turns: 1, costGold: 0, costMp: 0 };
  });
  const fight = async (text: string, replace?: string) => {
    draft = text;
    const report = await battle({ world, store, cwd, enemyId: q.id, partyIds: ["maker"], judge: { kind: "tests" },
      again: replace ? { battle: replace, notes: [] } : undefined });
    store.save(world);
    return report;
  };
  return { world, store, cwd, q, next, fight, worker };
}

test("keeping two partial attempts cannot combine command passes from different drafts", async (t) => {
  const { world, store, cwd, q, next, fight } = project(t);
  const first = await fight("A");
  assert.equal(first.verdict.outcome, "retreat");
  await keepBattle(world, store, first.id, cwd);
  store.save(world);
  const second = await fight("B");
  assert.deepEqual(second.handoff?.failing, ["A"]);
  assert.deepEqual(second.handoff?.passing, ["B"]);
  assert.deepEqual(q.criteria.map(k => k.met), [false, true, true, true]);
  assert.equal(second.awaitingYou, undefined);
  assert.equal(second.verdict.outcome, "retreat");
  assert.equal(second.verdict.correctness, 0.75);
  await keepBattle(world, store, second.id, cwd);
  store.save(world);
  assert.equal((await questQueue(world, store)).rows.find(r => r.id === next.id)?.state, "blocked");
  await assert.rejects(prerequisiteContext(world, next, cwd), /kept in the Vault/);
  // A legacy report might already have recorded a win despite the failed check.
  const old = store.load();
  old.battles.at(-1)!.verdict.outcome = "victory";
  old.enemies[0].criteria[0].met = true;
  assert.equal(keptInput(old, old.enemies[0]), undefined);
  const final = await fight("AB");
  assert.equal(final.verdict.outcome, "victory");
  await keepBattle(world, store, final.id, cwd);
  assert.match(await prerequisiteContext(world, next, cwd), /Kept quest inputs/);
  q.criteria[1].id = q.criteria[0].id;
  assert.equal(keptInput(world, q), undefined);
});

test("critical failure and Undo after a revised draft restore command flags from the original project", async (t) => {
  const { store, cwd, q, fight } = project(t, "A");
  q.guard = failCheck;
  assert.equal((await fight("B")).verdict.outcome, "critical");
  assert.deepEqual(q.criteria.map(k => k.met), [true, false, true, true]);
  delete q.guard;
  const pending = await fight("B");
  const revised = await fight("B revised", pending.id);
  const loaded = store.load();
  assert.deepEqual(loaded.enemies[0].criteria.map(k => k.met), [false, true, true, true]);
  await undoBattle(loaded, store, revised.id, cwd);
  assert.deepEqual(loaded.enemies[0].criteria.map(k => k.met), [true, false, true, true]);
  assert.equal(readFileSync(join(cwd, "widgets.txt"), "utf8"), "A");
});

test("ambiguous saved condition IDs stop dispatch before any worker runs", async (t) => {
  const { world, q, fight, worker } = project(t);
  for (const id of ["A", "  "]) {
    q.criteria[1].id = id;
    await assert.rejects(fight("A"), /different ID/);
  }
  assert.equal(worker.mock.callCount(), 0);
  assert.equal(world.battles.length, 0);
});
