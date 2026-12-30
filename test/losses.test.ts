import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { keepBattle } from "../src/battle.ts";
import { createInstance, savePoint } from "../src/instance.ts";
import { MassLoss, emptied, groupLosses, isMass, lossesOf } from "../src/losses.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import type { World } from "../src/types.ts";

const at = (total: number, of: number, moved = 0) => ({ total, of, deleted: total - moved, emptied: 0 });

test("the alarm asks from 20 files, or from a quarter of a small project", () => {
  assert.equal(isMass(at(19, 500)), false);
  assert.equal(isMass(at(20, 500)), true);
  assert.equal(isMass(at(20, 500, 20)), true, "moving counts, too");
  assert.equal(isMass(at(2, 6)), false, "tidying up two files is ordinary work");
  assert.equal(isMass(at(3, 12)), true);
  assert.equal(isMass(at(3, 13)), false);
  assert.equal(isMass(at(1, 1)), true, "the only file there is");
  assert.equal(isMass(at(1, 1, 1)), false, "moving the only file loses nothing");
  assert.equal(isMass(at(0, 0)), false);
});

test("a file cut to almost nothing counts as emptied", () => {
  assert.equal(emptied(4000, 0), true);
  assert.equal(emptied(4000, 30), true);
  assert.equal(emptied(4000, 1500), false);
  assert.equal(emptied(20, 1), false, "a tiny file that got tinier isn't news");
  assert.equal(emptied(0, 0), false);
});

test("losses are grouped by folder, the worst first, and a long list is shortened out loud", () => {
  const l = groupLosses([
    ...Array.from({ length: 6 }, (_, i) => ({ kind: "deleted" as const, path: `src/web/deep/${i}.ts` })),
    { kind: "moved", path: "a.ts", to: "b/a.ts" }], 10);
  assert.deepEqual(l.groups.map((g) => [g.kind, g.folder, g.count]), [["deleted", "src/web/", 6], ["moved", "./", 1]]);
  assert.equal(l.groups[0].examples.length, 4);
  const many = groupLosses(Array.from({ length: 11 }, (_, i) => ({ kind: "deleted" as const, path: `d${i}/x` })), 11);
  assert.deepEqual([many.groups.length, many.moreGroups], [8, 3]);
});

/** A project of `n` files with a finished battle waiting at the Vault, whose hero did `work` in its own copy. */
async function waiting(n: number, work: (dir: string) => void): Promise<{ dir: string; store: Store; world: World }> {
  const dir = mkdtempSync(join(tmpdir(), "sp-loss-"));
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, stdio: "ignore" });
  g("init", "-q");
  for (let i = 0; i < n; i++) {
    const f = join(dir, i % 2 ? "src" : "docs", `ファイル ${i}.txt`);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, `file ${i}\n`.repeat(40));
  }
  g("add", "-A"); g("commit", "-q", "-m", "start");
  const store = new Store(dir);
  store.init();
  const inst = await createInstance(dir, "b1");
  work(inst.path);
  await savePoint(inst, "work");
  const world = store.load();
  world.enemies.push({ id: "q1", name: "Tidy up", kind: "slime", level: 1, description: "x", status: "review", budget: {}, criteria: [{ id: "c1", description: "done", met: true }] });
  world.battles.push({ id: "b1", enemyId: "q1", party: [], costGold: 0, costMp: 0, turns: 1, verdict: { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: "", review: "pending", instance: inst });
  store.save(world);
  return { dir, store, world };
}
const wreck = (d: string): void => {
  // On Windows, Node 24.12 can leave these names in place after rmSync.
  for (const i of [0, 2]) {
    const file = join(d, "docs", `ファイル ${i}.txt`);
    unlinkSync(file);
    assert.equal(existsSync(file), false, `fixture should remove ${file}`);
  }
  writeFileSync(join(d, "src", "ファイル 1.txt"), "");
  mkdirSync(join(d, "attic")); renameSync(join(d, "src", "ファイル 3.txt"), join(d, "attic", "three.txt"));
};

test("deleted, emptied and moved files are all found, whatever they are called", async () => {
  const { dir, world } = await waiting(12, wreck);
  const l = await lossesOf(dir, world.battles[0].instance!);
  assert.deepEqual([l.total, l.deleted, l.emptied, l.moved, l.of], [4, 2, 1, 1, 12]);
  assert.ok(l.groups.some((g) => g.kind === "moved" && g.examples[0] === "src/ファイル 3.txt → attic/three.txt"));
});

test("keeping such work waits for a yes to that very number, and changes nothing until then", async () => {
  const { dir, store, world } = await waiting(12, wreck);
  for (const agreed of [undefined, 3, 5]) {
    await assert.rejects(keepBattle(world, store, "b1", dir, false, agreed), (e: unknown) => e instanceof MassLoss && e.losses.total === 4);
    assert.equal(world.battles[0].review, "pending");
    assert.ok(existsSync(join(dir, "docs", "ファイル 0.txt")));
  }
  await keepBattle(world, store, "b1", dir, false, 4);
  assert.equal(world.battles[0].review, "kept");
  assert.equal(existsSync(join(dir, "docs", "ファイル 0.txt")), false);
});

test("ordinary work is kept without another question", async () => {
  const { dir, store, world } = await waiting(12, (d) => { unlinkSync(join(d, "docs", "ファイル 0.txt")); writeFileSync(join(d, "new.txt"), "new"); });
  await keepBattle(world, store, "b1", dir);
  assert.equal(existsSync(join(dir, "docs", "ファイル 0.txt")), false);
  assert.ok(existsSync(join(dir, "new.txt")));
});

test("when the game can't tell what would go, nothing is kept", async () => {
  const { dir, store, world } = await waiting(3, (d) => writeFileSync(join(d, "new.txt"), "new"));
  world.battles[0].instance!.base = "0".repeat(40);
  await assert.rejects(keepBattle(world, store, "b1", dir), /Couldn't check/);
  assert.equal(world.battles[0].review, "pending");
});

test("the browser gets the list instead of a merge, and a hero can't say yes", async () => {
  const { dir, store } = await waiting(12, wreck);
  const server = await startPlay(dir, 0);
  try {
    const token = new URL(server.url).searchParams.get("t")!, base = server.url.split("?")[0];
    const cmd = async (b: Record<string, unknown>) => await (await fetch(`${base}api/cmd`, { method: "POST", headers: { "x-fcrpg-token": token }, body: JSON.stringify(b) })).json() as { ok: boolean; losses?: { total: number } };
    assert.equal((await cmd({ cmd: "keep", id: "b1" })).losses?.total, 4);
    assert.equal(store.load().battles[0].review, "pending");

    const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
    const run = (env: Record<string, string>, ...a: string[]) => { const r = spawnSync(process.execPath, [cli, "keep", "b1", ...a], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env } }); return r.stdout + r.stderr; };
    assert.match(run({}), /--loses 4/);
    assert.match(run({ FCRPG_CHARACTER: "aria" }, "--loses", "4"), /Only the player/);
    assert.equal(store.load().battles[0].review, "pending");

    assert.equal((await cmd({ cmd: "keep", id: "b1", agreed: 4 })).losses, undefined);
    assert.equal(store.load().battles[0].review, "kept");
  } finally { server.close(); }
});
