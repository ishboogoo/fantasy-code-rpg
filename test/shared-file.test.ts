import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tryDirectoryLock } from "../src/directory-lock.ts";
import { changeShared, readShared } from "../src/shared-file.ts";
import { spellShelf } from "../src/spells.ts";
import { isTrusted, setTrust } from "../src/trust.ts";
import { windows } from "./support/settings-window.ts";

let dir = "", file = "";
beforeEach(() => { dir = process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-shared-")); file = join(dir, "some.json"); });
const add = (n: number) => changeShared(file, [], (saved) => [...(saved as number[] | undefined ?? []), n]);
const LOCK = ".some.json.lock";

test("a change is saved whole and leaves nothing else behind", () => {
  assert.equal(readShared(file), undefined);
  add(1); add(2);
  assert.deepEqual(readShared(file), [1, 2]);
  changeShared(file, [], () => undefined);
  assert.throws(() => changeShared(file, [], () => { throw new Error("changed my mind"); }), /changed my mind/);
  assert.deepEqual([readShared(file), readdirSync(dir)], [[1, 2], ["some.json"]]);
  if (process.platform !== "win32") assert.equal(lstatSync(file).mode & 0o777, 0o600, "only the player can read it");
  writeFileSync(file, "[1, 2");
  assert.throws(() => readShared(file), SyntaxError);
  add(3);
  assert.deepEqual(readShared(file), [3]);
});

test("a window that closed in the middle of a change doesn't hold up the others", async () => {
  add(1);
  await windows([{ do: "crash", file }]);
  assert.ok(existsSync(join(dir, LOCK)), "it left its lock");
  add(2);
  assert.deepEqual(readShared(file), [1, 2]);
});

test("a busy file is left alone after a short wait", () => {
  add(1);
  const busy = tryDirectoryLock(dir, LOCK, ".test-")!, start = Date.now();
  assert.throws(() => add(2), /Nothing was changed/);
  assert.ok(Date.now() - start < 10_000, "the game goes on");
  busy.release();
  assert.deepEqual(readShared(file), [1]);
});

test("a very old lock is cleared even if its process number is in use, and its owner can't write or unlock later", () => {
  add(1);
  const old = tryDirectoryLock(dir, LOCK, ".test-", 60_000)!;
  mkdirSync(old.stage); writeFileSync(join(old.stage, "next"), "[9]");
  const long = new Date(Date.now() - 120_000);
  utimesSync(join(dir, LOCK), long, long);
  add(2);
  assert.ok(!existsSync(old.stage), "what the first one wanted to write is gone");
  // The same for one that a wrong clock dated far ahead.
  const odd = tryDirectoryLock(dir, LOCK, ".test-", 60_000)!, ahead = new Date(Date.now() + 900 * 86_400_000);
  utimesSync(join(dir, LOCK), ahead, ahead);
  tryDirectoryLock(dir, LOCK, ".test-", 60_000)!.release();
  odd.release();
  const now = tryDirectoryLock(dir, LOCK, ".test-", 60_000)!;
  old.release();
  assert.equal(tryDirectoryLock(dir, LOCK, ".test-", 60_000), undefined, "the newer lock still stands");
  now.release();
  assert.deepEqual(readShared(file), [1, 2]);
});

/** Run `work`, and `between` just before its file operation number `step`. Returns false when it has fewer than that. */
function interrupt(step: number, work: () => void, between: () => void): boolean {
  const names = ["existsSync", "lstatSync", "mkdirSync", "readFileSync", "readdirSync", "renameSync", "rmSync", "rmdirSync", "unlinkSync", "writeFileSync"] as const;
  const calls = fs as unknown as Record<string, (...args: unknown[]) => unknown>, real = Object.fromEntries(names.map((n) => [n, calls[n]!]));
  const restore = (): void => { for (const n of names) calls[n] = real[n]!; syncBuiltinESMExports(); };
  let left = step, done = false;
  for (const n of names) calls[n] = (...args) => { if (!done && left-- === 0) { done = true; restore(); between(); } return real[n]!.apply(fs, args); };
  syncBuiltinESMExports();
  try { work(); } finally { restore(); }
  return done;
}

test("an owner that was paused anywhere while letting go never takes the lock of the one who came after", () => {
  const take = () => tryDirectoryLock(dir, LOCK, ".test-", 60_000);
  let steps = 0;
  for (;; steps++) {
    const old = take()!, long = new Date(Date.now() - 120_000);
    mkdirSync(old.stage);
    utimesSync(join(dir, LOCK), long, long);
    let now: ReturnType<typeof take>;
    const paused = interrupt(steps, () => old.release(), () => { now = take(); });
    if (!paused) break;
    // Someone may have been sent away at a bad moment, but is let in the next time.
    now ??= take();
    assert.ok(now, `step ${steps}: the next one gets in`);
    assert.equal(take(), undefined, `step ${steps}: and stands alone`);
    mkdirSync(now.stage); writeFileSync(join(now.stage, "next"), "[7]");
    fs.renameSync(join(now.stage, "next"), file);
    now.release();
    assert.deepEqual([readShared(file), existsSync(join(dir, LOCK))], [[7], false], `step ${steps}`);
  }
  assert.ok(steps >= 2, "it was paused at every step");
});

test("a change that lost its turn on the way saves nothing and says so", () => {
  add(1);
  let lost = 0;
  for (let step = 0; ; step++) {
    const before = readShared(file) as number[], n = 100 + step;
    let mine: unknown, other = false;
    const paused = interrupt(step, () => { try { add(n); } catch (e) { mine = e; } }, () => {
      const long = new Date(Date.now() - 120_000);
      if (existsSync(join(dir, LOCK))) utimesSync(join(dir, LOCK), long, long);
      try { add(-n); other = true; } catch { /* the two met: one of them waits */ }
    });
    if (!paused) break;
    if (mine) { lost++; assert.match((mine as Error).message, /Nothing was changed/, `step ${step}`); }
    const saved = readShared(file) as number[];
    assert.deepEqual([saved.includes(n), saved.includes(-n), before.every((x) => saved.includes(x))], [!mine, other, true], `step ${step}`);
    add(0);
  }
  assert.ok(lost > 0);
});

test("the helper that opens several windows reports a failure and doesn't wait for ever", async () => {
  const home = join(mkdtempSync(join(tmpdir(), "sp-shared-")), ".fcrpg");
  mkdirSync(home);
  const fine = { do: "opened", home, title: "A habit" } as const;
  await assert.rejects(windows([fine, { do: "opened", home, title: " " }]), /Window 1 \(opened\) ended with 1 during its job\.[^]*Give the spell a name/);
  await assert.rejects(windows([fine, { do: "stop" }]), /Window 1 \(stop\) ended with 3 before it was ready\. nothing to do/);
  await assert.rejects(windows([{ do: "hang" }], 3000), /took longer than 3000 ms\. Not ready: 0 \(hang\)/);
});

test("trusting and no longer trusting projects in several windows keeps every answer", async () => {
  for (let round = 0; round < 6; round++) {
    const dirs = [1, 2, 3, 4].map((n) => mkdtempSync(join(tmpdir(), `sp-shared-${n}-`)));
    setTrust(dirs[0]!, true); setTrust(dirs[1]!, true);
    await windows(dirs.map((d, i) => ({ do: "trust", dir: d, on: i > 1 })));
    assert.deepEqual(dirs.map((d) => isTrusted(d)), [false, false, true, true], `round ${round}`);
  }
  const saved = JSON.parse(readFileSync(join(dir, "trust.json"), "utf8")) as { trusted: string[] };
  assert.equal(saved.trusted.length, 12);
});

test("spells made in several windows are all remembered as the player's own", async () => {
  const homes = ["a", "b", "c"].map((n) => join(mkdtempSync(join(tmpdir(), "sp-shared-")), n, ".fcrpg"));
  for (const h of homes) mkdirSync(h, { recursive: true });
  for (let round = 0; round < 4; round++) await windows(homes.map((home, i) => ({ do: "opened", home, title: `Habit ${round} ${i}` })));
  for (const h of homes) assert.deepEqual(spellShelf(h).filter((s) => !s.builtIn).map((s) => [s.open, s.yours]), Array(4).fill([true, true]));
});
