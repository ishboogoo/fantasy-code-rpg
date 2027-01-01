import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle } from "../src/battle.ts";
import { prerequisiteContext, questQueue } from "../src/queue.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { recheckBattle, reviewGoal, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";

async function pending(t: TestContext, kind: "mixed" | "automatic" | "no-file" | "review" | "votes", check = "node verify.cjs") {
  const root = mkdtempSync(join(tmpdir(), "guild-combined-vault-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(root, "copies"));
  const cwd = join(root, "project");
  mkdirSync(cwd);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd, windowsHide: true, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  writeFileSync(join(cwd, ".gitignore"), "observation.json\n");
  // Record the observation in the test's scratch folder, outside the draft.
  // An ignored file in the draft would count as a note to preserve.
  const observation = join(root, "observation.json");
  writeFileSync(join(cwd, "verify.cjs"), `
    const fs = require('node:fs');
    const state = fs.readFileSync('state.txt', 'utf8');
    const widget = fs.existsSync('widget.txt');
    fs.writeFileSync(${JSON.stringify(observation)}, JSON.stringify({ state, widget, base: process.env.FCRPG_BASE, copy: fs.realpathSync('.') }));
    if (state === 'closed' || (!widget && process.argv[2] !== 'guard')) process.exitCode = 1;
  `);
  // A part of the project whose folder has a publishing name, with an ordinary test of its own.
  mkdirSync(join(cwd, "release"));
  writeFileSync(join(cwd, "release", "package.json"), JSON.stringify({ name: "release", private: true, scripts: { test: "cd .. && node verify.cjs" } }));
  git("add", ".gitignore", "verify.cjs", "release");
  const move = (state: string) => {
    writeFileSync(join(cwd, "state.txt"), state);
    git("add", "state.txt");
    git("commit", "-qm", state);
    return git("rev-parse", "HEAD");
  };
  move("open");
  const store = new Store(cwd);
  store.init();
  const w = store.load();
  w.party.push(newCharacter("Maker", "mock", "fighter", { tier: 2, level: 8 }));
  w.enemies.push({
    id: "widget", name: "Add widget", description: "Make a widget", status: "lurking", kind: "golem",
    level: 1, budget: { gold: 1 }, approved: true, criteria: [],
  }, {
    id: "follow", name: "Use widget", description: "Use a widget", status: "lurking", kind: "golem",
    level: 1, budget: { gold: 1 }, requires: ["widget"], criteria: [{ id: "use", description: "Use it", met: false }],
  });
  const [q, next] = w.enemies;
  if (kind === "no-file") q.guard = "node verify.cjs guard";
  else q.criteria.push({ id: "works", description: "Widget works", proof: "command", check, met: false });
  if (kind !== "automatic") q.criteria.push({ id: "looks", description: "Looks right", proof: "human", met: false });
  if (kind === "review") {
    q.criteria.push({ id: "size", description: "Fits", proof: "human", met: false });
    Object.assign(w.party[0], { tier: 1, records: { fighter: { successes: 14, failures: 0, battles: 14 } } });
  }
  if (kind === "votes") {
    q.criteria.push({ id: "fit", description: "Fits", proof: "judge", met: false });
    for (const name of ["First", "Second"]) w.party.push(newCharacter(name, "mock", "mage", { tier: 1 }));
  }
  store.save(w);
  const worker = t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    if (req.prompt.startsWith("[JUDGE]")) {
      assert.notEqual(req.character.id, "maker");
      const output = req.character.id === "first" ? '{"verdicts":{"fit":true}}' : "No readable reply";
      return { output, turns: 1, costGold: 0, costMp: 0 };
    }
    if (kind !== "no-file") writeFileSync(join(req.cwd, "widget.txt"), "draft");
    return { output: "Finished", costGold: 0, costMp: 0, turns: 1 };
  });
  const b = await battle({ world: w, store, cwd, enemyId: q.id, partyIds: ["maker"], judge: { kind: kind === "votes" ? "auto" : "tests" } });
  store.save(w);
  assert.equal(b.review, "pending");
  assert.equal(b.verdict.outcome, kind === "votes" ? "retreat" : "victory");
  const view = () => vaultView(w, b.id, cwd);
  const answer = (key: string) => reviewGoal(w, b.id, cwd, false, key, "looks", "yes");
  const recheck = (key: string) => recheckBattle(w, store, b.id, cwd, false, key);
  const keep = (key: string, partial = false) => keepBattle(w, store, b.id, cwd, false, undefined, { key, partial });
  const dependent = async () => (await questQueue(w, store)).rows.find(r => r.id === next.id)?.state;
  return { w, store, cwd, git, q, next, b, worker, move, view, answer, recheck, keep, dependent, observation };
}

test("combined checks run in a new copy only after approval. A second project change invalidates that review", async t => {
  const { w, store, cwd, git, q, next, b, worker, move, view, answer, recheck, keep, dependent, observation } = await pending(t, "mixed");
  const original = b.instance!;
  const confirmed = await answer((await view()).key);
  assert.ok(confirmed.complete);
  const head = move("new setting");
  const before = git("worktree", "list", "--porcelain");
  const moved = await view();
  assert.equal(moved.needsCheck, true);
  await assert.rejects(recheck(confirmed.key), /review changed/);
  await assert.rejects(keep(moved.key, true), /project changed/);
  q.approved = false;
  await assert.rejects(recheck(moved.key), /approve/);
  q.approved = true;
  assert.equal(git("worktree", "list", "--porcelain"), before);
  const combined = await recheck(moved.key);
  const first = b.vault!.combined!.instance;
  assert.deepEqual(JSON.parse(readFileSync(observation, "utf8")),
    { state: "new setting", widget: true, base: head, copy: realpathSync(first.path) });
  assert.ok(combined.combined && !combined.needsCheck && !combined.complete);
  assert.equal(combined.goals.find(g => g.id === "looks")?.answer, undefined);
  assert.equal(git("rev-parse", "HEAD"), head);
  assert.ok(existsSync(original.path) && !existsSync(join(cwd, "widget.txt")) && !existsSync(join(cwd, "observation.json")));
  const accepted = await answer(combined.key);
  assert.ok(accepted.complete);
  const latest = move("another setting");
  await assert.rejects(keep(accepted.key), /project changed/);
  await assert.rejects(recheck(accepted.key), /review changed/);
  assert.equal(await dependent(), "blocked");
  const current = await recheck((await view()).key);
  const last = b.vault!.combined!.instance;
  assert.ok(!current.complete && !existsSync(first.path) && existsSync(original.path));
  await assert.rejects(keep(accepted.key), /review changed/);
  const final = await answer(current.key);
  store.save(w);
  const saved = store.load();
  await keepBattle(saved, store, b.id, cwd, false, undefined, { key: final.key });
  assert.equal(git("rev-parse", "HEAD"), final.revision);
  assert.ok(!existsSync(original.path) && !existsSync(last.path));
  assert.equal(git("branch", "--list", original.branch, first.branch, last.branch), "");
  assert.equal(saved.battles[0].handoff?.base, latest);
  assert.equal(saved.battles[0].handoff?.revision, final.revision);
  assert.equal((await questQueue(saved, store)).next, next.id);
  assert.ok((await prerequisiteContext(saved, saved.enemies[1], cwd)).includes(final.revision!));
  assert.equal(worker.mock.callCount(), 1);
});

test("a saved quest that tests a folder called release can be checked again, approved again and kept", async t => {
  const { store, w, cwd, git, b, move, view, answer, recheck, keep, observation } = await pending(t, "mixed", "npm --prefix release test");
  await answer((await view()).key);
  const head = move("new setting");
  const moved = await view();
  assert.equal(moved.needsCheck, true);
  const combined = await recheck(moved.key);
  assert.deepEqual([combined.needsCheck, combined.complete, JSON.parse(readFileSync(observation, "utf8")).base], [false, false, head]);
  const accepted = await answer(combined.key);
  assert.ok(accepted.complete);
  store.save(w);
  await keep(accepted.key);
  assert.equal(git("rev-parse", "HEAD"), accepted.revision);
  assert.ok(existsSync(join(cwd, "widget.txt")));
  assert.equal(b.review, "kept");
});

test("replacing a combined draft and keeping the next one preserve private notes and later commits", async t => {
  const { cwd, git, b, move, view, recheck, keep } = await pending(t, "automatic");
  const original = b.instance!;
  move("first change");
  await recheck((await view()).key);
  const first = b.vault!.combined!.instance;
  const note = join(first.path, "notes.txt");
  writeFileSync(note, "mine");
  move("next change");
  const final = await recheck((await view()).key);
  assert.equal(readFileSync(note, "utf8"), "mine");
  const last = b.vault!.combined!.instance;
  const ignored = join(last.path, "observation.json");
  writeFileSync(ignored, "private");
  writeFileSync(join(original.path, "widget.txt"), "unreviewed");
  git("-C", original.path, "commit", "-am", "continue editing");
  const newer = git("-C", original.path, "rev-parse", "HEAD");
  await keep(final.key);
  assert.equal(git("rev-parse", "HEAD"), final.revision);
  assert.equal(readFileSync(join(cwd, "widget.txt"), "utf8"), "draft");
  assert.equal(git("rev-parse", original.branch), newer);
  assert.equal(readFileSync(join(original.path, "widget.txt"), "utf8"), "unreviewed");
  assert.equal(readFileSync(ignored, "utf8"), "private");
  assert.equal(readFileSync(note, "utf8"), "mine");
  assert.ok(!existsSync(join(cwd, "notes.txt")) && !existsSync(join(cwd, "observation.json")));
});

test("Keep leaves both staged and unstaged changes in the superseded original", async t => {
  const { cwd, git, b, move, view, recheck, keep } = await pending(t, "automatic");
  const original = b.instance!;
  move("changed");
  const combined = await recheck((await view()).key);
  const widget = join(original.path, "widget.txt");
  writeFileSync(widget, "staged");
  git("-C", original.path, "add", "widget.txt");
  writeFileSync(widget, "later edit");
  await keep(combined.key);
  assert.equal(readFileSync(join(cwd, "widget.txt"), "utf8"), "draft");
  assert.equal(git("-C", original.path, "show", ":widget.txt"), "staged");
  assert.equal(readFileSync(widget, "utf8"), "later edit");
});

test("a failed combined check replaces old evidence and only an explicit partial Keep can land it", async t => {
  const { w, cwd, q, next, b, worker, move, view, recheck, keep, dependent } = await pending(t, "automatic");
  const original = b.instance!;
  assert.deepEqual(b.handoff?.passing, ["works"]);
  move("closed");
  const moved = await view();
  const checked = await recheck(moved.key);
  assert.equal(checked.goals[0].passed, false);
  assert.equal(checked.goals[0].met, false);
  assert.equal(checked.complete, false);
  await assert.rejects(keep(moved.key, true), /review changed/);
  await assert.rejects(keep(checked.key), /unfinished/);
  assert.equal(b.review, "pending");
  assert.ok(existsSync(original.path) && !existsSync(join(cwd, "widget.txt")));
  await keep(checked.key, true);
  assert.equal(readFileSync(join(cwd, "widget.txt"), "utf8"), "draft");
  assert.equal(b.review, "kept");
  assert.equal(b.vault?.partial, true);
  assert.deepEqual(b.handoff?.passing, []);
  assert.deepEqual(b.handoff?.failing, ["works"]);
  assert.equal(q.criteria[0].met, false);
  assert.notEqual(b.verdict.outcome, "victory");
  assert.equal(await dependent(), "blocked");
  await assert.rejects(prerequisiteContext(w, next, cwd), /kept in the Vault/);
  assert.equal(worker.mock.callCount(), 1);
});

test("a guard can stop even a no-file recheck. The old review survives and the next draft needs a new answer", async t => {
  const { git, b, move, view, answer, recheck, keep, dependent } = await pending(t, "no-file");
  assert.ok(!existsSync(b.instance!.path));
  await answer((await view()).key);
  const closed = move("closed");
  const before = git("worktree", "list", "--porcelain");
  await assert.rejects(recheck((await view()).key), /safety check failed/);
  assert.equal(git("worktree", "list", "--porcelain"), before);
  assert.equal(git("rev-parse", "HEAD"), closed);
  assert.equal(b.review, "pending");
  assert.equal(b.vault?.combined, undefined);
  assert.equal(await dependent(), "blocked");
  const latest = move("reopened");
  const checked = await recheck((await view()).key);
  assert.equal(checked.goals[0].answer, undefined);
  assert.equal(checked.revision, latest);
  await keep((await answer(checked.key)).key);
  assert.equal(git("rev-parse", "HEAD"), latest);
  assert.equal(await dependent(), "ready");
});

test("the CLI requires a fresh goal answer and a separate Keep after checking the combined draft", async t => {
  const { cwd, b, move, store } = await pending(t, "mixed");
  const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
  const run = (ok: boolean, ...args: string[]) => {
    const r = spawnSync(process.execPath, [cli, args[0], b.id, ...args.slice(1), "--json"], { cwd, windowsHide: true, encoding: "utf8" });
    assert.equal(r.status === 0, ok, r.stdout + r.stderr);
    return r.stdout;
  };
  const old = JSON.parse(run(true, "vault"));
  run(false, "keep");
  run(false, "review", "1", "yes", old.key); // not a player goal
  move("new");
  run(false, "recheck", old.key);
  const moved = JSON.parse(run(true, "vault"));
  assert.equal(moved.needsCheck, true);
  const checked = JSON.parse(run(true, "recheck", moved.key));
  const yes = JSON.parse(run(true, "review", "2", "yes", checked.key));
  run(false, "keep", checked.key);
  assert.equal(store.load().battles[0].review, "pending");
  assert.equal(store.load().enemies[0].criteria[1].met, false);
  run(true, "keep", yes.key);
  assert.equal(store.load().battles[0].review, "kept");
  assert.equal((await questQueue(store.load(), store)).rows.find(r => r.id === "follow")?.state, "ready");
});

test("old pending drafts need individual answers too and a check cannot be replaced while reviewing", async t => {
  const { b, w, cwd, q, answer, view, keep } = await pending(t, "mixed");
  delete b.vault;
  const start = await view();
  await assert.rejects(keep(start.key), /unfinished/);
  await assert.rejects(reviewGoal(w, b.id, cwd, false, start.key, "works", "yes"), /review changed/);
  const reviewed = await answer(start.key);
  await assert.rejects(reviewGoal(w, b.id, cwd, false, reviewed.key, "looks", "maybe"), /review changed/);
  q.criteria[0].check = "node other.cjs";
  await assert.rejects(keep(reviewed.key), /goals changed/);
  assert.equal(b.review, "pending");
});

test("a Yes on unfinished work and a provisional promotion never approve the next version", async t => {
  const { w, q, cwd, b, store, answer, view, keep, dependent, worker } = await pending(t, "review");
  const maker = w.party[0];
  assert.equal(maker.tier, 1);
  await keep((await answer((await view()).key)).key, true);
  assert.equal(b.verdict.outcome, "retreat");
  assert.equal(maker.tier, 1);
  assert.equal(maker.records.fighter!.battles, 15);
  assert.equal(maker.records.fighter!.successes, 14 + 2 / 3);
  assert.equal(b.counted!.maker.s, 2 / 3);
  assert.equal(await dependent(), "blocked");
  worker.mock.mockImplementation(async (req: AdapterRequest) => {
    writeFileSync(join(req.cwd, "widget.txt"), "revised");
    return { output: "Revised", costGold: 0, costMp: 0, turns: 1 };
  });
  const next = await battle({ world: w, store, cwd, enemyId: q.id, partyIds: ["maker"], judge: { kind: "tests" } });
  assert.deepEqual(next.awaitingYou, ["looks", "size"]);
  const latest = await vaultView(w, next.id, cwd);
  const one = await reviewGoal(w, next.id, cwd, false, latest.key, "size", "yes");
  assert.equal(one.complete, false);
  await assert.rejects(keepBattle(w, store, next.id, cwd, false, undefined, { key: one.key }), /unfinished/);
  assert.equal(await dependent(), "blocked");
  const two = await reviewGoal(w, next.id, cwd, false, one.key, "looks", "yes");
  await keepBattle(w, store, next.id, cwd, false, undefined, { key: two.key });
  assert.equal(await dependent(), "ready");
  assert.equal(maker.tier, 2);
});

test("one Yes and a missing independent vote cannot certify the work", async t => {
  const { answer, view, dependent, keep } = await pending(t, "votes");
  const original = await view();
  const judged = original.goals.find(g => g.id === "fit")!;
  assert.deepEqual(judged.vote, { id: "fit", yes: 1, received: 1, expected: 2 });
  assert.equal(judged.ask, false);
  assert.equal(judged.met, false);
  const answered = await answer(original.key);
  assert.equal(answered.complete, false);
  await keep(answered.key, true);
  assert.equal(await dependent(), "blocked");
});
