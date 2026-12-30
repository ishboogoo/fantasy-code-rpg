import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, sep } from "node:path";
import { createInstance, savePoint } from "../src/instance.ts";
import { gitNotYours, heroGitEnv, runGit, startsProgram } from "../src/git.ts";
import { findOnWindows, programFolders } from "../src/programs.ts";
import { mayWrite } from "../src/reads.ts";
import { setTrust } from "../src/trust.ts";

function project(): { dir: string; mark: string; git: (...a: string[]) => void } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "sp-git-")));
  process.env.FCRPG_INSTANCES ??= mkdtempSync(join(tmpdir(), "sp-copies-"));
  const git = (...a: string[]) => { execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir, stdio: "ignore" }); };
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "one\n");
  git("add", "-A"); git("commit", "-q", "-m", "start");
  const mark = join(mkdtempSync(join(tmpdir(), "sp-mark-")), "ran");
  // Git for Windows also runs this hook with sh.
  const target = mark.split(sep).join("/").replaceAll("'", "'\\''");
  writeFileSync(join(dir, ".git", "hooks", "pre-commit"), `#!/bin/sh\necho ran > '${target}'\n`);
  chmodSync(join(dir, ".git", "hooks", "pre-commit"), 0o755);
  return { dir, mark, git };
}

test("the game's git calls use a project's own hooks only once you trust it", async () => {
  const { dir, mark } = project();
  const turn = async (n: string) => { const i = await createInstance(dir, `b${n}`); writeFileSync(join(i.path, "a.txt"), n); assert.ok(await savePoint(i, "turn")); };
  await turn("1");
  assert.equal(existsSync(mark), false);
  const env = heroGitEnv(dir, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.name", GIT_CONFIG_VALUE_0: "me" });
  assert.equal(env.GIT_CONFIG_COUNT, "3", "the player's own settings stay");
  setTrust(dir, true);
  await turn("2");
  assert.equal(existsSync(mark), true);
  assert.deepEqual(heroGitEnv(dir, { A: "1" }), { A: "1" });
});

test("a project whose git settings name programs waits for your trust", async () => {
  const { dir, git } = project();
  assert.equal(await gitNotYours(dir), null);
  git("config", "filter.paint.clean", "./paint.sh");
  await new Promise((r) => setTimeout(r, 5100)); // the last answer is kept for a few seconds
  assert.match(await gitNotYours(dir) ?? "", /filter\.paint\.clean.*fcrpg trust/);
  await assert.rejects(runGit(["status"], { cwd: dir }), /filter\.paint\.clean/);
  setTrust(dir, true);
  assert.equal((await runGit(["status"], { cwd: dir })).code, 0);
});

test("everyday git settings raise no question", () => {
  for (const [k, v] of [["filter.lfs.clean", "git-lfs clean -- %f"], ["filter.lfs.smudge", "git-lfs smudge -- %f"], ["filter.lfs.process", "git-lfs filter-process"], ["core.fsmonitor", "true"],
    ["core.sshcommand", "ssh -i ~/.ssh/work_key -o IdentitiesOnly=yes"], ["credential.helper", "manager"], ["credential.https://github.com.helper", ""], ["alias.st", "status -sb"], ["pager.log", "false"],
    ["core.hookspath", ".husky/_"], ["remote.origin.url", "https://github.com/a/b.git"], ["user.name", "me"], ["commit.gpgsign", "true"]]) assert.equal(startsProgram(k, v), false, k);
  for (const [k, v] of [["core.fsmonitor", "./watch"], ["core.sshcommand", "./ssh"], ["core.sshcommand", "ssh -o ProxyCommand=x"], ["filter.lfs.clean", "./git-lfs clean"], ["credential.helper", "!x"], ["credential.helper", "/tmp/x"],
    ["alias.st", "!x"], ["diff.word.textconv", "x"], ["include.path", "../x"], ["gpg.program", "x"], ["hook.a.command", "x"], ["merge.a.b.driver", "x %A"]]) assert.equal(startsProgram(k, v), true, `${k}=${v}`);
});

test("programs come from the folders you installed them in", () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "sp-home-")));
  const dir = join(home, "project"), local = join(dir, "node_modules", ".bin");
  const bin = join(home, "bin"), tools = join(home, "tools");
  mkdirSync(local, { recursive: true });
  const path = [local, bin, ".", "", tools].join(delimiter);
  assert.equal(programFolders(path, dir, home), [bin, tools].join(delimiter));
  const own = [join(dir, "bin"), bin].join(delimiter);
  assert.equal(programFolders(own, dir, dir), own, "a guild kept in the home folder keeps the player's own programs");
});

test("Windows: a program's full path comes from PATH, never from the current folder", () => {
  const files = new Set(["C:\\npm\\codex.cmd", "C:\\Git\\cmd\\git.exe", "D:\\tools\\codex.exe", "C:\\npm\\git.cmd"]);
  const find = (name: string, path = 'C:\\npm;"C:\\Git\\cmd";.;;D:\\tools') => findOnWindows(name, path, (p) => files.has(p));
  assert.equal(find("git"), "C:\\Git\\cmd\\git.exe", "an .exe wins over a wrapper");
  assert.equal(find("codex"), "D:\\tools\\codex.exe");
  assert.equal(find("codex", "C:\\npm"), "C:\\npm\\codex.cmd");
  assert.equal(find("claude"), null);
});

test("file tools leave git's own records alone", () => {
  const { dir } = project();
  const scope = { cwd: dir, roots: [dir] };
  for (const p of [".git", ".git/config", "sub/.git", ".GIT/hooks/x", join(dir, ".git", "config")]) assert.equal(mayWrite(p, scope), false, p);
  for (const p of [".gitignore", ".github/workflows/ci.yml", "src/git.ts", "a.git/x"]) assert.equal(mayWrite(p, scope), true, p);
});
