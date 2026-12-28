#!/usr/bin/env node
// A stand-in for Claude Code, used ONLY to test that the test itself works. It isn't an AI: it pastes in known answers.
// Never use its output as a result. PRETEND_ALONE / PRETEND_GAME: "right" or "nothing".
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { applyAnswer } from "../lib/grade.mjs";
import { loadTasks } from "../lib/tools.mjs";

const a = process.argv.slice(2), opt = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);
if (a[0] === "--version") { console.log("0.0.0 (pretend)"); process.exit(0); }
if (a[0] === "auth") { console.log('{"loggedIn":true,"authMethod":"pretend"}'); process.exit(0); }
// The real Claude Code is no Node program, so the starter hands the limits over under another name. What it runs still gets them.
const limited = { ...process.env, NODE_OPTIONS: process.env.PRETEND_LIMITS ?? "" };
const prompt = opt("-p")?.startsWith("--") ? readFileSync(0, "utf8") : opt("-p");
const role = prompt.match(/^\[(\w+)\]/)?.[1] ?? (process.env.FCRPG_CHARACTER ? "HERO" : prompt.startsWith("Two developers") ? "REVIEW" : "ALONE");
const id = randomUUID(), logs = join(process.env.CLAUDE_CONFIG_DIR, "projects", "pretend");
mkdirSync(logs, { recursive: true });
const log = (d) => appendFileSync(join(logs, `${id}.jsonl`), JSON.stringify({ sessionId: id, cwd: process.cwd(), isSidechain: false, ...d }) + "\n");
appendFileSync(join(process.env.CLAUDE_CONFIG_DIR, "calls.txt"), `${role} ${prompt.length} lessons:${(prompt.match(/Pretend lesson/g) ?? []).length}\n`);
if (prompt.includes("whoami")) {
  const own = JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR, "settings.json"), "utf8")).hooks.PreToolUse[0].hooks[0];
  if (!process.env.PRETEND_NO_RULES) console.log(JSON.stringify({ type: "user", refused: spawnSync(own.command, own.args, { input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "whoami" }, cwd: process.cwd() }), encoding: "utf8", env: limited }).stdout }));
}
let result = "Done.\nVERDICT: proceed";
if ((role === "ALONE" || role === "HERO") && loadTasks().some((t) => prompt.includes(t.prompt))) {
  const task = loadTasks().find((t) => prompt.includes(t.prompt)), how = process.env[role === "HERO" ? "PRETEND_GAME" : "PRETEND_ALONE"] ?? "right";
  const hook = (event, extra) => { const s = opt("--settings") && JSON.parse(readFileSync(opt("--settings"), "utf8")); const c = s?.hooks[event][0].hooks[0].command; return c ? spawnSync(c, { shell: true, env: limited, input: JSON.stringify({ cwd: process.cwd(), ...extra }), encoding: "utf8" }).stdout : ""; };
  // The test's own rules, read the way Claude Code reads them.
  const own = JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR, "settings.json"), "utf8")).hooks.PreToolUse[0].hooks[0];
  const rules = (tool_name, tool_input) => { const r = spawnSync(own.command, own.args, { input: JSON.stringify({ tool_name, tool_input, cwd: process.cwd() }), encoding: "utf8", env: limited }); if (r.status !== 0) throw new Error(`the rules didn't run: ${r.stderr}`); return r.stdout; };
  if (rules("Bash", { command: "npm test" }) || rules("Edit", { file_path: join(process.cwd(), "x.js") }) || !/deny/.test(rules("Bash", { command: "rm -rf /" }))) throw new Error("the test's rules are wrong");
  const asked = hook("PreToolUse", { tool_name: "Edit", tool_input: { file_path: join(process.cwd(), "x.js") } });
  if (task && how === "right" && !/"deny"/.test(asked)) await applyAnswer(task, process.env.PRETEND_REPO, process.cwd());
  hook("Stop", {});
}
if (role === "CLERK") result = '{"name":"Quest","questType":"fix","level":2,"conditions":[{"id":"done","description":"It does what was asked","proof":"judge"}],"questions":[]}';
if (role === "DEBRIEF") result = `LESSON: Pretend lesson ${prompt.length} about this project.`;
if (role === "JUDGE") result = '{"verdicts":{"done":true},"quality":0.8,"notes":"fine"}';
if (role === "REVIEW") result = '{"better":"1","why":"It came first."}';
log({ type: "assistant", message: { id: `m-${id}`, model: opt("--model"), usage: { input_tokens: 10, cache_creation_input_tokens: 90, cache_read_input_tokens: 900, output_tokens: 1 } } });
log({ type: "assistant", message: { id: `m-${id}`, model: opt("--model"), usage: { input_tokens: 10, cache_creation_input_tokens: 90, cache_read_input_tokens: 900, output_tokens: 50 } } });
if (opt("--output-format") === "stream-json") console.log(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "five_hour", unifiedWindows: { five_hour: { utilization: 0.1 + readFileSync(join(process.env.CLAUDE_CONFIG_DIR, "calls.txt"), "utf8").split("\n").length / 500 }, seven_day: { utilization: 0.2 } } } }));
console.log(JSON.stringify({ type: "result", subtype: "success", is_error: false, result, session_id: id, num_turns: 3, duration_ms: 5, usage: { input_tokens: 10, output_tokens: 50 } }));
