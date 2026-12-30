import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { battle } from "../src/battle.ts";
import { isTestFile } from "../src/check-ground.ts";
import { oldCodeEvidence, oldCodeNote, tryOnOldCode } from "../src/old-code.ts";
import { Store } from "../src/store.ts";
import type { Enemy, InstanceInfo } from "../src/types.ts";

const CHECK = `"${process.execPath}" test/run.cjs`;
/** Runs every test/*.t.cjs file, and leaves litter behind, as real checks do. */
const RUNNER = "const fs = require('fs'); fs.writeFileSync('litter.txt', 'x'); for (const f of fs.readdirSync(__dirname)) if (f.endsWith('.t.cjs')) require('./' + f);";
const quest = (check = CHECK) => ({ id: "q1", name: "x", criteria: [{ id: "works", description: "works", met: false, check }] }) as unknown as Enemy;

/** A battle's copy: `before` is the project, `work` is what the hero did to it (null deletes a file). */
function copy(before: Record<string, string>, work: Record<string, string | null>) {
  const path = mkdtempSync(join(tmpdir(), "sp-old-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: path, encoding: "utf8" }).trim();
  const put = (files: Record<string, string | null>) => { for (const [f, text] of Object.entries(files)) { if (text === null) { git("rm", "-q", f); continue; } mkdirSync(dirname(join(path, f)), { recursive: true }); writeFileSync(join(path, f), text); } };
  const save = () => { git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", "x"); return git("rev-parse", "HEAD"); };
  git("init", "-q"); put({ "test/run.cjs": RUNNER, ".gitignore": "installed/\n", ...before });
  const base = save(); put(work); const head = save();
  mkdirSync(join(path, "installed")); writeFileSync(join(path, "installed", "tool.txt"), "kept");
  return { inst: { branch: "b", path, base, savePoints: [head] } as InstanceInfo, path, git, head };
}
const OLD = "exports.add = (a, b) => a - b;", NEW = "exports.add = (a, b) => a + b;";
const GOOD = "if (require('../sum.cjs').add(2, 2) !== 4) process.exit(1);", EMPTY = "require('../sum.cjs').add(2, 2);";
const met = new Set(["works"]);

test("a test that notices the change fails on the old code; one that doesn't is remarked on", async () => {
  const good = copy({ "sum.cjs": OLD }, { "sum.cjs": NEW, "test/sum.t.cjs": GOOD });
  const a = await tryOnOldCode(quest(), good.inst, met);
  assert.deepEqual(a, [{ check: CHECK, tests: ["test/sum.t.cjs"], passesOnOldCode: false }]);
  assert.equal(oldCodeNote(a), "");
  assert.match(oldCodeEvidence(a), /FAILS there and passes with the change/);

  const empty = copy({ "sum.cjs": OLD }, { "sum.cjs": NEW, "extra.cjs": "1", "test/sum.t.cjs": EMPTY });
  const b = await tryOnOldCode(quest(), empty.inst, met);
  assert.equal(b[0]!.passesOnOldCode, true);
  assert.match(oldCodeNote(b), /also pass on the old code with the new or changed tests \(test\/sum\.t\.cjs\), so they don't show that this change works/);
  assert.match(oldCodeEvidence(b), /a remark, not a verdict/);

  // The copy is exactly as it was: the work, nothing left behind, and what was installed is still there.
  for (const c of [good, empty]) {
    assert.equal(c.git("status", "--porcelain"), "");
    assert.equal(c.git("rev-parse", "HEAD"), c.head);
    assert.equal(readFileSync(join(c.path, "sum.cjs"), "utf8"), NEW);
    assert.equal(existsSync(join(c.path, "litter.txt")), false);
    assert.equal(readFileSync(join(c.path, "installed", "tool.txt"), "utf8"), "kept");
  }
  assert.equal(existsSync(join(empty.path, "extra.cjs")), true);
});

test("a check that rebuilds an ignored folder leaves the battle's own build in place", async () => {
  const BUILD = `"${process.execPath}" -e "const fs=require('fs'); fs.mkdirSync('dist',{recursive:true}); fs.writeFileSync('dist/sum.cjs', fs.readFileSync('sum.cjs')); if (require('./dist/sum.cjs').add(2,2)!==4) process.exit(1);"`;
  const c = copy({ "sum.cjs": OLD, ".gitignore": "installed/\ndist/\n" }, { "sum.cjs": NEW, "test/sum.t.cjs": GOOD });
  mkdirSync(join(c.path, "dist"));
  writeFileSync(join(c.path, "dist", "sum.cjs"), NEW);
  const tries = await tryOnOldCode(quest(BUILD), c.inst, met);
  assert.equal(tries[0]!.passesOnOldCode, false);
  assert.equal(readFileSync(join(c.path, "sum.cjs"), "utf8"), NEW);
  assert.equal(readFileSync(join(c.path, "dist", "sum.cjs"), "utf8"), NEW);
  assert.equal(readFileSync(join(c.path, "installed", "tool.txt"), "utf8"), "kept");
  assert.equal(c.git("status", "--porcelain"), "");
});

test("one check that notices is enough, and a check that ran out of time says nothing", async () => {
  const c = copy({ "sum.cjs": OLD }, { "sum.cjs": NEW, "test/sum.t.cjs": GOOD });
  const q = quest(); q.criteria.push({ id: "lint", description: "lint", met: false, check: `"${process.execPath}" -e 0` });
  assert.equal(oldCodeNote(await tryOnOldCode(q, c.inst, new Set(["works", "lint"]))), "");
  assert.deepEqual(await tryOnOldCode(quest(`"${process.execPath}" -e "setTimeout(() => {}, 9000)"`), c.inst, met, 0.005), []);
  assert.equal(c.git("status", "--porcelain"), "");
});

test("nothing runs when there is nothing to learn", async () => {
  const tried = async (work: Record<string, string | null>, passing = met) => tryOnOldCode(quest(), copy({ "sum.cjs": OLD, "test/old.t.cjs": EMPTY }, work).inst, passing);
  assert.deepEqual(await tried({ "sum.cjs": NEW }), [], "no test changed");
  assert.deepEqual(await tried({ "test/sum.t.cjs": EMPTY, "README.md": "x" }), [], "only tests and words changed");
  assert.deepEqual(await tried({ "sum.cjs": NEW, "test/old.t.cjs": null }), [], "a test was only removed");
  assert.deepEqual(await tried({ "sum.cjs": NEW, "test/sum.t.cjs": EMPTY }, new Set()), [], "the check doesn't pass now");
  assert.deepEqual(await tryOnOldCode(quest(), undefined, met), [], "no private copy");
});
test("tests are known by the names projects give them", () => {
  for (const f of ["test/a.ts", "src/a.test.ts", "src/__tests__/a.js", "pkg/a_test.go", "tests/test_a.py", "app/test_a.py", "spec/a_spec.rb", "src/test/java/ATest.java", "Core/SumTests.cs", "src/日本語.test.ts"]) assert.ok(isTestFile(f), f);
  for (const f of ["src/a.ts", "src/contest.ts", "src/latest.py", "docs/testing.md", "Greatest.java"]) assert.ok(!isTestFile(f), f);
});

test("the judge and the Treasure Vault both hear it, and the verdict stays as it was", async () => {
  const c = copy({ "sum.cjs": OLD }, {});
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-old-i-"));
  const store = new Store(c.path); store.init();
  const w = store.load();
  const hero = { job: "fighter" as const, tier: 2 as const, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" };
  const work = "const fs = require('node:fs'); fs.writeFileSync('sum.cjs', process.argv[1]); fs.writeFileSync('test/sum.t.cjs', process.argv[2]);";
  const command = `"${process.execPath}" -e "${work}" "${NEW}" "${EMPTY}"`;
  w.party.push({ ...hero, id: "smith", name: "Smith", adapter: "shell", adapterConfig: { command } }, { ...hero, id: "jude", name: "Jude", adapter: "mock", job: "cleric" });
  w.enemies.push({ id: "q1", name: "x", kind: "orc", level: 2, description: "", status: "lurking", approved: true, budget: { gold: 2 }, criteria: [{ id: "works", description: "works", met: false, check: CHECK }, { id: "neat", description: "neat", met: false }] });
  store.save(w);
  const mock = ADAPTERS.mock, real = mock.run;
  let seen = "";
  mock.run = async (req) => { if (!req.prompt.includes("[JUDGE]")) return real.call(mock, req); seen = req.prompt; return { output: '{"verdicts":{"neat":true},"quality":0.9,"notes":"Fine."}', costGold: 0, costMp: 0, turns: 1 }; };
  try {
    const r = await battle({ world: w, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "character", id: "jude" }, cwd: c.path });
    assert.match(seen, /## The new tests on the old code/);
    assert.match(r.verdict.notes, /Tests confirmed: works\. The checks also pass on the old code/);
    assert.equal(r.verdict.outcome, "victory");
    assert.equal(readFileSync(join(r.instance!.path, "sum.cjs"), "utf8").trim(), NEW);
    assert.equal(readFileSync(join(r.instance!.path, "test", "sum.t.cjs"), "utf8").trim(), EMPTY);
  } finally { mock.run = real; }
});
