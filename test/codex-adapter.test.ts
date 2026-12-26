import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseCodexTranscript, codex } from "../src/adapters/cli.ts";
import { LineBuffer, parseJsonl } from "../src/adapters/stream.ts";
import { permissionsFor } from "../src/rules.ts";
import type { Character } from "../src/types.ts";

const HERO = { id: "bram", name: "Bram", adapter: "codex", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" } as Character;

const SUCCESS = [
  '{"type":"thread.started","thread_id":"0199a213-81c0-7800-8aa1-bbab2a035a53"}',
  '{"type":"turn.started"}',
  '{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"bash -lc ls","status":"in_progress"}}',
  '{"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"bash -lc ls","status":"completed","aggregated_output":"README.md\\n"}}',
  '{"type":"item.completed","item":{"id":"item_3","type":"agent_message","text":"Repo contains docs, sdk, and examples directories."}}',
  '{"type":"turn.completed","usage":{"input_tokens":24763,"cached_input_tokens":24448,"output_tokens":122,"reasoning_output_tokens":0}}',
].join("\n") + "\n";

function fakeCodex(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), "fake-codex-"));
  const bin = join(dir, "codex");
  writeFileSync(bin, script);
  chmodSync(bin, 0o755);
  writeFileSync(join(dir, "args.json"), "[]");
  return dir;
}

async function withFakeCodex<T>(dir: string, fn: () => Promise<T>, env: NodeJS.ProcessEnv = {}): Promise<T> {
  const prev = { PATH: process.env.PATH, TIMEOUT: process.env.FCRPG_TIMEOUT_MS };
  process.env.PATH = `${dir}:${process.env.PATH}`;
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try { return await fn(); }
  finally {
    process.env.PATH = prev.PATH;
    if (prev.TIMEOUT === undefined) delete process.env.FCRPG_TIMEOUT_MS;
    else process.env.FCRPG_TIMEOUT_MS = prev.TIMEOUT;
  }
}

function runHero(dir: string, prompt = "summarize the repo") {
  return codex.run({ character: HERO, prompt, cwd: dir, permissions: permissionsFor(1), maxTurns: 4, goldLimit: 1 });
}

test("Codex JSONL parser reads a normal multi-event transcript", () => {
  const parsed = parseCodexTranscript(SUCCESS);
  assert.equal(parsed.output, "Repo contains docs, sdk, and examples directories.");
  assert.equal(parsed.turns, 1);
  assert.deepEqual(parsed.tokens, { input: 24763, output: 122 });
  assert.equal(parsed.error, undefined);
});

test("Codex JSONL parser joins chunked lines and skips malformed ones", () => {
  const buf = new LineBuffer();
  const chunks = [SUCCESS.slice(0, 40), SUCCESS.slice(40, 90), SUCCESS.slice(90)];
  const lines = chunks.flatMap((c) => buf.push(c));
  const last = buf.flush();
  const rebuilt = [...lines, last].filter(Boolean).join("\n") + "\n";
  const mixed = `not-json\n${rebuilt}{"type":"item.completed","item":{"id":"x","type":"agent_message","text":"still works"}}\n{broken\n`;
  const parsed = parseCodexTranscript(mixed);
  assert.equal(parsed.output, "still works");
  assert.ok(parseJsonl(mixed).malformed >= 2);
});

test("Codex JSONL parser keeps going when usage fields are missing", () => {
  const parsed = parseCodexTranscript([
    '{"type":"turn.started"}',
    '{"type":"item.completed","item":{"id":"item_1","type":"assistant_message","text":"legacy message"}}',
    '{"type":"turn.completed","usage":{"cached_input_tokens":9}}',
  ].join("\n"));
  assert.equal(parsed.output, "legacy message");
  assert.equal(parsed.tokens, undefined);
});

test("the Codex adapter runs a fake CLI JSONL transcript and records the flags it passed", { skip: process.platform === "win32" }, async () => {
  const dir = fakeCodex("#!/usr/bin/env node\n");
  writeFileSync(join(dir, "codex"), `#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(${JSON.stringify(join(dir, "args.json"))}, JSON.stringify(process.argv.slice(2)));
process.stderr.write("progress on stderr\\n");
process.stdout.write(${JSON.stringify(SUCCESS)});
`);
  chmodSync(join(dir, "codex"), 0o755);
  const result = await withFakeCodex(dir, () => runHero(dir));
  assert.equal(result.error, undefined);
  assert.equal(result.output, "Repo contains docs, sdk, and examples directories.");
  assert.deepEqual(result.tokens, { input: 24763, output: 122 });
  assert.equal(result.costMp, 1);
  const args = JSON.parse(readFileSync(join(dir, "args.json"), "utf8")) as string[];
  assert.equal(args[0], "exec");
  assert.ok(args.includes("--json"));
  assert.ok(args.includes("--sandbox"));
  assert.ok(args.includes("workspace-write"));
  assert.equal(args.at(-1), "summarize the repo");
});

test("the Codex adapter survives chunked stdout, interleaved stderr, and a malformed line", { skip: process.platform === "win32" }, async () => {
  const lines = SUCCESS.trimEnd().split("\n");
  const dir = fakeCodex(`#!/usr/bin/env node
const parts = ${JSON.stringify([
    lines[0].slice(0, 12),
    lines[0].slice(12) + "\n" + lines[1] + "\n",
    "this is not json\n",
    lines.slice(2).join("\n") + "\n",
  ])};
let i = 0;
const tick = () => {
  if (i >= parts.length) return;
  if (i === 1) process.stderr.write("\\u001b[32mwarning\\u001b[0m still working\\n");
  process.stdout.write(parts[i++]);
  setTimeout(tick, 15);
};
tick();
`);
  const result = await withFakeCodex(dir, () => runHero(dir));
  assert.equal(result.error, undefined);
  assert.match(result.output, /Repo contains docs/);
  assert.deepEqual(result.tokens, { input: 24763, output: 122 });
});

test("the Codex adapter explains a login failure without leaking a key", { skip: process.platform === "win32" }, async () => {
  const dir = fakeCodex(`#!/usr/bin/env node
process.stderr.write("Not logged in. Please run codex login. OPENAI_API_KEY=sk-secret-value-do-not-leak\\n");
process.exit(1);
`);
  const result = await withFakeCodex(dir, () => runHero(dir));
  assert.match(String(result.error), /not signed in|codex login/i);
  assert.match(String(result.error), /CODEX_API_KEY/);
  assert.doesNotMatch(JSON.stringify(result), /sk-secret-value-do-not-leak/);
});

test("the Codex adapter explains a 429 rate-limit error", { skip: process.platform === "win32" }, async () => {
  const dir = fakeCodex(`#!/usr/bin/env node
process.stderr.write("429 Too Many Requests: rate limit exceeded\\n");
process.exit(1);
`);
  const result = await withFakeCodex(dir, () => runHero(dir));
  assert.match(String(result.error), /rate limit|429|quota/i);
  assert.match(String(result.error), /Wait/i);
});

test("the Codex adapter explains a missing binary", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "no-codex-"));
  const prev = process.env.PATH;
  process.env.PATH = dir;
  try {
    const result = await runHero(dir);
    assert.match(String(result.error), /not installed|not on PATH/i);
    assert.match(String(result.error), /npm install -g @openai\/codex/);
    assert.match(String(result.error), /codex login/);
  } finally {
    process.env.PATH = prev;
  }
});

test("the Codex adapter stops a hung CLI on timeout and cleans up", { skip: process.platform === "win32" }, async () => {
  const dir = fakeCodex("#!/usr/bin/env node\n");
  writeFileSync(join(dir, "codex"), `#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(${JSON.stringify(join(dir, "pid.txt"))}, String(process.pid));
process.on("SIGTERM", () => {});
setInterval(() => {}, 1000);
`);
  chmodSync(join(dir, "codex"), 0o755);
  const result = await withFakeCodex(dir, () => runHero(dir), { FCRPG_TIMEOUT_MS: "800" });
  assert.match(String(result.error), /timed out/i);
  const pid = Number(readFileSync(join(dir, "pid.txt"), "utf8"));
  await new Promise((r) => setTimeout(r, 200));
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  assert.equal(alive, false, "timed-out Codex process should be gone");
});
