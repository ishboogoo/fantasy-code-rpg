import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findProgram, runProcess } from "../src/adapters/adapter.ts";
import { CLAUDE_CODE_FLAGS } from "../src/adapters/cli.ts";

const adapterSrc = readFileSync(new URL("../src/adapters/cli.ts", import.meta.url), "utf8");
const claudeStart = adapterSrc.indexOf("export const claudeCode");
const claudeEnd = adapterSrc.indexOf("export const codex");
const claudeBody = claudeStart >= 0 ? adapterSrc.slice(claudeStart, claudeEnd > claudeStart ? claudeEnd : undefined) : "";

const claudePath = await findProgram("claude");
const skip = claudePath ? false : "Claude Code is not installed (`claude` is not on PATH); skipping the --help contract test.";

test("the Claude Code adapter still passes every flag the contract test checks", () => {
  assert.ok(claudeBody, "claudeCode adapter is missing from src/adapters/cli.ts");
  for (const flag of CLAUDE_CODE_FLAGS) {
    assert.ok(claudeBody.includes(`"${flag}"`) || claudeBody.includes(`'${flag}'`), `adapter no longer passes ${flag}`);
  }
});

test("claude --help still lists every flag the adapter passes", { skip }, async () => {
  const r = await runProcess("claude", ["--help"], { cwd: process.cwd(), timeoutMs: 20_000 });
  assert.equal(r.code, 0, `claude --help exited ${r.code}: ${(r.stderr || r.stdout).slice(0, 400)}`);
  const help = `${r.stdout}\n${r.stderr}`;
  for (const flag of CLAUDE_CODE_FLAGS) {
    const found = flag === "-p" ? /(^|\s)-p([\s,]|$)|--print\b/.test(help) : help.includes(flag);
    assert.ok(found, `claude --help no longer lists ${flag}. Update src/adapters/cli.ts to the current Claude Code flags.`);
  }
});
