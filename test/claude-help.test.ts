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

function missingFlags(help: string) {
  // Check option names, not references in other options' descriptions.
  const listed = new Set(help.split(/\r?\n/).flatMap((line) =>
    line.trimStart().match(/^--?[\w-]+(?:,\s*--?[\w-]+)*/)?.[0].split(/,\s*/) ?? []));
  return CLAUDE_CODE_FLAGS.filter((flag) => {
    // Claude Code 2.1.358 accepts --max-turns but hides it from --help. The source check above still requires it.
    if (flag === "--max-turns") return false;
    return !listed.has(flag) && !(flag === "-p" && listed.has("--print"));
  });
}

test("only --max-turns may be hidden from Claude Code help", () => {
  const flags = CLAUDE_CODE_FLAGS.filter((flag) => flag !== "--max-turns");
  const help = flags.map((flag) => flag === "-p" ? "  --print" : "  " + flag);
  assert.deepEqual(missingFlags(help.join("\n")), []);
  assert.deepEqual(missingFlags([...help, "  --max-turns <n>"].join("\n")), []);
  for (const [i, flag] of flags.entries()) {
    const other = help.filter((_, j) => j !== i);
    assert.deepEqual(missingFlags([...other, "  --other  See " + flag].join("\n")), [flag]);
  }
});

test("claude --help lists the adapter's public flags", { skip }, async () => {
  const r = await runProcess("claude", ["--help"], { cwd: process.cwd(), timeoutMs: 20_000 });
  assert.equal(r.code, 0, `claude --help exited ${r.code}: ${(r.stderr || r.stdout).slice(0, 400)}`);
  const help = `${r.stdout}\n${r.stderr}`;
  const missing = missingFlags(help);
  assert.deepEqual(missing, [], `claude --help no longer lists ${missing.join(", ")}. Check src/adapters/cli.ts.`);
});
