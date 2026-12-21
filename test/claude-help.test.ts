import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { CLAUDE_CODE_FLAGS } from "../src/adapters/cli.ts";

const adapterSrc = readFileSync(new URL("../src/adapters/cli.ts", import.meta.url), "utf8");

function claudeOnPath(): boolean {
  const r = process.platform === "win32"
    ? spawnSync("where", ["claude"], { encoding: "utf8" })
    : spawnSync("sh", ["-c", "command -v claude"], { encoding: "utf8" });
  return r.status === 0;
}

test("the Claude Code adapter still names every flag the contract test checks", () => {
  for (const flag of CLAUDE_CODE_FLAGS) {
    assert.ok(adapterSrc.includes(`"${flag}"`) || adapterSrc.includes(`'${flag}'`), `adapter no longer passes ${flag}`);
  }
});

const skip = claudeOnPath() ? false : "Claude Code is not installed (`claude` is not on PATH); skipping the --help contract test.";

test("claude --help still lists every flag the adapter passes", { skip }, () => {
  const r = spawnSync("claude", ["--help"], { encoding: "utf8", timeout: 20_000 });
  assert.equal(r.status, 0, `claude --help exited ${r.status}: ${(r.stderr || r.stdout).slice(0, 400)}`);
  const help = `${r.stdout}\n${r.stderr}`;
  for (const flag of CLAUDE_CODE_FLAGS) {
    const found = flag === "-p" ? /(^|\s)-p([\s,]|$)|--print\b/.test(help) : help.includes(flag);
    assert.ok(found, `claude --help no longer lists ${flag}. Update src/adapters/cli.ts to the current Claude Code flags.`);
  }
});
