import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setTrust } from "../src/trust.ts";

// On a real Windows machine only: programs are started for real, from a project that has files named like them.
const skip = process.platform !== "win32";
const SRC = join(import.meta.dirname, "..", "src"), CLI = join(SRC, "cli.ts");
const url = (f: string) => pathToFileURL(join(SRC, f)).href;

/** A project with stand-ins for git and claude, in the folder itself and in node_modules/.bin. They print who runs them, which no real one does. */
function project(): { dir: string; bin: string; env: NodeJS.ProcessEnv } {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "sp win ")));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "one\n");
  git("add", "-A"); git("commit", "-q", "-m", "start");
  const bin = join(dir, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  const whoami = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe");
  for (const at of [dir, bin]) for (const name of ["git.exe", "claude.exe"]) copyFileSync(whoami, join(at, name));
  // As if nobody had set anything: the game has to look after this by itself.
  const env = { ...process.env };
  delete env.NoDefaultCurrentDirectoryInExePath;
  return { dir, bin, env };
}
const withPath = (env: NodeJS.ProcessEnv, first: string): NodeJS.ProcessEnv => {
  const key = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  return { ...env, [key]: `${first};${env[key]}` };
};

test("Windows: the game starts the installed git, not a file in the project", { skip }, () => {
  const { dir, env } = project();
  const plain = spawnSync("cmd.exe", ["/d", "/c", "git --version"], { cwd: dir, env, encoding: "utf8" });
  assert.doesNotMatch(plain.stdout, /git version/, "the stand-in works, so the rest means something");
  const code = `const { runProcess, runShell } = await import(${JSON.stringify(url("adapters/adapter.ts"))}); const { runGit } = await import(${JSON.stringify(url("git.ts"))});
    const at = { cwd: process.cwd(), timeoutMs: 20000 };
    console.log(JSON.stringify([await runProcess("git", ["--version"], at), await runGit(["--version"], at), await runShell("git --version", at)].map((r) => r.stdout.trim())));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: dir, env, encoding: "utf8" });
  const said = JSON.parse(r.stdout || "[]") as string[];
  assert.equal(said.length, 3, r.stderr);
  for (const [i, s] of said.entries()) assert.match(s, /^git version/, ["runProcess", "runGit", "runShell"][i]);
});

test("Windows: a program that isn't installed is missing, whatever the project holds", { skip }, () => {
  const { dir, env } = project();
  const whoami = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe");
  copyFileSync(whoami, join(dir, "no-such-app.exe"));
  const code = `const { runProcess, findProgram } = await import(${JSON.stringify(url("adapters/adapter.ts"))});
    const r = await runProcess("no-such-app", [], { cwd: process.cwd(), timeoutMs: 20000 });
    console.log(JSON.stringify({ code: r.code, out: r.stdout.trim(), found: await findProgram("no-such-app") }));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { cwd: dir, env, encoding: "utf8" });
  const said = JSON.parse(r.stdout || "{}") as { code: number; out: string; found: string | null };
  assert.notEqual(said.code, 0, r.stderr);
  assert.equal(said.out, "");
  assert.equal(said.found, null);
});

test("Windows: program folders inside a project count only once you trust it", { skip }, () => {
  const { dir, bin, env } = project();
  const guild = (...a: string[]) => spawnSync(process.execPath, [CLI, ...a], { cwd: dir, env: withPath(env, bin), encoding: "utf8" });
  assert.equal(guild("init").status, 0);
  const where = () => {
    const r = guild("doctor", "--json");
    assert.equal(r.stdout.includes("{"), true, r.stderr);
    return r.stdout.replaceAll("\\\\", "\\").toLowerCase();
  };
  assert.equal(where().includes(join(bin, "claude").toLowerCase()), false);
  setTrust(dir, true);
  assert.equal(where().includes(join(bin, "claude").toLowerCase()), true, "in a project you trust, its own tools count");
});
