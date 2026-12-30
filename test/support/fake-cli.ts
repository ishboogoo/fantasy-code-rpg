// Node's test runner isolates files in separate processes. Within one file Windows caches the
// first resolved executable for each name, so keep its path stable and replace only the script.
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import type { ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findOnPath } from "../../src/adapters/adapter.ts";

const bin = mkdtempSync(join(tmpdir(), "sp-stand-ins-"));

export function testEnv(t: TestContext, name: string, value: string): void {
  const previous = process.env[name];
  t.after(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
  process.env[name] = value;
}

/** Write a Node command the same way the adapter expects to find it on this platform. */
export function writeCli(dir: string, name: string, script: string): string {
  const win = process.platform === "win32";
  const cmd = join(dir, win ? name + ".cmd" : name);
  writeFileSync(join(dir, name + ".cjs"), script);
  // The Windows adapter reads the npm wrapper and invokes its script with process.execPath.
  const wrapper = win ? `@node "%dp0%\\${name}.cjs" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "$0.cjs" "$@"\n`;
  writeFileSync(cmd, wrapper, { mode: 0o755 });
  return cmd;
}

/** Let the fixtures use installed Git without putting any other installed commands on PATH. */
export function forwardGit(dir: string): string | undefined {
  const git = findOnPath("git").find((file) => process.platform !== "win32" || /\.exe$/i.test(file));
  if (git) writeCli(dir, "git", `
const { spawnSync } = require("node:child_process");
const result = spawnSync(${JSON.stringify(git)}, process.argv.slice(2), { stdio: "inherit", windowsHide: true });
process.exitCode = result.status ?? 1;
`);
  return git;
}

/** Give this test a fresh working folder and only the fixture on PATH. */
export function fakeCli(t: TestContext, name: "claude" | "codex" | "gemini", script: string): string {
  const cmd = writeCli(bin, name, script);
  testEnv(t, "PATH", bin);
  assert.deepEqual(findOnPath(name), [cmd]);
  return mkdtempSync(join(tmpdir(), `fake-${name}-`));
}

/** On Windows the adapter starts Node directly. Its timeout can fire before the
 * fixture writes a file. Observe the actual stand-in at spawn, before user code.
 * On Unix the wrapper execs the fixture, which must install its SIGTERM handler. */
export function watchHungCli(t: TestContext, name: "codex" | "gemini", dir: string): () => number {
  if (process.platform !== "win32") return () => Number(readFileSync(join(dir, "pid.txt"), "utf8"));
  const started: number[] = [];
  const events = channel("child_process");
  const observe = (message: unknown) => {
    const child = (message as { process: ChildProcess }).process;
    child.once("spawn", () => {
      if (child.spawnargs[1] === join(bin, name + ".cjs") && child.pid) started.push(child.pid);
    });
  };
  events.subscribe(observe);
  t.after(() => { events.unsubscribe(observe); });
  return () => {
    assert.equal(started.length, 1, "exactly one stand-in started");
    return started[0];
  };
}
