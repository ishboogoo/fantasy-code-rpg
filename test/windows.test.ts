import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { npmShimTarget, runShell, findProgram, findOnPath } from "../src/adapters/adapter.ts";
import { classify } from "../src/gate.ts";
import { permissionsFor } from "../src/rules.ts";

const SHIM = `@ECHO off
GOTO start
:find_dp0
SET dp0=%~dp0
EXIT /b
:start
SETLOCAL
CALL :find_dp0
IF EXIST "%dp0%\\node.exe" (
  SET "_prog=%dp0%\\node.exe"
) ELSE (
  SET "_prog=node"
  SET PATHEXT=%PATHEXT:;.JS;=;%
)
endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*
`;

test("npm's Windows command wrappers are run through their script", () => {
  assert.equal(npmShimTarget("C:\\Users\\a\\AppData\\Roaming\\npm\\codex.cmd", SHIM),
    "C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js");
  assert.equal(npmShimTarget("C:\\x\\tool.cmd", "@echo off\r\ntool.exe %*"), null);
});

test("checks run through the system shell, and programs can be found", async () => {
  assert.equal((await runShell("echo hi && exit 3", { cwd: process.cwd() })).code, 3);
  assert.ok(await findProgram("git"));
  assert.equal(await findProgram("no-such-program-xyz"), null);
});

test("Windows program lookup ignores a copy sitting in the current folder", () => {
  const cwd = "C:\\Users\\runneradmin\\AppData\\Local\\Temp\\fcrpg app test\\my project";
  const tools = "C:\\Tools";
  const files = new Set([`${cwd}\\git.exe`, `${tools}\\git.exe`, "C:\\Program Files\\Git\\cmd\\git.exe"]);
  assert.deepEqual(findOnPath("git", { Path: `${cwd};.;${tools};C:\\Program Files\\Git\\cmd` }, {
    platform: "win32", cwd, exists: (f) => files.has(f),
  }), [`${tools}\\git.exe`, "C:\\Program Files\\Git\\cmd\\git.exe"]);
});

test("Windows program lookup reads the PATH shapes a real install uses", () => {
  const cwd = "C:\\Users\\mai\\proj";
  const home = "C:\\Users\\mai";
  const roaming = "C:\\Users\\mai\\AppData\\Roaming";
  const files = new Set([
    `${home}\\.local\\bin\\claude.exe`,
    `${roaming}\\npm\\claude.cmd`,
    "C:\\Program Files\\Claude\\claude.exe",
    "C:\\Tools\\claude.cmd",
    "C:\\Users\\mai\\outside\\claude.exe",
    `${cwd}\\claude.exe`,
    "C:\\Users\\mai\\proj\\bin\\claude.exe",
  ]);
  const exists = (f: string) => files.has(f);
  const at = (Path: string, extra: NodeJS.ProcessEnv = {}) => findOnPath("claude", {
    Path, USERPROFILE: home, APPDATA: roaming, PATHEXT: ".EXE;.CMD", ...extra,
  }, { platform: "win32", cwd, exists });

  assert.deepEqual(at("%USERPROFILE%\\.local\\bin"), [`${home}\\.local\\bin\\claude.exe`]);
  assert.deepEqual(at("%APPDATA%\\npm"), [`${roaming}\\npm\\claude.cmd`]);
  assert.deepEqual(at("\"C:\\Program Files\\Claude\""), ["C:\\Program Files\\Claude\\claude.exe"]);
  assert.deepEqual(at("C:\\Tools\\"), ["C:\\Tools\\claude.cmd"]);
  assert.deepEqual(at("..\\outside"), ["C:\\Users\\mai\\outside\\claude.exe"]);
  assert.deepEqual(findOnPath("claude", {
    Path: "C:\\Users\\mai\\outside", PATHEXT: ".CMD;.EXE",
  }, { platform: "win32", cwd, exists: (f) => f === "C:\\Users\\mai\\outside\\claude.cmd" || f === "C:\\Users\\mai\\outside\\claude.exe" }), [
    "C:\\Users\\mai\\outside\\claude.cmd",
    "C:\\Users\\mai\\outside\\claude.exe",
  ]);
  assert.deepEqual(at(`${cwd};.;bin;%USERPROFILE%\\.local\\bin`), [`${home}\\.local\\bin\\claude.exe`]);
});

test("a git.exe in the project folder is ignored", () => {
  const project = mkdtempSync(join(tmpdir(), "fcrpg-proj-"));
  const tools = mkdtempSync(join(tmpdir(), "fcrpg-tools-"));
  for (const dir of [project, tools]) {
    writeFileSync(join(dir, "git.exe"), "not git");
    writeFileSync(join(dir, "git"), "not git");
  }
  const found = findOnPath("git", { PATH: `${project}${process.platform === "win32" ? ";" : ":"}${tools}` }, { cwd: project });
  assert.equal(found.some((f) => f === project || f.startsWith(project + "/") || f.startsWith(project + "\\")), false);
  assert.ok(found[0] === join(tools, "git.exe") || found[0] === join(tools, "git"));
});

test("Windows paths into the harness folder are still forbidden", () => {
  const d = classify("Write", { file_path: "C:\\Users\\a\\proj\\.fcrpg\\world.json" }, permissionsFor(4));
  assert.equal(d.allow, false);
  assert.ok(classify("Write", { file_path: "C:\\Users\\a\\proj\\src\\app.ts" }, permissionsFor(1)).allow);
});

test("Claude Code's PowerShell tool follows the same rules as Bash", async () => {
  const { normalizeTool } = await import("../src/hooks.ts");
  assert.equal(normalizeTool("claude", "PowerShell", { command: "Get-ChildItem" }).tool, "Bash");
  const { isReadOnlyCommand } = await import("../src/gate.ts");
  assert.equal(isReadOnlyCommand("Get-Content README.md"), true);
  assert.equal(isReadOnlyCommand("Remove-Item -Recurse src"), false);
});

test("Windows commands can't reach the guild's records, the network or a drive root without the rank", () => {
  const t2 = permissionsFor(2), t4 = permissionsFor(4);
  assert.equal(classify("Bash", { command: "Set-Content .fcrpg\\world.json '{}'" }, t4).allow, false, "backslash path to the records");
  assert.equal(classify("Bash", { command: "Invoke-WebRequest https://example.com" }, t2).allow, false);
  assert.equal(classify("Bash", { command: "Invoke-WebRequest https://example.com" }, t2).need, "network");
  assert.equal(classify("Bash", { command: "Remove-Item -Recurse -Force C:\\" }, t4).allow, false);
  assert.equal(classify("Bash", { command: "Remove-Item -Recurse -Force $env:USERPROFILE" }, t4).allow, false);
  assert.ok(classify("Bash", { command: "Remove-Item -Recurse .\\build" }, t2).allow, "ordinary deletes in the project still work at Tier 2");
});
