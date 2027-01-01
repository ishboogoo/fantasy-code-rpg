import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { passCheck } from "./support/checks.ts";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import { CheckpointBook } from "../src/commands.ts";
import { libraScout } from "../src/tactics.ts";
import { setTrust } from "../src/trust.ts";
import type { Character, Enemy } from "../src/types.ts";

process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-tac-inst-"));

function repo(): string {
  const dir = mkdtempSync(join(tmpdir(), "sp-tac-repo-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, "README.md"), "hello\n");
  git("add", "-A"); git("commit", "-q", "-m", "init");
  return dir;
}

function mock(id: string, job: Character["job"], adapter: Character["adapter"] = "mock"): Character {
  return { id, name: id, adapter, job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { skill: "1", seed: id } };
}

test("a relay records combo eligibility, overdrive and save points", async () => {
  const dir = repo();
  const store = new Store(dir); store.init();
  const world = store.load();
  world.treasury.gold = 10;
  world.party.push(mock("mira", "mage"), mock("aria", "fighter"), mock("cass", "cleric"));
  world.enemies.push({ id: "q1", name: "Login", kind: "goblin", level: 2, description: "fix login", status: "lurking",
    criteria: [{ id: "ok", description: "works", check: passCheck, met: false }], budget: { gold: 2, maxTurns: 4 } });
  const r = await battle({ world, store, enemyId: "q1", partyIds: ["mira", "aria", "cass"], judge: { kind: "tests" }, cwd: dir });
  assert.ok(r.instance?.savePoints.length);
  assert.ok((world.overdrive ?? 0) > 0, "clean checks charge overdrive");
  const events = readFileSync(store.eventsFile, "utf8");
  assert.match(events, /combo_ready/);
  assert.match(events, /telegraph/);
  assert.match(events, /affinities/);
});

test("interactive checkpoints accept Libra and Continue without aborting the battle", async () => {
  const dir = repo();
  const store = new Store(dir); store.init();
  const world = store.load();
  world.treasury.gold = 10;
  world.settings = { playStyle: "tactician", checkpoints: true, knowledge: "hardcore" };
  world.party.push(mock("aria", "fighter"));
  world.enemies.push({ id: "q2", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "works", check: passCheck, met: false }], budget: { gold: 1 } });
  const fight = battle({ world, store, enemyId: "q2", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, interactive: true, checkpointTimeoutMs: 8000 });
  const book = new CheckpointBook(store.chronicleDir);
  const end = Date.now() + 7000;
  let seen = false;
  while (Date.now() < end) {
    const waiting = book.waiting();
    if (waiting[0]) {
      seen = true;
      book.decide(waiting[0].id, "libra");
      await new Promise((r) => setTimeout(r, 50));
      const again = book.waiting()[0];
      if (again) book.decide(again.id, "continue");
    }
    if (world.battles.length) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  const r = await fight;
  assert.equal(seen, true, "the battle paused at a save point");
  assert.ok(["victory", "retreat", "defeat", "critical"].includes(r.verdict.outcome));
  assert.match(readFileSync(store.eventsFile, "utf8"), /libra/);
});

test("phoenix rollback helper rewinds a worktree save point", async () => {
  const { createInstance, savePoint, rollback } = await import("../src/instance.ts");
  const dir = repo();
  const inst = await createInstance(dir, "rb1");
  // Keep the byte-for-byte rollback check independent of the user's core.autocrlf.
  writeFileSync(join(inst.path, ".gitattributes"), "a.txt text eol=lf\n");
  writeFileSync(join(inst.path, "a.txt"), "one\n");
  const first = await savePoint(inst, "one");
  assert.ok(first);
  writeFileSync(join(inst.path, "a.txt"), "two\n");
  await savePoint(inst, "two");
  assert.equal(inst.savePoints.length, 2);
  await rollback(inst, first);
  assert.equal(readFileSync(join(inst.path, "a.txt"), "utf8"), "one\n");
  assert.deepEqual(inst.savePoints, [first]);
});

test("Foresight's type check waits until the player trusts the project", async () => {
  const dir = repo(), mark = join(mkdtempSync(join(tmpdir(), "sp-tac-mark-")), "ran"), bin = join(dir, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(dir, "package.json"), "{}"); writeFileSync(join(dir, "tsconfig.json"), "{}");
  // A stand-in type checker, found the way npx finds the real one on each system.
  writeFileSync(join(bin, "tsc.cjs"), `require("node:fs").writeFileSync(${JSON.stringify(mark)}, "ran")`);
  writeFileSync(join(bin, "tsc"), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/tsc.cjs"\n`, { mode: 0o755 });
  if (process.platform === "win32") writeFileSync(join(bin, "tsc.cmd"), `@"${process.execPath}" "%~dp0tsc.cjs" %*\r\n`);
  const quest = { criteria: [{ id: "ok", description: "works", check: passCheck, met: false }] } as unknown as Enemy;
  const first = await libraScout(quest, dir);
  assert.equal(existsSync(mark), false);
  assert.deepEqual([first.typecheck, first.predict], ["skip", "pass"], "the quest's own checks still count");
  assert.match(first.detail, /until you trust this project/);
  setTrust(dir, true);
  assert.equal((await libraScout(quest, dir)).typecheck, "ok");
  assert.equal(existsSync(mark), true);
});
