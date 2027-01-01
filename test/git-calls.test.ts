import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { movedGround } from "../src/check-ground.ts";
import { runInProject } from "../src/git.ts";
import { sendHome } from "../src/github.ts";
import { lossesOf } from "../src/losses.ts";
import { setTrust } from "../src/trust.ts";

const SRC = join(import.meta.dirname, "..", "src");

/** Files that may start git themselves, and how often. Everything else goes through src/git.ts, which knows whether you trust the project. */
const OWN: Record<string, number> = {
  "git.ts": 4, // the helper itself
  "cli.ts": 1, // makes the practice guild's own small project
  "spar.ts": 1, // makes a match's own throwaway project
};

test("git in a player's project is started in one place", () => {
  const starts: Record<string, number> = {}, loose: string[] = [];
  for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
    if (!f.endsWith(".ts")) continue;
    const name = f.replaceAll("\\", "/"), text = readFileSync(join(SRC, f), "utf8");
    const n = text.match(/\b(runProcess|spawnAndCollect|spawn(Sync)?|execFile(Sync)?)\(\s*["'`]git(\.exe)?["'`]|\b(runShell|exec(Sync)?)\(\s*["'`]git\s/g)?.length ?? 0;
    if (n) starts[name] = n;
    // A function that takes its runner from outside must fall back to the careful one.
    if (/=\s*runProcess\b/.test(text)) loose.push(name);
  }
  assert.deepEqual(starts, OWN, "use runGit or runInProject from src/git.ts for anything that happens in the player's project");
  assert.deepEqual(loose, []);
});

test("the newer features wait for the player's trust, like battles do", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "sp-calls-"))), mark = join(mkdtempSync(join(tmpdir(), "sp-mark-")), "ran");
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "one\n");
  git("add", "-A"); git("commit", "-q", "-m", "start");
  const base = git("rev-parse", "HEAD"), branch = git("rev-parse", "--abbrev-ref", "HEAD");
  const hook = join(dir, ".git", "hooks", "pre-commit");
  // Git for Windows runs hooks with the shell it brings, and takes paths with forward slashes.
  writeFileSync(hook, `#!/bin/sh\necho ran > "${mark.replaceAll("\\", "/")}"\n`);
  chmodSync(hook, 0o755);

  const commit = () => runInProject("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "--allow-empty", "-m", "x"], { cwd: dir });
  assert.equal((await commit()).code, 0);
  // The same for git started by another program.
  const other = 'require("child_process").execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "--allow-empty", "-m", "x"])';
  assert.equal((await runInProject(process.execPath, ["-e", other], { cwd: dir })).code, 0);
  assert.equal(existsSync(mark), false);

  git("config", "filter.paint.clean", "./paint.sh");
  await new Promise((r) => setTimeout(r, 5100)); // the last answer is kept for a few seconds
  assert.equal(await movedGround(dir, base, "npm test"), null, "can't be told counts as changed");
  await assert.rejects(lossesOf(dir, { base, branch }), /fcrpg trust/);
  await assert.rejects(sendHome(dir, "https://github.com/a/b"), /fcrpg trust/);
  await assert.rejects(runInProject(process.execPath, ["-e", "0"], { cwd: dir }), /fcrpg trust/);

  setTrust(dir, true);
  assert.equal((await lossesOf(dir, { base, branch })).total, 0);
  await commit();
  assert.equal(existsSync(mark), true, "in a project you trust, its own setup works");
});
