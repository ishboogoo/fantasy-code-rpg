import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { containsCheck, fileCheck, passCheck } from "./support/checks.ts";
import { Store } from "../src/store.ts";
import { battle, keepBattle, undoBattle } from "../src/battle.ts";
import { Council } from "../src/council.ts";
import type { Character, Enemy } from "../src/types.ts";

process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-instances-"));

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "sp-repo-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, "README.md"), "hello\n");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return dir;
}

function setup(command: string) {
  const dir = repo();
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.treasury.gold = 10;
  const smith: Character = { id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0,
    records: {}, status: [], recruitedAt: "", adapterConfig: { command } };
  world.party.push(smith);
  const quest: Enemy = { id: "q1", name: "Missing file", kind: "slime", questType: "fix", level: 1, description: "", status: "lurking",
    criteria: [{ id: "file", description: "out.txt exists", check: fileCheck("out.txt"), met: false }], budget: { gold: 1 } };
  world.enemies.push(quest);
  return { dir, store, world, council: new Council(store.chronicleDir) };
}

test("a battle works in its own copy; your folder is untouched until you keep it", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council });
  assert.equal(r.verdict.outcome, "victory");
  assert.equal(r.review, "pending");
  assert.equal(world.enemies[0].status, "review", "a victory waits at the Treasure Vault before it counts as done");
  assert.equal(r.instance?.savePoints.length, 1, "one save point after the hero's turn");
  assert.ok(!existsSync(join(dir, "out.txt")), "nothing lands in your folder before you keep it");
  await keepBattle(world, store, r.id, dir);
  assert.ok(existsSync(join(dir, "out.txt")), "keep brings the change in");
  assert.equal(r.review, "kept");
  assert.equal(world.enemies[0].status, "defeated");
});

test("undo throws the work away, reopens the quest and counts as a loss", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council });
  const smith = world.party[0];
  const before = { ...smith.records.fighter! };
  await undoBattle(world, store, r.id, dir, council);
  assert.ok(!existsSync(join(dir, "out.txt")));
  assert.equal(world.enemies[0].status, "enraged");
  assert.equal(world.enemies[0].criteria[0].met, false);
  assert.equal(smith.records.fighter!.successes, before.successes - 1);
  assert.equal(smith.records.fighter!.failures, before.failures + 1);
});

test("a battle that changes nothing leaves nothing to review", async () => {
  const { dir, store, world } = setup(passCheck);
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir });
  assert.equal(r.review, "nothing");
  assert.equal(r.verdict.outcome, "defeat");
  assert.equal(world.enemies[0].status, "enraged");
});

test("edits outside the battlefield are a critical failure and never land", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  world.enemies[0].battlefield = ["src/**"];
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council });
  assert.equal(r.verdict.outcome, "critical");
  assert.match(r.verdict.notes, /left the battlefield/);
  assert.equal(r.review, "undone");
  assert.ok(!existsSync(join(dir, "out.txt")));
});

test("edits inside the battlefield still count as a normal victory", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  world.enemies[0].battlefield = ["out.txt"];
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council });
  assert.equal(r.verdict.outcome, "victory");
  assert.equal(r.review, "pending");
});

/** Git's default quotes non-ASCII names. This environment turns that off, so the test turns it back on. */
function withQuotedPaths<T>(run: () => Promise<T>): Promise<T> {
  const prev = { count: process.env.GIT_CONFIG_COUNT, key: process.env.GIT_CONFIG_KEY_0, value: process.env.GIT_CONFIG_VALUE_0 };
  process.env.GIT_CONFIG_COUNT = "1";
  process.env.GIT_CONFIG_KEY_0 = "core.quotePath";
  process.env.GIT_CONFIG_VALUE_0 = "true";
  return run().finally(() => {
    if (prev.count === undefined) delete process.env.GIT_CONFIG_COUNT; else process.env.GIT_CONFIG_COUNT = prev.count;
    if (prev.key === undefined) delete process.env.GIT_CONFIG_KEY_0; else process.env.GIT_CONFIG_KEY_0 = prev.key;
    if (prev.value === undefined) delete process.env.GIT_CONFIG_VALUE_0; else process.env.GIT_CONFIG_VALUE_0 = prev.value;
  });
}

test("a battlefield still matches a non-ASCII path when Git quotes filenames", async () => {
  await withQuotedPaths(async () => {
    const { dir, store, world, council } = setup("echo done > src/日本語.ts");
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "日本語.ts"), "a\n");
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "add", "-A"], { cwd: dir });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "jp"], { cwd: dir });
    world.enemies[0].battlefield = ["src/**"];
    world.enemies[0].criteria = [{ id: "file", description: "updated", check: containsCheck("src/日本語.ts", "done"), met: false }];
    writeFileSync(join(dir, "src", "日本語.ts"), "b\n");
    const shown = execFileSync("git", ["diff", "--name-only", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
    assert.match(shown, /^"/, "this test only proves the fix if Git is quoting the name");
    execFileSync("git", ["checkout", "--", "src/日本語.ts"], { cwd: dir });
    const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council });
    assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
    assert.equal(r.review, "pending");
  });
});

test("an in-place battle does not treat the harness folder as leaving the battlefield", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  world.enemies[0].battlefield = ["out.txt"];
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council, isolate: false });
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.ok(existsSync(join(dir, "out.txt")));
  assert.ok(existsSync(join(dir, ".fcrpg", "world.json")));
});

test("an in-place battle ignores uncommitted work that was already in the folder", async () => {
  const { dir, store, world, council } = setup("echo done > out.txt");
  writeFileSync(join(dir, ".gitignore"), ".fcrpg/\n");
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "add", ".gitignore"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "ignore"], { cwd: dir });
  writeFileSync(join(dir, "README.md"), "dirty before the battle\n");
  world.enemies[0].battlefield = ["out.txt"];
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council, isolate: false });
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.equal(existsSync(join(dir, "out.txt")), true);
});

test("an in-place battle still fails when the hero edits a file outside the battlefield", async () => {
  const { dir, store, world, council } = setup("echo nope > README.md");
  world.enemies[0].battlefield = ["out.txt"];
  world.enemies[0].criteria = [{ id: "file", description: "readme", check: containsCheck("README.md", "nope"), met: false }];
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council, isolate: false });
  assert.equal(r.verdict.outcome, "critical");
  assert.match(r.verdict.notes, /left the battlefield: README.md/);
});
