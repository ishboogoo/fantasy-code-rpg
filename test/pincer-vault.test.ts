import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle } from "../src/battle.ts";
import { previewAssessment, reassess } from "../src/reassessment.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { recheckBattle, reviewGoal, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";

async function pincer(t: TestContext, rejectOther: boolean) {
  const root = mkdtempSync(join(tmpdir(), "pincer-vault-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(root, "copies"));
  const cwd = join(root, "project"), log = join(root, "guards.txt");
  mkdirSync(cwd);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", windowsHide: true }).trim();
  git("init", "-q", "-b", "main");
  writeFileSync(join(cwd, "test.cjs"), `
    const fs = require('node:fs');
    const author = fs.readFileSync('work.txt', 'utf8');
    if (process.argv[2] === 'guard') {
      fs.appendFileSync(${JSON.stringify(log)}, author + '\\n');
      if (${rejectOther} && author === 'birch') process.exitCode = 1;
    }
  `);
  git("add", "test.cjs");
  git("commit", "-qm", "start");
  const store = new Store(cwd);
  store.init();
  const w = store.load();
  for (const name of ["Ash", "Birch"]) w.party.push(newCharacter(name, "mock", "fighter", {
    tier: 1, level: 8, records: { fighter: { successes: 14, failures: 0, battles: 14 } },
  }));
  w.party.push(newCharacter("Reader", "mock", "mage", { tier: 1 }));
  w.enemies.push({
    id: "work", name: "Two drafts", kind: "golem", description: "Write it", status: "lurking", level: 1,
    approved: true, budget: { gold: 1 }, guard: "node test.cjs guard",
    criteria: [{ id: "file", description: "It exists", check: "node test.cjs", met: false }],
  });
  if (!rejectOther) w.enemies[0].criteria.push(
    { id: "fit", description: "It fits", proof: "judge", met: false },
    { id: "looks", description: "It looks right", proof: "human", met: false });
  store.save(w);
  const judges: string[] = [];
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    let output = "Done";
    if (req.prompt.startsWith("[COMPARE]")) output = '{"better":"tie"}';
    else if (req.prompt.startsWith("[JUDGE]")) {
      judges.push(req.character.id);
      output = '{"verdicts":{"fit":true}}';
    } else writeFileSync(join(req.cwd, "work.txt"), req.character.id);
    return { output, turns: 1, costGold: 0, costMp: 0 };
  });
  const b = await battle({ world: w, store, cwd, enemyId: "work", partyIds: ["ash", "birch"],
    judge: { kind: "auto" }, formation: "pincer" });
  store.save(w);
  assert.ok(b.alternate);
  assert.deepEqual(b.alternateBy, ["birch"]);
  const view = await vaultView(w, b.id, cwd, true);
  assert.equal(view.head, b.alternate.base);
  assert.equal(view.needsCheck, true);
  assert.equal(view.complete, false);
  const guards = () => readFileSync(log, "utf8").trim().split("\n");
  const keep = (key: string, partial = false) => keepBattle(w, store, b.id, cwd, true, undefined, { key, partial });
  const recheck = () => recheckBattle(w, store, b.id, cwd, true, view.key);
  return { cwd, w, b, store, guards, judges, view, keep, recheck };
}

test("a guarded alternate cannot land even as partial work before its own guard passes", async t => {
  const { cwd, w, b, guards, view, keep, recheck } = await pincer(t, true);
  await assert.rejects(keep(view.key), /safety check on this alternate draft/);
  await assert.rejects(keep(view.key, true), /safety check on this alternate draft/);
  assert.deepEqual(guards(), ["ash"]);
  await assert.rejects(recheck(), /safety check failed/);
  assert.deepEqual(guards(), ["ash", "birch"]);
  await assert.rejects(keep(view.key, true), /safety check on this alternate draft/);
  assert.ok(!existsSync(join(cwd, "work.txt")) && existsSync(b.alternate!.path));
  assert.equal(b.review, "pending");
  assert.equal((await vaultView(w, b.id, cwd)).complete, true);
});

test("an approved alternate needs fresh reviewers and answers and never promotes the rejected worker", async t => {
  const { cwd, w, b, store, guards, judges, view, keep, recheck } = await pincer(t, false);
  const checked = await recheck();
  assert.deepEqual(guards(), ["ash", "birch"]);
  assert.deepEqual(judges, ["reader"]);
  assert.ok(checked.combined && checked.canAssess && !checked.needsCheck && !checked.complete);
  await assert.rejects(keep(view.key), /review changed/);
  const plan = await previewAssessment(w, store, b.id, cwd, true, checked.key);
  assert.deepEqual(plan.readers.map(r => r.id), ["reader"]);
  const assessed = await reassess(w, store, b.id, cwd, true, checked.key, plan.ticket);
  assert.deepEqual(judges, ["reader", "reader"]);
  await assert.rejects(keep(assessed.key), /unfinished/);
  const final = await reviewGoal(w, b.id, cwd, true, assessed.key, "looks", "yes");
  assert.ok(final.complete);
  assert.equal(w.party[0].records.fighter!.successes, 15);
  await keep(final.key);
  assert.equal(readFileSync(join(cwd, "work.txt"), "utf8"), "birch");
  assert.deepEqual(b.promotions, []);
  assert.deepEqual(b.counted, {});
  assert.equal(w.party[0].tier, 1);
  assert.deepEqual(w.party[0].records.fighter, { successes: 14, failures: 0, battles: 14 });
});
