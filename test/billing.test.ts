import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeCli, testEnv } from "./support/fake-cli.ts";
import { join } from "node:path";
import { claudeCode } from "../src/adapters/cli.ts";
import { permissionsFor } from "../src/rules.ts";
import type { Character } from "../src/types.ts";

test("heroes on your Claude plan never use an API key from the environment", async (t) => {
  const dir = fakeCli(t, "claude", `
require("node:fs").writeFileSync("seen", "key=" + (process.env.ANTHROPIC_API_KEY || "none"));
console.log(JSON.stringify({ result: "ok", total_cost_usd: 0.5, num_turns: 2 }));
`);
  testEnv(t, "ANTHROPIC_API_KEY", "sk-test-not-real");
  const hero = { id: "a", name: "A", adapter: "claude-code", job: "fighter", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" } as Character;
  const plan = await claudeCode.run({ character: hero, prompt: "hi", cwd: dir, permissions: permissionsFor(1), maxTurns: 2, goldLimit: 1 });
  assert.equal(readFileSync(join(dir, "seen"), "utf8").trim(), "key=none");
  assert.equal(plan.costGold, 0, "no gold: it's your plan");
  const api = await claudeCode.run({ character: { ...hero, adapterConfig: { billing: "api" } }, prompt: "hi", cwd: dir, permissions: permissionsFor(1), maxTurns: 2, goldLimit: 1 });
  assert.equal(readFileSync(join(dir, "seen"), "utf8").trim(), "key=sk-test-not-real");
  assert.equal(api.costGold, 0.5, "an API hero spends gold");
});
