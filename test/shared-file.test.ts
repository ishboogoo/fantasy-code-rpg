import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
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
  const now = tryDirectoryLock(dir, LOCK, ".test-", 60_000)!;
  old.release();
  assert.equal(tryDirectoryLock(dir, LOCK, ".test-", 60_000), undefined, "the newer lock still stands");
  now.release();
  assert.deepEqual(readShared(file), [1, 2]);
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
