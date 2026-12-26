import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findProgram, runProcess } from "../src/adapters/adapter.ts";
import { GEMINI_APPROVAL_MODES, GEMINI_FLAGS } from "../src/adapters/cli.ts";

const adapterSrc = readFileSync(new URL("../src/adapters/cli.ts", import.meta.url), "utf8");
const geminiStart = adapterSrc.indexOf("export const geminiCli");
const geminiEnd = adapterSrc.indexOf("export const shell");
const geminiBody = geminiStart >= 0 ? adapterSrc.slice(geminiStart, geminiEnd > geminiStart ? geminiEnd : undefined) : "";

const geminiPath = await findProgram("gemini");
const skip = geminiPath ? false : "Gemini CLI is not installed (`gemini` is not on PATH); skipping the --help contract test.";

test("the Gemini CLI adapter still passes every flag the contract test checks", () => {
  assert.ok(geminiBody, "geminiCli adapter is missing from src/adapters/cli.ts");
  for (const flag of GEMINI_FLAGS) {
    assert.ok(geminiBody.includes(`"${flag}"`) || geminiBody.includes(`'${flag}'`), `adapter no longer passes ${flag}`);
  }
  for (const mode of GEMINI_APPROVAL_MODES) {
    assert.ok(geminiBody.includes(`"${mode}"`) || geminiBody.includes(`'${mode}'`), `adapter no longer uses approval mode ${mode}`);
  }
});

test("gemini --help still lists every flag the adapter passes", { skip }, async () => {
  const r = await runProcess("gemini", ["--help"], { cwd: process.cwd(), timeoutMs: 20_000 });
  assert.equal(r.code, 0, `gemini --help exited ${r.code}: ${(r.stderr || r.stdout).slice(0, 400)}`);
  const help = `${r.stdout}\n${r.stderr}`;
  for (const flag of GEMINI_FLAGS) {
    const found = flag === "-p" ? /(^|\s)-p([\s,]|$)|--prompt\b/.test(help) : help.includes(flag);
    assert.ok(found, `gemini --help no longer lists ${flag}. Update src/adapters/cli.ts to the current Gemini CLI flags.`);
  }
  for (const mode of GEMINI_APPROVAL_MODES) {
    assert.ok(help.includes(mode), `gemini --help no longer lists approval mode ${mode}.`);
  }
  assert.ok(help.includes("stream-json") || help.includes("--output-format"), "gemini --help no longer lists --output-format / stream-json.");
});
