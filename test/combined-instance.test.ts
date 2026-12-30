import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changes, combineInstance, createInstance, discard, integrationState, keepVerified, savePoint } from "../src/instance.ts";
import { testEnv } from "./support/fake-cli.ts";

function repo(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "combined-"));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_INSTANCES", join(home, "copies"));
  const dir = join(home, "project");
  mkdirSync(dir);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test",
    "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args],
    { cwd, windowsHide: true, encoding: "utf8" }).trim();
  const commit = (file: string, text: string) => {
    writeFileSync(join(dir, file), text);
    git(dir, "add", "--", file);
    git(dir, "commit", "-qm", file);
    return git(dir, "rev-parse", "HEAD");
  };
  git(dir, "init", "-q", "-b", "main");
  const base = commit("start.txt", "start");
  return { dir, git, commit, base };
}

test("combine keeps both histories in a new copy and fast-forwards only that reviewed revision", async (t) => {
  const { dir, git, commit, base } = repo(t);
  const original = await createInstance(dir, "first-b");
  writeFileSync(join(original.path, "one.txt"), "one");
  await savePoint(original, "one");
  const draft = await createInstance(dir, "second", original);
  writeFileSync(join(draft.path, "two.txt"), "two");
  const tip = await savePoint(draft, "two");
  assert.equal(await integrationState(dir, draft), "current");
  const head = commit("other.txt", "other");
  assert.equal(await integrationState(dir, draft), "moved");
  await assert.rejects(keepVerified(dir, draft), /project changed/);
  const combined = await combineInstance(dir, draft);
  const merged = combined.savePoints.at(-1);
  assert.equal(combined.base, head);
  assert.equal(git(combined.path, "show", "-s", "--format=%P"), head + " " + tip);
  assert.deepEqual((await changes(combined)).files, ["one.txt", "two.txt"]);
  assert.equal(git(dir, "rev-parse", "HEAD"), head);
  assert.equal(git(draft.path, "rev-parse", "HEAD"), tip);
  assert.equal(draft.base, base);
  assert.equal(existsSync(join(dir, "one.txt")), false);
  mkdirSync(join(dir, ".fcrpg"));
  writeFileSync(join(dir, ".fcrpg", "world.json"), "{}");
  writeFileSync(join(dir, "notes.txt"), "mine");
  await keepVerified(dir, combined);
  assert.equal(git(dir, "rev-parse", "HEAD"), merged);
  assert.equal(readFileSync(join(dir, "notes.txt"), "utf8"), "mine");
  assert.equal(existsSync(combined.path), false);
  assert.ok(existsSync(original.path) && existsSync(draft.path));
});

test("a conflict removes only the new copy and preserves the original draft", async (t) => {
  const { dir, git, commit } = repo(t);
  const draft = await createInstance(dir, "conflict");
  writeFileSync(join(draft.path, "start.txt"), "draft");
  const tip = await savePoint(draft, "draft");
  const head = commit("start.txt", "mine");
  const before = git(dir, "worktree", "list", "--porcelain");
  const branches = git(dir, "branch", "--list");
  await assert.rejects(combineInstance(dir, draft), /conflict/);
  assert.equal(git(dir, "worktree", "list", "--porcelain"), before);
  assert.equal(git(dir, "branch", "--list"), branches);
  assert.equal(git(dir, "rev-parse", "HEAD"), head);
  assert.equal(git(draft.path, "rev-parse", "HEAD"), tip);
  assert.equal(readFileSync(join(dir, "start.txt"), "utf8"), "mine");
});

test("a second project change invalidates the combined draft and leaves both copies intact", async (t) => {
  const { dir, git, commit } = repo(t);
  const original = await createInstance(dir, "original");
  writeFileSync(join(original.path, "work.txt"), "draft");
  const tip = await savePoint(original, "draft");
  commit("one.txt", "first");
  const copy = await combineInstance(dir, original);
  const latest = commit("two.txt", "second");
  await assert.rejects(keepVerified(dir, copy), /project changed/);
  assert.equal(git(dir, "rev-parse", "HEAD"), latest);
  assert.equal(git(copy.path, "rev-parse", "HEAD"), copy.savePoints.at(-1));
  assert.equal(git(original.path, "rev-parse", "HEAD"), tip);
  assert.equal(existsSync(join(dir, "work.txt")), false);
});

test("staged and unstaged edits, changed draft refs and unrecorded commits block Keep", async (t) => {
  const { dir, git, base } = repo(t);
  const draft = await createInstance(dir, "dirty");
  writeFileSync(join(draft.path, "new.txt"), "new");
  await savePoint(draft, "new");
  writeFileSync(join(dir, "start.txt"), "mine");
  await assert.rejects(integrationState(dir, draft), /your edits/);
  git(dir, "add", "start.txt");
  await assert.rejects(keepVerified(dir, draft), /your edits/);
  await assert.rejects(combineInstance(dir, draft), /your edits/);
  assert.equal(git(dir, "show", ":start.txt"), "mine");
  git(dir, "restore", "--staged", "--worktree", "start.txt");
  writeFileSync(join(draft.path, "new.txt"), "edited");
  await assert.rejects(keepVerified(dir, draft), /original draft/);
  git(draft.path, "restore", "new.txt");
  await assert.rejects(integrationState(dir, { ...draft, branch: "fcrpg/other" }), /original draft/);
  await assert.rejects(integrationState(dir, { ...draft, base: "0".repeat(40) }), /original draft/);
  git(draft.path, "commit", "-qm", "unreviewed", "--allow-empty");
  await assert.rejects(keepVerified(dir, draft), /original draft/);
  assert.equal(git(dir, "rev-parse", "HEAD"), base);
  assert.ok(existsSync(draft.path));
});

test("Keep refuses both untracked and ignored files in the way without losing edits", async (t) => {
  const { dir, git, base } = repo(t);
  const draft = await createInstance(dir, "collision");
  writeFileSync(join(draft.path, "new.txt"), "draft");
  const tip = await savePoint(draft, "new");
  const file = join(dir, "new.txt");
  writeFileSync(file, "local");
  await assert.rejects(keepVerified(dir, draft), /files in the way/);
  writeFileSync(join(dir, ".gitignore"), "new.txt\n");
  await assert.rejects(keepVerified(dir, draft), /files in the way/);
  assert.equal(readFileSync(file, "utf8"), "local");
  assert.equal(git(dir, "rev-parse", "HEAD"), base);
  assert.equal(git(draft.path, "rev-parse", "HEAD"), tip);
  unlinkSync(file);
  await keepVerified(dir, draft);
  assert.equal(readFileSync(file, "utf8"), "draft");
});

test("no-file review survives a discarded worktree and never moves the project on Keep", async (t) => {
  const { dir, git, commit } = repo(t);
  const empty = await createInstance(dir, "empty");
  await discard(dir, empty);
  assert.equal(await integrationState(dir, empty), "current");
  const head = commit("new.txt", "mine");
  const copy = await combineInstance(dir, empty);
  assert.deepEqual(copy.savePoints, []);
  assert.equal(copy.base, head);
  assert.equal(readFileSync(join(copy.path, "new.txt"), "utf8"), "mine");
  const later = commit("later.txt", "later");
  await assert.rejects(keepVerified(dir, copy), /project changed/);
  assert.ok(existsSync(copy.path));
  const latest = await combineInstance(dir, empty);
  assert.equal(await keepVerified(dir, latest), "Confirmed.");
  assert.equal(git(dir, "rev-parse", "HEAD"), later);
  assert.equal(existsSync(latest.path), false);
});
