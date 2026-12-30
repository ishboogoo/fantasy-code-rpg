import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { fakeCli } from "./support/fake-cli.ts";
import { claudeCode, claudeError } from "../src/adapters/cli.ts";
import { permissionsFor } from "../src/rules.ts";
import { deskTurns, warRoom } from "../src/stages.ts";
import { Store } from "../src/store.ts";
import type { Character, Enemy } from "../src/types.ts";

test("Claude Code errors say what happened and what to do", () => {
  assert.match(claudeError("error_max_turns", undefined, 8), /ran out of turns \(8\)/);
  assert.match(claudeError("success", "Claude AI usage limit reached|1761300000", 8), /hit a Claude limit.*Wait a while/);
  assert.match(claudeError("error_during_execution", "", 8), /stopped with an error\. Try again/);
  assert.match(claudeError(undefined, "", 8), /reported an error/);
});

test("scouts and planners get more turns for bigger quests", () => {
  assert.equal(deskTurns({ level: 1 }), 9);
  assert.equal(deskTurns({ level: 5 }), 21);
  assert.equal(deskTurns({ level: 10 }), 30);
});

/** A fake `claude` that prints one JSON result, the way Claude Code's --output-format json does. */
function fakeClaude(t: TestContext, payload: Record<string, unknown>): string {
  return fakeCli(t, "claude", `console.log(JSON.stringify(${JSON.stringify(payload)}));`);
}

const scout = (): Character => ({
  id: "rook", name: "Rook", adapter: "claude-code", job: "thief", tier: 1, level: 3, xp: 0, totalXp: 0,
  records: {}, status: [], recruitedAt: "",
});

test("a cut-off Claude Code reply is an error even when is_error is missing", async (t) => {
  const dir = fakeClaude(t, {
    subtype: "error_max_turns",
    result: "I looked at login.ts and the empty-email path.\nVERDICT: proceed",
    num_turns: 9,
  });
  const r = await claudeCode.run({
    character: scout(), prompt: "scout", cwd: dir, permissions: permissionsFor(0),
    maxTurns: 9, goldLimit: 0.25, desk: true,
  });
  assert.match(r.error ?? "", /ran out of turns \(9\)/);
  assert.match(r.output, /VERDICT: proceed/, "the adapter still keeps the partial text for the battle scroll");
});

test("a finished Claude Code reply still becomes the scouting report", async (t) => {
  const dir = fakeClaude(t, {
    subtype: "success",
    is_error: false,
    result: "The empty-email path is in src/login.ts.\nVERDICT: proceed",
    num_turns: 3,
  });
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push(scout(), { ...scout(), id: "mira", name: "Mira", job: "mage" });
  const quest: Enemy = {
    id: "q1", name: "Login crashes on empty email", kind: "goblin", level: 1,
    description: "Login crashes when the email field is empty",
    criteria: [{ id: "fix", description: "empty email shows an error", met: false }],
    budget: {}, status: "lurking",
  };
  w.enemies.push(quest);
  const r = await warRoom(w, store, quest, dir);
  assert.equal(r.verdict, "proceed");
  assert.match(quest.scouting ?? "", /VERDICT: proceed/);
  assert.ok(quest.plan, "a finished scout is followed by a plan");
});

test("the War Room does not keep a cut-off reply as the scouting report", async (t) => {
  const dir = fakeClaude(t, {
    subtype: "error_max_turns",
    result: "I looked at login.ts and the empty-email path.\nVERDICT: proceed",
    num_turns: 9,
  });
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push(scout());
  const quest: Enemy = {
    id: "q1", name: "Login crashes on empty email", kind: "goblin", level: 1,
    description: "Login crashes when the email field is empty",
    criteria: [{ id: "fix", description: "empty email shows an error", met: false }],
    budget: {}, status: "lurking",
  };
  w.enemies.push(quest);
  await assert.rejects(() => warRoom(w, store, quest, dir), /Rook couldn't answer:.*ran out of turns \(9\)/);
  assert.equal(quest.scouting, undefined, "partial text must not become the scouting report");
  assert.equal(quest.plan, undefined, "planning must not start from a cut-off scout");
  assert.doesNotMatch(store.scroll("q1"), /VERDICT: proceed/);
});
