import { test } from "node:test";
import assert from "node:assert/strict";
import { explainAffinity, explainCommand, explainCombo, explainStatus, explainTelegraph, knowledgeOf, summaryStyle, KNOWLEDGE_LEVELS } from "../src/knowledge.ts";

test("knowledge defaults to adventurer and rejects unknown levels", () => {
  assert.equal(knowledgeOf(undefined), "adventurer");
  assert.equal(knowledgeOf({ knowledge: "hardcore" }), "hardcore");
  assert.equal(knowledgeOf({ knowledge: "wizard" }), "adventurer");
  assert.equal(KNOWLEDGE_LEVELS.length, 5);
});

test("explanations adapt from beginner analogies to hardcore metrics", () => {
  const vars = { callers: 14, tests: 3, paths: "src/login.ts", checks: 1 };
  const beginner = explainAffinity("beginner", "armor-coupling", vars);
  const hardcore = explainAffinity("hardcore", "armor-coupling", vars);
  assert.match(beginner, /14 other parts/);
  assert.match(beginner, /carefully/);
  assert.match(hardcore, /fan-in=14/);
  assert.doesNotMatch(hardcore, /carefully prevents surprises/);
  assert.notEqual(beginner, explainAffinity("apprentice", "armor-coupling", vars));
  assert.notEqual(explainAffinity("adventurer", "weak-tests", vars), explainAffinity("veteran", "weak-tests", vars));
});

test("commands, statuses, combos and telegraphs all change with the knowledge level", () => {
  for (const topic of [
    () => explainCommand("beginner", "phoenix", { sha: "abc" }),
    () => explainStatus("beginner", "hallucinated-api", { detail: "TS2304" }),
    () => explainCombo("beginner", "contract-strike", { a: "Mira", b: "Aria", cross: true }),
    () => explainTelegraph("beginner", { files: 2, callers: 4, tests: 1, risk: "contained", critical: "none", loc: 40 }),
  ]) {
    const low = topic();
    assert.ok(low.length > 20);
  }
  assert.match(explainCommand("beginner", "phoenix", { sha: "abc123" }), /rollback|undo|previous save/i);
  assert.match(explainCommand("hardcore", "phoenix", { sha: "abc123" }), /CMD phoenix/);
  assert.match(explainStatus("beginner", "scope-creep", { files: "README.md", scope: "src/**" }), /spilled|tape|wall/i);
  assert.match(explainCombo("hardcore", "adversarial-cleanse", { a: "A", b: "C", cross: true }), /COMBO/);
  assert.match(summaryStyle("beginner"), /plain everyday English/);
  assert.match(summaryStyle("hardcore"), /exact paths/);
});
