import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Adapter, AdapterRequest } from "../src/adapters/adapter.ts";
import { mock } from "../src/adapters/mock.ts";
import { newCharacter } from "../src/roster.ts";
import { permissionsFor } from "../src/rules.ts";
import type { Specialty, Tier } from "../src/types.ts";

const routes: Record<Specialty, [string, string]> = {
  cartographer: ["src/input.ts", "src/output.ts"],
  mason: ["src/widget.ts", "src/widget.ts"],
  tracker: ["test/reproduce.test.ts", "test/replay.test.ts"],
  sentinel: ["test/limits.test.ts", "test/ordinary.test.ts"],
  herald: ["README.md", "docs/first-run.md"],
  navigator: ["docs/restore.md", "test/local-rollback.test.ts"],
};
function request(tier: Tier, tactic?: Specialty): AdapterRequest {
  const cwd = mkdtempSync(join(tmpdir(), "mock-tactic-")), home = join(cwd, ".fcrpg");
  mkdirSync(join(home, "chronicle"), { recursive: true });
  return { home, cwd, questId: "q1", tactic, prompt: "- [save] Save a draft", permissions: permissionsFor(tier),
    maxTurns: 6, goldLimit: 1, character: newCharacter("Aria", "mock", "fighter", { tier, adapterConfig: { pace: "1", skill: "1" } }) };
}
function actions(req: AdapterRequest) {
  const file = join(req.home!, "chronicle", "events.jsonl");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
}

test("a worker can borrow any practice approach within the worker's own rank", async () => {
  const plans = new Set<string>();
  for (const tactic of Object.keys(routes) as Specialty[]) {
    for (const tier of [0, 1, 2] as const) {
      const req = request(tier, tactic);
      const result = await mock.run(req);
      assert.match(result.output, /^Aria attacks!\nPractice plan \(unverified\): [^\n]+\nDONE: save$/);
      plans.add(result.output.split("\n")[1]);
      const moves = actions(req);
      assert.ok(moves.length >= 2 && moves.length <= 4);
      const [first, last] = routes[tactic];
      assert.ok(moves[0].target.endsWith(first));
      assert.ok(moves.at(-1).target.endsWith(tier === 0 && tactic === "mason" ? "test/widget.test.ts" : last));
      for (const a of moves) {
        assert.equal(a.type, "action"); assert.equal(a.hero, "aria"); assert.equal(a.quest, "q1"); assert.equal(a.allowed, true);
        assert.ok(a.move === "SCAN" || (a.move === "FORGE" && tier >= 1) || (a.move === "TRIAL" && tier >= 2));
      }
      if (tier && (tactic === "mason" || tactic === "herald")) assert.equal(moves.at(-1).move, "FORGE");
      if (tier === 2 && last.endsWith(".test.ts")) assert.equal(moves.at(-1).move, "TRIAL");
      // Only the ordinary worker fixture can touch the practice project.
      assert.deepEqual(readdirSync(req.cwd).sort(), tier ? [".fcrpg", "src"] : [".fcrpg"]);
      if (tier) assert.deepEqual(readdirSync(join(req.cwd, "src")), ["mock-fighter.ts"]);
    }
  }
  assert.equal(plans.size, 6);
});

test("approaches preserve seeded claims and costs and are never proof", async () => {
  // Isolate the mock's call counter so both runs receive the same seed.
  const fresh = async (tag: string): Promise<Adapter> => (await import(new URL(`../src/adapters/mock.ts?${tag}`, import.meta.url).href)).mock;
  const ordinary = await fresh("plain"), borrowed = await fresh("borrowed");
  for (const tactic of Object.keys(routes) as Specialty[]) {
    const base = request(0), selected = request(0, tactic);
    base.character.adapterConfig!.skill = selected.character.adapterConfig!.skill = "0.75";
    base.prompt = selected.prompt = "- [a] First\n- [b] Second\n- [c] Third\nRespond on a line: ACK: abcdef12-1 next";
    const a = await ordinary.run(base), b = await borrowed.run(selected);
    assert.doesNotMatch(a.output, /Practice plan/);
    assert.equal(b.output.replace(/^Practice plan .*\n/m, ""), a.output);
    assert.deepEqual([b.costGold, b.costMp, b.turns, b.violation], [a.costGold, a.costMp, a.turns, a.violation]);
    assert.equal(actions(selected).length, actions(base).length);
  }
  const desk = request(0, "sentinel");
  const review = await mock.run({ ...desk, prompt: "[JUDGE]\n* a: saved\nPractice plan (unverified): Check the limits.", desk: true });
  assert.deepEqual(JSON.parse(review.output).verdicts, { a: false });
  assert.deepEqual(actions(desk), []);
});

test("a newly recruited novice can show a tactic without a configured animation pace", async () => {
  const req = request(0, "navigator");
  req.character.adapterConfig = { skill: "1" };
  await mock.run(req);
  assert.equal(actions(req).length, 4);
  assert.ok(actions(req).every(a => a.move === "SCAN"));
  assert.deepEqual(readdirSync(req.cwd), [".fcrpg"]);
});
