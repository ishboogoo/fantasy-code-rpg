// Keep these in their own test process so Windows has no cached path to a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codex, geminiCli } from "../src/adapters/cli.ts";
import { newCharacter } from "../src/roster.ts";
import { permissionsFor } from "../src/rules.ts";
import { testEnv } from "./support/fake-cli.ts";

test("the Codex adapter explains a missing binary", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "no-codex-"));
  testEnv(t, "PATH", cwd);
  const character = newCharacter("Bram", "codex", "fighter", { tier: 1 });
  const result = await codex.run({ character, prompt: "summarize the repo", cwd, permissions: permissionsFor(1), maxTurns: 4, goldLimit: 1 });
  assert.match(String(result.error), /not installed|not on PATH/i);
  assert.match(String(result.error), /npm install -g @openai\/codex/);
  assert.match(String(result.error), /codex login/);
});

test("the Gemini adapter explains a missing binary", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "no-gemini-"));
  testEnv(t, "PATH", cwd);
  const character = newCharacter("Cass", "gemini-cli", "cleric", { tier: 2, model: "gemini-2.5-flash" });
  const result = await geminiCli.run({ character, prompt: "summarize README.md", cwd, permissions: permissionsFor(2), maxTurns: 4, goldLimit: 1 });
  assert.match(String(result.error), /not installed|not on PATH/i);
  assert.match(String(result.error), /npm install -g @google\/gemini-cli/);
  assert.match(String(result.error), /GEMINI_API_KEY/);
});
