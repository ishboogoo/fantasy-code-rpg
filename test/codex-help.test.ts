import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findProgram, runProcess } from "../src/adapters/adapter.ts";
import { CODEX_FLAGS, CODEX_NETWORK_CONFIG, CODEX_SANDBOX_MODES } from "../src/adapters/cli.ts";

const adapterSrc = readFileSync(new URL("../src/adapters/cli.ts", import.meta.url), "utf8");
const codexStart = adapterSrc.indexOf("export const codex");
const codexEnd = adapterSrc.indexOf("export const geminiCli");
const codexBody = codexStart >= 0 ? adapterSrc.slice(codexStart, codexEnd > codexStart ? codexEnd : undefined) : "";

const codexPath = await findProgram("codex");
const skip = codexPath ? false : "Codex CLI is not installed (`codex` is not on PATH); skipping the --help contract test.";

test("the Codex adapter still passes every flag the contract test checks", () => {
  assert.ok(codexBody, "codex adapter is missing from src/adapters/cli.ts");
  for (const flag of CODEX_FLAGS) {
    assert.ok(codexBody.includes(`"${flag}"`) || codexBody.includes(`'${flag}'`), `adapter no longer passes ${flag}`);
  }
  for (const mode of CODEX_SANDBOX_MODES) {
    assert.ok(codexBody.includes(`"${mode}"`) || codexBody.includes(`'${mode}'`), `adapter no longer uses sandbox ${mode}`);
  }
  assert.ok(codexBody.includes("CODEX_NETWORK_CONFIG") || codexBody.includes(CODEX_NETWORK_CONFIG), "adapter no longer sets the workspace-write network key");
});

test("codex exec --help still lists every flag the adapter passes", { skip }, async () => {
  const r = await runProcess("codex", ["exec", "--help"], { cwd: process.cwd(), timeoutMs: 20_000 });
  assert.equal(r.code, 0, `codex exec --help exited ${r.code}: ${(r.stderr || r.stdout).slice(0, 400)}`);
  const help = `${r.stdout}\n${r.stderr}`;
  for (const flag of CODEX_FLAGS) {
    if (flag === "exec") continue; // the subcommand itself; checked by running `codex exec --help`
    const found = flag === "-c" ? /(^|\s)-c([\s,]|$)|--config\b/.test(help) : help.includes(flag);
    assert.ok(found, `codex exec --help no longer lists ${flag}. Update src/adapters/cli.ts to the current Codex flags.`);
  }
  for (const mode of CODEX_SANDBOX_MODES) {
    assert.ok(help.includes(mode), `codex exec --help no longer lists sandbox mode ${mode}.`);
  }
  assert.ok(/--json\b/.test(help), "codex exec --help no longer lists --json. Update src/adapters/cli.ts to the current Codex flags.");
  assert.ok(help.includes("--skip-git-repo-check"), "codex exec --help no longer lists --skip-git-repo-check.");
});
