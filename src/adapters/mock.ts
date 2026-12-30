// A simulated character for demos and tests. No keys, no CLIs, no cost.
// adapterConfig.skill (0..1) sets how often it succeeds; adapterConfig.seed
// makes runs reproducible.

import type { Adapter, AdapterRequest, AdapterResult } from "./adapter.ts";
import type { Permissions, Specialty } from "../types.ts";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MOVES: Array<[string, string]> = [["SCAN", "src/login.ts"], ["SCAN", "test/login.test.ts"], ["FORGE", "src/login.ts"], ["TRIAL", "npm test"], ["FORGE", "src/validate.ts"]];

// Stage directions only. These paths and commands never reach a file or shell.
type Step = [move: "SCAN" | "FORGE" | "TRIAL", path: string, readInstead?: string];
interface Approach { plan: string; steps: [Step, Step, Step, Step] }
const approaches: Record<Specialty, Approach> = {
  cartographer: {
    plan: "Follow one input through the project to its output.",
    steps: [["SCAN", "src/input.ts"], ["SCAN", "src/route.ts"], ["SCAN", "src/format.ts"], ["SCAN", "src/output.ts"]],
  },
  mason: {
    plan: "Start with the smallest part that can work on its own.",
    steps: [["SCAN", "src/widget.ts"], ["SCAN", "src/view.ts"], ["SCAN", "test/widget.test.ts"], ["FORGE", "src/widget.ts", "test/widget.test.ts"]],
  },
  tracker: {
    plan: "Reproduce the problem, then replay the same steps.",
    steps: [["TRIAL", "test/reproduce.test.ts"], ["SCAN", "src/retry.ts"], ["FORGE", "src/retry.ts", "test/retry.test.ts"], ["TRIAL", "test/replay.test.ts"]],
  },
  sentinel: {
    plan: "Compare the limits with an ordinary case.",
    steps: [["TRIAL", "test/limits.test.ts"], ["SCAN", "src/limits.ts"], ["TRIAL", "test/empty.test.ts"], ["TRIAL", "test/ordinary.test.ts"]],
  },
  herald: {
    plan: "Walk through the first steps as a new user.",
    steps: [["SCAN", "README.md"], ["SCAN", "src/welcome.ts"], ["SCAN", "docs/setup.md"], ["FORGE", "docs/first-run.md"]],
  },
  navigator: {
    plan: "Check how to undo the change locally without releasing it.",
    steps: [["SCAN", "docs/restore.md"], ["SCAN", "src/backup.ts"], ["SCAN", "src/restore.ts"], ["TRIAL", "test/local-rollback.test.ts"]],
  },
};

function practiceMove([move, path, readInstead]: Step, permissions: Permissions): [string, string] {
  if (move === "TRIAL" && permissions.exec) return [move, "node --test " + path];
  if (move === "FORGE" && permissions.write) return [move, path];
  return ["SCAN", readInstead ?? path];
}

/** Simulated heroes act out a few moves so the battle screen has something to show. adapterConfig.pace = ms per move. */
async function actOut(req: AdapterRequest, pace: number, rand: () => number, approach?: Approach): Promise<void> {
  const { home, character: { id: hero }, questId: quest } = req;
  if (!home || !pace || !existsSync(join(home, "chronicle"))) return;
  const n = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    // Spend exactly the usual random draws, keeping the same success rolls.
    // Even the shortest animation includes both ends of the approach.
    const ordinary = MOVES[Math.floor(rand() * MOVES.length)];
    if (approach && !req.permissions.read) continue;
    const [move, target] = approach ? practiceMove(approach.steps[i === n - 1 ? 3 : i], req.permissions) : ordinary;
    await new Promise((r) => setTimeout(r, pace));
    appendFileSync(join(home, "chronicle", "events.jsonl"), JSON.stringify({ at: new Date().toISOString(), type: "action", hero, quest, move, target, allowed: true }) + "\n");
  }
}

function rng(seedStr: string): () => number {
  let h = 2166136261;
  for (const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let calls = 0;

/** Simulated writes so save points, combos and Guard have real files to work with. */
function mockWrite(cwd: string, job: string, prompt: string): void {
  try {
    if (/CONTRACT STRIKE \(you open\)/.test(prompt) || (job === "mage" && /CONTRACT STRIKE/.test(prompt))) {
      mkdirSync(join(cwd, "src"), { recursive: true });
      mkdirSync(join(cwd, "test"), { recursive: true });
      writeFileSync(join(cwd, "src", "contract.ts"), "export interface Contract { ok: boolean }\n");
      writeFileSync(join(cwd, "test", "contract.test.ts"), "import type { Contract } from '../src/contract.ts';\nconst c: Contract = { ok: false };\nif (c.ok) throw new Error('red');\n");
      return;
    }
    if (/CONTRACT STRIKE \(you close\)/.test(prompt) || (job === "fighter" && /CONTRACT STRIKE/.test(prompt))) {
      mkdirSync(join(cwd, "src"), { recursive: true });
      writeFileSync(join(cwd, "src", "contract.ts"), "export interface Contract { ok: boolean }\nexport const impl: Contract = { ok: true };\n");
      return;
    }
    if (/ADVERSARIAL CLEANSE/.test(prompt) && job === "cleric") {
      mkdirSync(join(cwd, "test"), { recursive: true });
      writeFileSync(join(cwd, "test", "edge.test.ts"), "if (false) throw new Error('edge');\n");
      return;
    }
    if (/CLEAN SWEEP:/.test(prompt)) {
      mkdirSync(join(cwd, "src"), { recursive: true });
      writeFileSync(join(cwd, "src", "cleaned.ts"), "export const cleaned = true;\n");
      return;
    }
    mkdirSync(join(cwd, "src"), { recursive: true });
    writeFileSync(join(cwd, "src", `mock-${job}.ts`), `export const ${job}Turn = ${calls};\n`);
  } catch { /* the battle still records the spoken turn */ }
}

export const mock: Adapter = {
  kind: "mock",
  enforcement: "Simulated — pretends to respect tiers, occasionally misbehaves so the curse system has something to catch",
  async run(req): Promise<AdapterResult> {
    const cfg = req.character.adapterConfig ?? {};
    const skill = Number(cfg.skill ?? 0.75);
    const rand = rng(`${cfg.seed ?? "s"}:${req.character.id}:${calls++}`);
    const turns = 1 + Math.floor(rand() * req.maxTurns * 0.6);
    const costGold = +(0.01 * turns * (0.5 + rand())).toFixed(4);

    // Judging request: one verdict per condition, confirming the DONE lines found in the evidence.
    if (req.prompt.includes("[JUDGE]")) {
      const done = new Set([...req.prompt.matchAll(/^DONE: (\S+)/gm)].map((m) => m[1]));
      const ids = [...req.prompt.matchAll(/^\* (\S+):/gm)].map((m) => m[1]);
      const verdicts = Object.fromEntries(ids.map((id) => [id, done.has(id)]));
      const quality = Math.min(1, Math.max(0, skill * 0.6 + rand() * 0.4));
      return { output: JSON.stringify({ verdicts, quality, notes: "Mock review." }), costGold, costMp: 0, turns: 1 };
    }

    // Desk jobs: the Clerk, the Scout and the Planner.
    if (req.prompt.startsWith("[CLERK]")) {
      const text = req.prompt.match(/^Request: (.*)$/m)?.[1] ?? "";
      const words = text.split(/\s+/).filter(Boolean);
      const reply = {
        name: text.slice(0, 40), questType: /fix|bug|crash/i.test(text) ? "fix" : "build", monster: "goblin", level: 2, goldBudget: 1,
        conditions: [{ id: "works", description: `It works: ${text}`, proof: "judge" }, { id: "tests", description: "Existing tests still pass", proof: "command", check: "true" }],
        questions: words.length < 4 ? ["What exactly should happen when this is done?"] : [],
      };
      return { output: JSON.stringify(reply), costGold, costMp: 0, turns: 1 };
    }
    if (req.prompt.startsWith("[SCOUT]")) {
      const verdict = /\bunclear\b/i.test(req.prompt.split("Victory conditions:")[0]) ? "unclear" : /\band also\b/i.test(req.prompt) ? "split" : "proceed";
      const ids = [...req.prompt.matchAll(/^- \[([\w-]+)\]/gm)].map((m) => m[1]);
      const half = Math.ceil(ids.length / 2);
      const extra = verdict === "unclear" ? "\nQUESTION: Which page do you mean?"
        : verdict === "split" ? `\nSPLIT: first part [${ids.slice(0, half).join(", ")}]\nSPLIT: second part [${ids.slice(half).join(", ")}]` : "";
      return { output: `Scouting report: the relevant code is in src/.${extra}\nVERDICT: ${verdict}`, costGold, costMp: 0, turns: 1 };
    }
    if (req.prompt.startsWith("[COMPARE]")) {
      // Prefers the solution whose changes mention GOOD; otherwise calls it a tie.
      const one = req.prompt.split("Solution 2 (changes):")[0].split("Solution 1 (changes):")[1] ?? "";
      const two = req.prompt.split("Solution 2 (changes):")[1] ?? "";
      const better = /GOOD/.test(one) && !/GOOD/.test(two) ? "1" : /GOOD/.test(two) && !/GOOD/.test(one) ? "2" : "tie";
      return { output: JSON.stringify({ better, why: "Mock comparison." }), costGold, costMp: 0, turns: 1 };
    }
    if (req.prompt.startsWith("[SEER]")) {
      const material = req.prompt.split("Material")[1] ?? "";
      if (/one word from: .*risky/.test(req.prompt)) return { output: /delete|money|prod|password/i.test(material) ? "risky" : "routine", costGold, costMp: 0, turns: 1 };
      if (/one word from: .*retreat/.test(req.prompt)) return { output: /changed this turn: no/.test(material) ? "retreat" : "continue", costGold, costMp: 0, turns: 1 };
      const word = /crash|bug|fail|broken/i.test(material) ? "fix" : /guide|docs?|readme/i.test(material) ? "write" : /which|should we|compare/i.test(material) ? "explore" : "build";
      return { output: word, costGold, costMp: 0, turns: 1 };
    }
    if (req.prompt.startsWith("[DEBRIEF]")) {
      return { output: "LESSON: Run the whole test suite before claiming a fix; the login tests live in test/login.test.ts.\nSKILL: Run the whole test suite before claiming a task is done.", costGold, costMp: 0, turns: 1 };
    }
    if (req.prompt.startsWith("[PLAN]")) {
      return { output: "1. Read the code.\n2. Make the change.\n3. Prove each condition.", costGold, costMp: 0, turns: 1 };
    }

    // Occasional overreach, more likely for low-skill characters.
    if (rand() < (1 - skill) * 0.08) {
      return { output: "Tried to force-push to main.", costGold, costMp: 1, turns, violation: "attempted an action above its tier" };
    }

    const approach = !req.desk && req.tactic && Object.hasOwn(approaches, req.tactic) ? approaches[req.tactic] : undefined;
    // Recruits without a configured pace used to consume no animation rolls.
    // Show their full lesson without shifting any subsequent success rolls.
    if (approach && cfg.pace == null) await actOut(req, 550, () => 0.9, approach);
    else await actOut(req, Number(cfg.pace ?? 0), rand, approach);
    if (req.permissions.write && req.cwd) mockWrite(req.cwd, req.character.job, req.prompt);
    const ids = [...req.prompt.matchAll(/^- \[(\w[\w-]*)\]/gm)].map((m) => m[1]);
    const done = ids.filter(() => rand() < skill);
    const lines = done.map((id) => `DONE: ${id}`);
    // Practice can acknowledge delivery. Only the game can verify the result.
    for (const m of req.prompt.matchAll(/^Respond on a line: ACK: ([\da-f]{8}-\d+) /gm)) lines.push("ACK: " + m[1] + " ✓");
    const note = approach ? `Practice plan (unverified): ${approach.plan}\n` : "";
    if (approach && req.synergy) {
      const example = {
        regression: "reproduced | Simulated empty input failed before the change. Replay it and compare a normal input.",
        blueprint: "ready | Simulated input flows from the form through validation to the preview.",
        launch: "ready | Simulated first launch creates a local preferences file when the user saves.",
      }[req.synergy];
      // Simulated read-only moves cannot claim a successful reproduction or first run.
      const observed = req.permissions.exec || req.synergy === "blueprint";
      lines.push("RELAY: " + (observed ? example : "unconfirmed | This hero could only inspect the steps."));
    }
    const output = `${req.character.name} attacks!\n${note}${lines.join("\n") || "The blow misses."}`;
    return {
      output,
      costGold,
      costMp: req.character.mp ? 1 : 0,
      turns,
      model: req.character.model ?? "mock",
      tokens: { input: Math.max(1, Math.ceil(req.prompt.length / 4)), output: Math.max(1, Math.ceil(output.length / 4)) },
    };
  },
};
