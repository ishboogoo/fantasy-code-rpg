import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseGeminiTranscript, geminiCli } from "../src/adapters/cli.ts";
import { LineBuffer, parseJsonl, stripAnsi } from "../src/adapters/stream.ts";
import { permissionsFor } from "../src/rules.ts";
import type { Character } from "../src/types.ts";

const HERO = { id: "cass", name: "Cass", adapter: "gemini-cli", job: "cleric", tier: 2, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", model: "gemini-2.5-flash" } as Character;

const SUCCESS = [
  '{"type":"init","timestamp":"2026-12-26T00:00:00.000Z","session_id":"s1","model":"gemini-2.5-flash"}',
  '{"type":"message","timestamp":"2026-12-26T00:00:00.100Z","role":"user","content":"summarize README.md"}',
  '{"type":"tool_use","timestamp":"2026-12-26T00:00:00.200Z","tool_name":"read_file","tool_id":"t1","parameters":{"file_path":"README.md"}}',
  '{"type":"tool_result","timestamp":"2026-12-26T00:00:00.300Z","tool_id":"t1","status":"success","output":"# Fantasy Code RPG"}',
  '{"type":"message","timestamp":"2026-12-26T00:00:00.400Z","role":"assistant","content":"The repo is ","delta":true}',
  '{"type":"message","timestamp":"2026-12-26T00:00:00.500Z","role":"assistant","content":"a coding RPG harness.","delta":true}',
  '{"type":"result","timestamp":"2026-12-26T00:00:01.200Z","status":"success","stats":{"total_tokens":80,"input_tokens":50,"output_tokens":30,"cached":0,"input":50,"duration_ms":1200,"tool_calls":1,"models":{"gemini-2.5-flash":{"total_tokens":80,"input_tokens":50,"output_tokens":30,"cached":0,"input":50}}}}',
].join("\n") + "\n";

function fakeGemini(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), "fake-gemini-"));
  writeFileSync(join(dir, "gemini"), script);
  chmodSync(join(dir, "gemini"), 0o755);
  return dir;
}

async function withFakeGemini<T>(dir: string, fn: () => Promise<T>, env: NodeJS.ProcessEnv = {}): Promise<T> {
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

function runHero(dir: string, prompt = "summarize README.md") {
  return geminiCli.run({ character: HERO, prompt, cwd: dir, permissions: permissionsFor(2), maxTurns: 4, goldLimit: 1 });
}

test("Gemini stream-json parser reads a normal multi-event transcript", () => {
  const parsed = parseGeminiTranscript(SUCCESS);
  assert.equal(parsed.output, "The repo is a coding RPG harness.");
  assert.equal(parsed.model, "gemini-2.5-flash");
  assert.deepEqual(parsed.tokens, { input: 50, output: 30 });
  assert.equal(parsed.durationMs, 1200);
  assert.ok(parsed.turns >= 1);
});

test("Gemini stream-json parser strips ANSI, joins chunks, and skips malformed lines", () => {
  const noisy = `\u001b[32m${SUCCESS.slice(0, 60)}\u001b[0m` + SUCCESS.slice(60);
  const buf = new LineBuffer();
  const rebuilt = [...buf.push(noisy.slice(0, 70)), ...buf.push(noisy.slice(70)), buf.flush()].filter(Boolean).join("\n");
  const mixed = `${rebuilt}\n{"type":"message","role":"assistant","content":"final answer","delta":false}\n{nope\n`;
  const parsed = parseGeminiTranscript(mixed);
  assert.equal(parsed.output, "final answer");
  assert.equal(stripAnsi("\u001b[31mhi\u001b[0m"), "hi");
  assert.ok(parseJsonl(mixed).malformed >= 1);
});

test("Gemini stream-json parser keeps going when usage fields are missing", () => {
  const parsed = parseGeminiTranscript([
    '{"type":"init","session_id":"s1","model":"gemini-2.5-flash"}',
    '{"type":"message","role":"assistant","content":"plain answer"}',
    '{"type":"result","status":"success","stats":{"duration_ms":10}}',
  ].join("\n"));
  assert.equal(parsed.output, "plain answer");
  assert.equal(parsed.tokens, undefined);
  assert.equal(parsed.durationMs, 10);
});

test("the Gemini adapter runs a fake CLI stream-json transcript and records the flags it passed", { skip: process.platform === "win32" }, async () => {
  const dir = fakeGemini("#!/usr/bin/env node\n");
  writeFileSync(join(dir, "gemini"), `#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(${JSON.stringify(join(dir, "args.json"))}, JSON.stringify(process.argv.slice(2)));
process.stderr.write("debug on stderr\\n");
process.stdout.write(${JSON.stringify(SUCCESS)});
`);
  chmodSync(join(dir, "gemini"), 0o755);
  const result = await withFakeGemini(dir, () => runHero(dir));
  assert.equal(result.error, undefined);
  assert.equal(result.output, "The repo is a coding RPG harness.");
  assert.deepEqual(result.tokens, { input: 50, output: 30 });
  assert.equal(result.model, "gemini-2.5-flash");
  const args = JSON.parse(readFileSync(join(dir, "args.json"), "utf8")) as string[];
  assert.ok(args.includes("-p"));
  assert.ok(args.includes("--output-format"));
  assert.ok(args.includes("stream-json"));
  assert.ok(args.includes("--approval-mode"));
  assert.ok(args.includes("yolo"));
  assert.ok(args.includes("--sandbox"));
  assert.ok(args.includes("--model"));
});

test("the Gemini adapter survives chunked stdout, ANSI noise, and a malformed line", { skip: process.platform === "win32" }, async () => {
  const lines = SUCCESS.trimEnd().split("\n");
  const dir = fakeGemini("#!/usr/bin/env node\n");
  writeFileSync(join(dir, "gemini"), `#!/usr/bin/env node
const parts = ${JSON.stringify([
    "\u001b[36m" + lines[0].slice(0, 18),
    lines[0].slice(18) + "\n" + lines[1] + "\n",
    "{broken json\n",
    lines.slice(2).join("\n") + "\n\u001b[0m",
  ])};
let i = 0;
const tick = () => {
  if (i >= parts.length) return;
  if (i === 2) process.stderr.write("tool still running\\n");
  process.stdout.write(parts[i++]);
  setTimeout(tick, 15);
};
tick();
`);
  chmodSync(join(dir, "gemini"), 0o755);
  const result = await withFakeGemini(dir, () => runHero(dir));
  assert.equal(result.error, undefined);
  assert.equal(result.output, "The repo is a coding RPG harness.");
});

test("the Gemini adapter explains an auth failure without leaking a key", { skip: process.platform === "win32" }, async () => {
  const dir = fakeGemini(`#!/usr/bin/env node
process.stderr.write("Please log in. GEMINI_API_KEY=AIzaSecretGeminiKey999 is invalid or missing.\\n");
process.exit(1);
`);
  const result = await withFakeGemini(dir, () => runHero(dir));
  assert.match(String(result.error), /not signed in|sign in|GEMINI_API_KEY/i);
  assert.doesNotMatch(JSON.stringify(result), /AIzaSecretGeminiKey999/);
});

test("the Gemini adapter explains a 429 rate-limit error", { skip: process.platform === "win32" }, async () => {
  const dir = fakeGemini(`#!/usr/bin/env node
process.stdout.write('{"type":"error","severity":"error","message":"429 Resource has been exhausted"}\\n');
process.stderr.write("429 Too Many Requests\\n");
process.exit(1);
`);
  const result = await withFakeGemini(dir, () => runHero(dir));
  assert.match(String(result.error), /rate limit|429|quota/i);
});

test("the Gemini adapter explains a missing binary", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "no-gemini-"));
  const prev = process.env.PATH;
  process.env.PATH = dir;
  try {
    const result = await runHero(dir);
    assert.match(String(result.error), /not installed|not on PATH/i);
    assert.match(String(result.error), /npm install -g @google\/gemini-cli/);
    assert.match(String(result.error), /GEMINI_API_KEY/);
  } finally {
    process.env.PATH = prev;
  }
});

test("the Gemini adapter stops a hung CLI on timeout and cleans up", { skip: process.platform === "win32" }, async () => {
  const dir = fakeGemini("#!/usr/bin/env node\n");
  writeFileSync(join(dir, "gemini"), `#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(${JSON.stringify(join(dir, "pid.txt"))}, String(process.pid));
process.on("SIGTERM", () => {});
setInterval(() => {}, 1000);
`);
  chmodSync(join(dir, "gemini"), 0o755);
  const result = await withFakeGemini(dir, () => runHero(dir), { FCRPG_TIMEOUT_MS: "800" });
  assert.match(String(result.error), /timed out/i);
  const pid = Number(readFileSync(join(dir, "pid.txt"), "utf8"));
  await new Promise((r) => setTimeout(r, 200));
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  assert.equal(alive, false, "timed-out Gemini process should be gone");
});
