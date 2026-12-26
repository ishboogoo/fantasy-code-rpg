import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { battle } from "../src/battle.ts";
import { Store } from "../src/store.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

function guild(practice: boolean): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-practice-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  if (practice) w.practice = true;
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 2, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "Fix typo", kind: "goblin", level: 2, description: "Fix typo", status: "lurking", approved: true, budget: { gold: 1, maxTurns: 6 },
    criteria: [{ id: "works", description: "it works", met: false, check: "node -e \"process.exit(1)\"" }] });
  store.save(w);
  return { dir, store };
}

function run(dir: string, ...args: string[]): { ok: boolean; out: string } {
  try { return { ok: true, out: execFileSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: "utf8", stdio: "pipe" }) }; } catch (e) {
    const x = e as { stdout?: string; stderr?: string };
    return { ok: false, out: `${x.stdout ?? ""}${x.stderr ?? ""}` };
  }
}

test("typed boss commands are refused in a real guild and work in the practice guild", () => {
  const real = guild(false), show = guild(true);
  const before = JSON.stringify(real.store.load().enemies);
  for (const cmd of ["reinforce", "evolve", "heal-boss", "enrage"]) {
    const no = run(real.dir, cmd, "q1");
    assert.equal(no.ok, false, cmd);
    assert.match(no.out, /practice guild/, cmd);
    assert.equal(run(show.dir, cmd, "q1").ok, true, cmd);
  }
  assert.equal(JSON.stringify(real.store.load().enemies), before);
  assert.equal(show.store.load().enemies[0]?.stage, 1);
});

test("a real guild's boss still powers up by itself when a hero's turn goes wrong", async () => {
  const { dir, store } = guild(false);
  const w = store.load();
  w.party[0].adapter = "shell";
  w.party[0].adapterConfig = { command: "exit 3" };
  await battle({ world: w, store, enemyId: "q1", partyIds: ["aria"], judge: { kind: "auto" }, cwd: dir, isolate: false });
  const types = readFileSync(store.eventsFile, "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { type: string }).type);
  assert.ok(types.includes("enrage"), `the fight itself changed the boss: ${[...new Set(types)].join(", ")}`);
});
