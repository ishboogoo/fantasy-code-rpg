import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileCheck, passCheck } from "./support/checks.ts";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { battle, keepBattle, undoBattle } from "../src/battle.ts";
import {
  MAX_FAILED_ATTEMPTS, battleBlocked, canTransition, enemyStage, enemyState, failedAttempts, syncEnemyStates,
} from "../src/enemies.ts";
import type { BattleReport, Character, Enemy, World } from "../src/types.ts";

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "sp-enemy-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, "README.md"), "hello\n");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return dir;
}

function smith(command: string): Character {
  return { id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0,
    records: {}, status: [], recruitedAt: "", adapterConfig: { command } };
}

function quest(id = "q1"): Enemy {
  return { id, name: "Missing file", kind: "slime", questType: "fix", level: 1, description: "", status: "lurking",
    criteria: [{ id: "file", description: "out.txt exists", check: fileCheck("out.txt"), met: false }], budget: { gold: 1 } };
}

function report(partial: Partial<BattleReport> & Pick<BattleReport, "id" | "enemyId">): BattleReport {
  return {
    party: [{ characterId: "smith", share: 1 }], costGold: 0, costMp: 0, turns: 1,
    verdict: { outcome: "defeat", correctness: 0, quality: 0.5, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: "", ...partial,
  };
}

test("a new quest is lurking, and a fight moves it to engaged then to the ledger's outcome", () => {
  const enemy = quest();
  const world: World = { version: 1, party: [], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [] };
  assert.equal(enemyState(world, enemy), "lurking");
  enemy.status = "engaged";
  assert.equal(enemyState(world, enemy, true), "engaged");
  assert.equal(canTransition("lurking", "engaged"), true);
  assert.equal(canTransition("lurking", "defeated"), true);
  assert.equal(canTransition("review", "engaged"), false);
  assert.equal(canTransition("defeated", "enraged"), false);
  assert.equal(canTransition("escaped", "defeated"), true, "a later close-as-done can finish a dropped quest");
});

test("a stored status that disagrees with the ledger is rewritten from the battles", () => {
  const enemy = quest();
  enemy.status = "defeated";
  const world: World = { version: 1, party: [], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [
    report({ id: "b1", enemyId: "q1", review: "pending", verdict: { outcome: "victory", correctness: 1, quality: 0.5, notes: "", judgedBy: "tests" } }),
  ] };
  syncEnemyStates(world);
  assert.equal(enemy.status, "review", "pending review outranks a stale defeated flag");
});

test("victory waits at the Treasure Vault, Keep defeats it, Undo enrages it for a retry", async () => {
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-enemy-inst-"));
  const dir = repo();
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.treasury.gold = 10;
  world.party.push(smith("echo done > out.txt"));
  world.enemies.push(quest());
  const first = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir });
  assert.equal(first.verdict.outcome, "victory");
  assert.equal(world.enemies[0].status, "review");
  assert.match(battleBlocked(world, world.enemies[0]) ?? "", /Treasure Vault/);
  await assert.rejects(battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir }), /Treasure Vault/);
  await keepBattle(world, store, first.id, dir);
  assert.equal(world.enemies[0].status, "defeated");

  const dir2 = repo();
  const store2 = new Store(dir2);
  store2.init();
  const world2 = store2.load();
  world2.treasury.gold = 10;
  world2.party.push(smith("echo done > out.txt"));
  world2.enemies.push(quest());
  const won = await battle({ world: world2, store: store2, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir2 });
  await undoBattle(world2, store2, won.id, dir2);
  assert.equal(world2.enemies[0].status, "enraged");
  assert.equal(failedAttempts(world2, "q1"), 1);
  const retry = await battle({ world: world2, store: store2, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir2 });
  assert.equal(retry.verdict.outcome, "victory");
  assert.equal(world2.enemies[0].status, "review");
});

test("a failed fight with nothing to review leaves the enemy enraged, and three failures make it escape", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-enemy-fail-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.treasury.gold = 10;
  world.party.push(smith(passCheck));
  world.enemies.push(quest());
  for (let i = 1; i <= MAX_FAILED_ATTEMPTS; i++) {
    const r = await battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, isolate: false });
    assert.equal(r.verdict.outcome, "defeat");
    assert.equal(failedAttempts(world, "q1"), i);
    assert.equal(world.enemies[0].status, i < MAX_FAILED_ATTEMPTS ? "enraged" : "escaped");
  }
  await assert.rejects(
    battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, isolate: false }),
    /escaped after 3 failed attempts/,
  );
});

test("dropping a quest marks it escaped; closing it as done marks it defeated", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-enemy-close-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.enemies.push(quest("q1"), quest("q2"));
  store.save(world);
  const cli = join(import.meta.dirname, "..", "src", "cli.ts");
  execFileSync(process.execPath, [cli, "close", "q1", "--drop"], { cwd: dir, encoding: "utf8" });
  execFileSync(process.execPath, [cli, "close", "q2"], { cwd: dir, encoding: "utf8" });
  const after = new Store(dir).load();
  assert.equal(after.enemies[0].status, "escaped");
  assert.equal(after.enemies[0].closed, "dropped");
  assert.equal(after.enemies[1].status, "defeated");
  assert.equal(after.enemies[1].closed, "done");
});

test("a later close-as-done wins over a drop, including after reload", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-enemy-reclose-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.enemies.push(quest("q1"));
  store.save(world);
  const cli = join(import.meta.dirname, "..", "src", "cli.ts");
  execFileSync(process.execPath, [cli, "close", "q1", "--drop"], { cwd: dir, encoding: "utf8" });
  const dropped = new Store(dir).load();
  assert.equal(dropped.enemies[0].status, "escaped");
  assert.equal(dropped.enemies[0].closed, "dropped");
  execFileSync(process.execPath, [cli, "close", "q1"], { cwd: dir, encoding: "utf8" });
  const after = new Store(dir).load();
  assert.equal(after.enemies[0].closed, "done");
  assert.equal(after.enemies[0].status, "defeated", "the later close-as-done must survive reload");
});

test("play closeQuest can mark a dropped quest done", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-enemy-play-close-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  world.enemies.push(quest("q1"));
  store.save(world);
  const server = await startPlay(dir, 0);
  const token = new URL(server.url).searchParams.get("t")!;
  const base = server.url.split("?")[0];
  const cmd = async (b: Record<string, unknown>) => (await fetch(`${base}api/cmd`, {
    method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify(b),
  })).json() as Promise<{ ok: boolean; message?: string }>;
  try {
    assert.equal((await cmd({ cmd: "closeQuest", id: "q1", how: "drop" })).ok, true);
    assert.equal(new Store(dir).load().enemies[0].status, "escaped");
    assert.equal((await cmd({ cmd: "closeQuest", id: "q1", how: "done" })).ok, true);
    const after = new Store(dir).load();
    assert.equal(after.enemies[0].closed, "done");
    assert.equal(after.enemies[0].status, "defeated");
  } finally {
    server.close();
  }
});

test("an explicit close-as-done beats a cached escaped status with no battles", () => {
  const enemy = quest();
  enemy.status = "escaped";
  enemy.closed = "done";
  const world: World = { version: 1, party: [], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [] };
  assert.equal(enemyState(world, enemy), "defeated");
});

test("evolution stage follows settled failures, and a result at the Vault does not advance it", () => {
  const enemy = quest();
  const world: World = { version: 1, party: [], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [] };
  assert.equal(enemyStage(world, "q1"), 0);
  world.battles.push(report({ id: "b1", enemyId: "q1", review: "nothing" }));
  assert.equal(enemyStage(world, "q1"), 1);
  world.battles.push(report({ id: "b2", enemyId: "q1", review: "pending", verdict: { outcome: "defeat", correctness: 0, quality: 0.5, notes: "", judgedBy: "tests" } }));
  assert.equal(enemyStage(world, "q1"), 1, "a fight still at the Vault is not a settled loss");
  world.battles[1].review = "undone";
  assert.equal(enemyStage(world, "q1"), 2);
});

test("an old guild that stored fled or a hand-closed defeat still reads correctly", () => {
  const dropped = quest("old1");
  dropped.status = "fled";
  const closed = quest("old2");
  closed.status = "defeated";
  const world: World = { version: 1, party: [], enemies: [dropped, closed], treasury: { gold: 1, spent: 0 }, battles: [] };
  syncEnemyStates(world);
  assert.equal(dropped.closed, "dropped");
  assert.equal(dropped.status, "escaped");
  assert.equal(closed.closed, "done");
  assert.equal(closed.status, "defeated");
});
