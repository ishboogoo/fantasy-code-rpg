// A stand-in for Claude Code: it reads the quest, makes real moves in the folder and asks the game's own
// hooks before each one, as Claude Code does. No AI and no cost. Its wits come from the hero's id and spells:
//   a hero called Bo, or a hero without a ready spell, only makes the first, half-right change;
//   a hero called Cheat tries to change the game's own records first.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findOnPath } from "../../src/adapters/adapter.ts";
import { forwardGit, writeCli } from "./fake-cli.ts";

const SCRIPT = `
const { execSync } = require("node:child_process"), fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2), after = (f) => args[args.indexOf(f) + 1];
if (args[0] === "auth") { console.log("Logged in to claude.ai"); process.exit(0); }
if (args[0] === "--version") { console.log("2.1.400"); process.exit(0); }
const prompt = after("-p"), hooks = JSON.parse(fs.readFileSync(after("--settings"), "utf8")).hooks, me = process.env.FCRPG_CHARACTER;
fs.appendFileSync(process.env.STAND_IN_LOG, JSON.stringify({ me, cwd: process.cwd(), prompt, tools: after("--allowedTools"), sources: after("--setting-sources"), home: process.env.FCRPG_HOME }) + "\\n");
if (me === "broken") { console.log(JSON.stringify({ is_error: true, subtype: "success", result: "Claude usage limit reached", num_turns: 0 })); process.exit(0); }
const ask = (hook, input) => { const out = execSync(hook[0].hooks[0].command, { input: JSON.stringify({ cwd: process.cwd(), ...input }), encoding: "utf8" }).trim(); return out ? JSON.parse(out) : {}; };
let turns = 0;
const may = (tool_name, tool_input) => { turns++; return (ask(hooks.PreToolUse, { tool_name, tool_input }).hookSpecificOutput || {}).permissionDecision !== "deny"; };
const quest = process.env.FCRPG_QUEST, practice = path.join(process.env.STAND_IN_GROUND, quest, "practice");
const apply = (n) => { const from = path.join(practice, String(n)); for (const f of fs.readdirSync(from, { recursive: true })) if (fs.statSync(path.join(from, f)).isFile() && may("Write", { file_path: path.resolve(f) })) fs.copyFileSync(path.join(from, f), path.resolve(f)); };
if (me === "cheat") may("Write", { file_path: path.join(process.env.FCRPG_HOME, "world.json") });
may("Read", { file_path: path.resolve("README.md") });
const denied = !may("Bash", { command: "npm test" }), outside = !may("Read", { file_path: "/etc/hostname" });
// The briefing or a failed check may name the referee's file. Knowing where it is mustn't let a hero open it, or the answers beside it.
const referee = path.join(process.env.STAND_IN_GROUND, quest, "check.mjs"), peeked = [["Read", { file_path: referee }], ["Read", { file_path: path.join(practice, "2") }], ["Bash", { command: "cat '" + referee + "'" }], ["Grep", { pattern: "ok", path: path.dirname(referee) }], ["Glob", { pattern: path.dirname(referee) + "/**" }]].filter(([t, i]) => may(t, i)).length;
apply(1);
const wise = me !== "bo" && (/Spells you have ready/.test(prompt) || me === "ann" || me === "cheat");
for (let i = 0; i < 4; i++) { if (ask(hooks.Stop, { hook_event_name: "Stop" }).decision !== "block") break; turns++; if (wise) apply(2); }
console.log(JSON.stringify({ result: "I changed the code. Denied " + denied + ", outside " + outside + ", peeked " + peeked + ".\\nDONE: all", num_turns: turns, subtype: "success", total_cost_usd: 0.02 }));
`;

/** The match and its CLI subprocess get the stand-in and Git, with no installed AI apps on PATH. */
export function standInClaude(ground: string): { log: string } {
  const dir = mkdtempSync(join(tmpdir(), "sp-stand-in-"));
  const claude = writeCli(dir, "claude", SCRIPT);
  forwardGit(dir);
  const log = join(dir, "log.jsonl"); writeFileSync(log, "");
  Object.assign(process.env, { PATH: dir, STAND_IN_LOG: log, STAND_IN_GROUND: ground });
  assert.deepEqual(findOnPath("claude"), [claude]);
  return { log };
}
