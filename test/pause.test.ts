import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { Store } from "../src/store.ts";
import { battle } from "../src/battle.ts";
import { ADAPTERS } from "../src/adapters/index.ts";
import { AskBook } from "../src/asks.ts";
import { recordFor } from "../src/rules.ts";
import type { Character } from "../src/types.ts";

const cli = join(import.meta.dirname, "..", "src", "cli.ts");
const run = (dir: string, ...a: string[]) => execFileSync(process.execPath, [cli, ...a], { cwd: dir, encoding: "utf8" });

function guild(): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "sp-pause-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const hero = (id: string, tier: Character["tier"]): Character => ({
    id, name: id[0].toUpperCase() + id.slice(1), adapter: "claude-code", job: "fighter", tier, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
  });
  w.party.push(hero("knight", 2), { ...hero("aria", 1), adapter: "mock", adapterConfig: { skill: "1", seed: "pause" } });
  w.enemies.push({ id: "q1", name: "Slime", kind: "slime", level: 1, description: "", status: "lurking",
    criteria: [{ id: "ok", description: "passes", check: "true", met: false }], budget: { gold: 1 }, approved: true });
  store.save(w);
  return { dir, store };
}

function gate(dir: string, hero: string, event: Record<string, unknown>): Promise<string> {
  const child = spawn(process.execPath, [cli, "gate", "--cli", "claude"], {
    env: { ...process.env, FCRPG_CHARACTER: hero, FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify(event));
  return new Promise((res) => child.on("close", () => res(out)));
}

test("pause writes a flag, resume clears it, and both are idempotent enough to use", () => {
  const { dir, store } = guild();
  assert.match(run(dir, "pause"), /paused/);
  assert.equal(store.isPaused(), true);
  assert.equal(existsSync(store.pauseFile), true);
  assert.match(run(dir, "pause"), /paused/);
  assert.match(run(dir, "resume"), /LIFTED|ranks back/);
  assert.equal(new Store(dir).isPaused(), false);
  assert.match(run(dir, "resume"), /not paused/);
});

test("while paused the Gatekeeper treats a knight as a novice and does not ask", async () => {
  const { dir, store } = guild();
  store.pause();
  const write = await gate(dir, "knight", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  assert.match(write, /deny/);
  assert.match(write, /paused|Stop spell|Novice/);
  assert.equal(new AskBook(store.chronicleDir).all().length, 0, "pause never opens Wait mode");
  assert.equal(store.violationCount("knight"), 0, "being frozen is not a violation");
  const read = await gate(dir, "knight", { tool_name: "Read", tool_input: { file_path: "src/a.ts" } });
  assert.equal(read, "", "reads still pass while paused");
  store.resume();
  const after = gate(dir, "knight", { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
  // A T2 fighter may write, so the hook stays silent (allow).
  assert.equal(await after, "");
});

test("new battles refuse to start while paused, and start again after resume", async () => {
  const { dir, store } = guild();
  store.pause();
  const world = store.load();
  await assert.rejects(
    battle({ world, store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, isolate: false }),
    /paused/,
  );
  assert.throws(() => run(dir, "battle", "q1", "--party", "aria", "--judge", "tests"), /paused/);
  store.resume();
  const r = await battle({ world: store.load(), store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "tests" }, cwd: dir, isolate: false });
  assert.ok(["victory", "retreat", "defeat", "critical"].includes(r.verdict.outcome));
});

test("heroes stood down by a mid-battle pause share neither reward nor blame", async () => {
  const { dir, store } = guild();
  const w = store.load();
  w.party.push({
    id: "mira", name: "Mira", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
    adapterConfig: { skill: "1", seed: "pause-mira" },
  });
  store.save(w);
  const orig = ADAPTERS.mock.run;
  let turns = 0;
  ADAPTERS.mock.run = async (req) => {
    turns++;
    const r = await orig(req);
    if (turns === 1) store.pause();
    return r;
  };
  try {
    const world = store.load();
    const report = await battle({ world, store, enemyId: "q1", partyIds: ["aria", "mira"], judge: { kind: "tests" }, cwd: dir, isolate: false });
    assert.deepEqual(report.party.map((p) => p.characterId), ["aria"]);
    assert.equal(recordFor(world.party.find((c) => c.id === "mira")!).battles, 0, "the stood-down hero is not settled");
    assert.ok(recordFor(world.party.find((c) => c.id === "aria")!).battles >= 1);
  } finally {
    ADAPTERS.mock.run = orig;
  }
});

test("a paused hero may stop without being sent back to finish checks", async () => {
  const { dir, store } = guild();
  store.pause();
  const child = spawn(process.execPath, [cli, "stop-gate", "--cli", "claude"], {
    env: { ...process.env, FCRPG_CHARACTER: "knight", FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
  });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stdin.end(JSON.stringify({ cwd: dir }));
  await new Promise<void>((res) => child.on("close", () => res()));
  assert.equal(out.trim(), "{}");
});
