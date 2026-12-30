import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ADAPTERS, type AdapterRequest } from "../src/adapters/index.ts";
import { battle, keepBattle } from "../src/battle.ts";
import { createInstance, instanceDir, keepVerified, savePoint } from "../src/instance.ts";
import { isMass, lossesOf } from "../src/losses.ts";
import { prerequisiteContext } from "../src/queue.ts";
import { newCharacter } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { recheckBattle, vaultView } from "../src/vault.ts";
import { testEnv } from "./support/fake-cli.ts";

function project(t: TestContext, subdir: string) {
  const box = mkdtempSync(join(tmpdir(), "fcrpg-nested-"));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(box, "copies"));
  const root = join(box, "repo");
  const cwd = join(root, subdir);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: root, windowsHide: true, encoding: "utf8" }).trim();
  for (const name of ["", "apps/shop", "apps/shop-other"]) {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "marker"), name || "root");
    writeFileSync(join(dir, "verify.cjs"), `
      const fs = require("node:fs");
      if (fs.readFileSync("marker", "utf8") !== ${JSON.stringify(subdir || "root")} ||
          fs.readFileSync("result", "utf8") !== "ok") process.exitCode = 1;
    `);
  }
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-qm", "initial");
  const store = new Store(cwd);
  store.init();
  const world = store.load();
  world.party.push(newCharacter("Maker", "mock", "fighter", { tier: 2, level: 8 }));
  world.enemies.push({ id: "shop", name: "Finish", description: "Save the result", status: "lurking", kind: "golem",
    level: 1, budget: { gold: 1 }, approved: true, battlefield: ["result"], guard: "node verify.cjs",
    criteria: [{ id: "ok", description: "Works", proof: "command", check: "node verify.cjs", met: false }] });
  store.save(world);
  const fight = () => battle({ world, store, cwd, enemyId: "shop", partyIds: ["maker"], judge: { kind: "tests" } });
  return { cwd, world, root, store, git, fight };
}

for (const projectDir of ["apps/shop", ""]) {
  test(`the hero, checks, Vault and Keep use the selected folder (${projectDir || "root"})`, async t => {
    const { cwd, world, root, store, git, fight } = project(t, projectDir);
    const seen: string[] = [];
    t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
      seen.push(readFileSync(join(req.cwd, "marker"), "utf8"));
      writeFileSync(join(req.cwd, "result"), "ok");
      return { output: "Done", turns: 1, costGold: 0, costMp: 0 };
    });
    const b = await fight();
    assert.deepEqual(seen, [projectDir || "root"]);
    assert.equal(b.verdict.outcome, "victory");
    assert.equal(b.review, "pending");
    assert.equal(existsSync(join(cwd, "result")), false);
    assert.equal(existsSync(join(b.instance!.path, ".git")), true, "Git always operates on the whole worktree");
    writeFileSync(join(root, "other"), "unrelated change");
    git("add", "other");
    git("commit", "-qm", "outside update");
    const old = await vaultView(world, b.id, cwd);
    assert.equal(old.needsCheck, true);
    const fresh = await recheckBattle(world, store, b.id, cwd, false, old.key);
    assert.equal(fresh.complete, true);
    await keepBattle(world, store, b.id, cwd, false, undefined, { key: fresh.key });
    assert.equal(readFileSync(join(cwd, "result"), "utf8"), "ok");
    assert.equal(existsSync(join(root, "apps/shop-other/result")), false);
    assert.equal(existsSync(join(root, projectDir ? "result" : "apps/shop/result")), false);
    assert.equal(git("diff", "--name-only", "HEAD^1", "HEAD"), projectDir ? "apps/shop/result" : "result");
    const input = await prerequisiteContext(world, { ...world.enemies[0], id: "follow", requires: ["shop"] }, cwd);
    assert.match(input, /"files":\["result"\]/);
    await assert.rejects(prerequisiteContext(world, { ...world.enemies[0], id: "follow", requires: ["shop"] },
      join(root, "apps/shop-other")), /unavailable or changed/);
  });
}

test("a missing subfolder never silently falls back to the repository root", async t => {
  const { cwd, git } = project(t, "apps/shop");
  const empty = join(cwd, "empty");
  mkdirSync(empty);
  await assert.rejects(createInstance(empty, "untracked"), /selected folder/);
  assert.equal(git("branch", "--list", "fcrpg/untracked"), "");
});

test("a sibling edit cannot leave a nested project, even without battlefield globs", async t => {
  const { cwd, root, world, fight } = project(t, "apps/shop");
  delete world.enemies[0].battlefield;
  t.mock.method(ADAPTERS.mock, "run", async (req: AdapterRequest) => {
    writeFileSync(join(req.cwd, "result"), "ok");
    writeFileSync(join(req.cwd, "../shop-other/marker"), "wrong app");
    return { output: "Done", turns: 1, costGold: 0, costMp: 0 };
  });
  const b = await fight();
  assert.equal(b.verdict.outcome, "critical");
  assert.equal(b.review, "undone");
  assert.equal(existsSync(join(cwd, "result")), false);
  assert.equal(readFileSync(join(root, "apps/shop-other/marker"), "utf8"), "apps/shop-other");
});

test("resuming a pinned save point reselects the project, and Keep independently checks its scope", async t => {
  const { cwd, root, git } = project(t, "apps/shop");
  const first = await createInstance(cwd, "first");
  writeFileSync(join(instanceDir(first), "result"), "ok");
  const head = await savePoint(first, "finished");
  assert.ok(head);
  const copy = await createInstance(cwd, "resume", { ...first, branch: head });
  assert.equal(readFileSync(join(instanceDir(copy), "result"), "utf8"), "ok");
  await assert.rejects(keepVerified(join(root, "apps/shop-other"), copy), /draft/);
  await assert.rejects(keepVerified(cwd, { ...copy, project: undefined }), /draft/);
  git("config", "diff.relative", "true");
  writeFileSync(join(copy.path, "apps/shop-other/result"), "changed");
  await savePoint(copy, "sibling");
  await assert.rejects(keepVerified(cwd, copy), /draft/);
  assert.equal(git("rev-parse", "HEAD"), first.base);
});

test("the mass-loss gate counts the selected project's files, not unrelated sibling files", async t => {
  const { cwd } = project(t, "apps/shop");
  const copy = await createInstance(cwd, "empty");
  for (const name of ["marker", "verify.cjs"]) writeFileSync(join(instanceDir(copy), name), "");
  await savePoint(copy, "empty both files");
  const losses = await lossesOf(cwd, copy);
  assert.equal(losses.of, 2);
  assert.ok(isMass(losses));
});
