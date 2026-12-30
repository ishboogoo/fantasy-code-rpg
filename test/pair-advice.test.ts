import { test } from "node:test";
import assert from "node:assert/strict";
import { recommendPair } from "../src/pair-advice.ts";
import { practiceEnemies } from "../src/practice.ts";
import { PRACTICE_SPECIALISTS, recruitPracticeSpecialist } from "../src/roster.ts";
import type { Enemy, World } from "../src/types.ts";

function guild(): World {
  const w: World = { version: 1, enemies: practiceEnemies(), party: [], battles: [], treasury: { gold: 10, spent: 0 } };
  for (const mentor of PRACTICE_SPECIALISTS) recruitPracticeSpecialist(w, mentor.id);
  return w;
}

function quest(request: string, questType?: Enemy["questType"]): Enemy {
  return { ...practiceEnemies()[0], id: "user-task", name: "Current job", description: request, request, questType };
}

test("a hint matches the goal, leaves the world alone and needs both actual teachers", () => {
  const w = guild();
  const original = structuredClone(w);
  const advice = (id: string) => recommendPair(w, w.enemies.find(q => q.id === id)!);
  assert.deepEqual(advice("q1"), { pair: "regression", reason: "empty" });
  assert.deepEqual(advice("q9"), { pair: "regression", reason: "crash" });
  assert.deepEqual(advice("q4"), { pair: "blueprint", reason: "feature" });
  assert.deepEqual(advice("q3"), { pair: "launch", reason: "newcomer" });
  assert.equal(advice("q7"), undefined); // A spelling correction is not onboarding.
  assert.deepEqual(w, original);
  const sol = w.party.find(c => c.id === "sol")!;
  sol.adapter = "codex";
  assert.equal(advice("q1"), undefined);
  w.party = w.party.filter(c => c.id !== "sol");
  assert.equal(advice("q1"), undefined);
  assert.equal(advice("q4")?.pair, "blueprint");
});

test("English and Japanese goals can override a generic classification without copying request text", () => {
  const w = guild();
  for (const [a, b, pair, reason] of [
    ["Trace the data flow", "入出力をつないでください", "blueprint", "flow"],
    ["Reproduce the bug", "この不具合を直す", "regression", "bug"],
    ["Check the boundary", "境界値の確認", "regression", "boundary"],
    ["First-run walkthrough", "初回の手順を試す", "launch", "newcomer"],
    ["Plan the rollback", "移行と復旧手順", "launch", "recovery"],
  ]) {
    for (const text of [a, b]) {
      const q = quest(text + " <private>", "build");
      assert.deepEqual(recommendPair(w, q), { pair, reason });
    }
  }
});

test("only open work counts, and vague, mixed or read-only goals get no prescription", () => {
  const w = guild();
  const q = quest("Check the changes");
  q.outside = { from: "issue", text: "The app crashes" };
  q.criteria[0].check = "node test-crash.js";
  q.criteria[1].description = "Prepare an upgrade";
  q.criteria[1].met = true;
  q.criteria[2].description = "Is this good for new users?";
  assert.equal(recommendPair(w, q), undefined);
  q.criteria[0].description = "Check the edge case";
  assert.equal(recommendPair(w, q)?.reason, "boundary");
  q.criteria[0].met = true;
  assert.equal(recommendPair(w, q), undefined);
  assert.equal(recommendPair(w, quest("The setup guide describes a crash", "build")), undefined);
  assert.equal(recommendPair(w, quest("Research the data flow", "explore")), undefined);
  for (const extra of [{ needs: "read" as const }, { status: "review" as const }, { questions: ["Which platform?"] }]) {
    assert.equal(recommendPair(w, { ...quest("Reproduce the crash", "fix"), ...extra }), undefined);
  }
});

test("generated Tavern steps keep their own goal even with unrelated pins and proof text", () => {
  const w = guild();
  const q = quest("Implement the agreed behavior in a small change and add a regression test.\n\nApp crashes on first use.", "build");
  q.expedition = { key: "plan", step: 2, count: 4 };
  q.criteria = [{ id: "deliver", description: q.request!.split("\n")[0], met: false }];
  assert.deepEqual(recommendPair(w, q), { pair: "blueprint", reason: "feature" });
  q.questType = "fix";
  assert.deepEqual(recommendPair(w, q), { pair: "regression", reason: "bug" });
  q.questType = "write";
  q.criteria[0].description = "手順書を実際の動作に合わせ、失敗時の対処を記す。";
  assert.equal(recommendPair(w, q)?.pair, "launch");
});
