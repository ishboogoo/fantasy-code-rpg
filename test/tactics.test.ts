import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deriveAffinities, scanRepo, telegraphFor } from "../src/affinities.ts";
import { eligibleCombos, scoreContractStrike, scoreAdversarialCleanse, comboPrompt } from "../src/combos.ts";
import { detectSmells, locBudget } from "../src/status.ts";
import { chargeOverdrive, canSpendOverdrive, councilPincerParty, overdriveOf, spendOverdrive } from "../src/overdrive.ts";
import { equip, maybeDropRelic, ensureInventory, accessoryPrompt } from "../src/gear.ts";
import { enforceLocks, lockFiles } from "../src/tactics.ts";
import { CheckpointBook } from "../src/commands.ts";
import type { Character, Enemy, World } from "../src/types.ts";

const hero = (id: string, job: Character["job"], adapter: Character["adapter"] = "mock"): Character => ({
  id, name: id, adapter, job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
});

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-tac-"));
  mkdirSync(join(dir, "src")); mkdirSync(join(dir, "test"));
  writeFileSync(join(dir, "tsconfig.json"), "{}\n");
  writeFileSync(join(dir, "src", "login.ts"), "export interface Login { email: string }\nexport type Id = string;\n");
  writeFileSync(join(dir, "src", "app.ts"), "import { login } from './login.ts';\n");
  writeFileSync(join(dir, "src", "session.ts"), "import { login } from './login.ts';\n");
  writeFileSync(join(dir, "src", "http.ts"), "import { login } from './login.ts';\n");
  writeFileSync(join(dir, "test", "login.test.ts"), "import { login } from '../src/login.ts';\nsetTimeout(() => {}, 1);\n");
  return dir;
}

test("affinities and telegraphs come from real repository signals", () => {
  const dir = project();
  const sig = scanRepo(dir);
  assert.ok(sig.tests >= 1);
  assert.ok(sig.types >= 2);
  assert.ok(sig.callers >= 3);
  const enemy: Enemy = { id: "q", name: "Login", kind: "lich", level: 3, description: "", status: "lurking", criteria: [{ id: "t", description: "tests", check: "true", met: false }], budget: {} };
  const aff = deriveAffinities(enemy, sig);
  const ids = aff.map((a) => a.id);
  assert.ok(ids.includes("weak-tests"));
  assert.ok(ids.includes("armor-coupling"));
  assert.ok(ids.includes("armor-types"));
  assert.ok(ids.includes("status-flaky"));
  const tel = telegraphFor(enemy, sig, ["src/login.ts"]);
  assert.ok(tel.callers >= 3);
  assert.ok(tel.tests >= 1);
});

test("combo registry pairs Mage+Fighter and Fighter+Cleric and scores contract discipline", () => {
  const party = [hero("mira", "mage", "codex"), hero("aria", "fighter", "claude-code"), hero("cass", "cleric", "gemini-cli")];
  const hits = eligibleCombos(party);
  assert.ok(hits.some((h) => h.combo.id === "contract-strike" && h.cross));
  assert.ok(hits.some((h) => h.combo.id === "adversarial-cleanse" && h.cross));
  assert.match(comboPrompt(hits.find((h) => h.combo.id === "contract-strike")!, party[0]), /failing acceptance tests/);
  assert.equal(scoreContractStrike(["test/contract.test.ts"], ["src/contract.ts"]).ok, true);
  assert.equal(scoreContractStrike(["test/contract.test.ts"], ["test/contract.test.ts"]).ok, false);
  // Cumulative battle files include the Mage's tests; scoring must use only the Fighter's turn.
  assert.equal(scoreContractStrike(["test/contract.test.ts"], ["src/contract.ts", "src/impl.ts"]).ok, true);
  assert.equal(scoreAdversarialCleanse(["test/edge.test.ts"], true).ok, true);
  assert.equal(scoreAdversarialCleanse(["src/x.ts"], true).ok, false);
});

test("code smells detect scope creep, tunnel vision, hallucinated APIs and over-engineering", () => {
  const smells = detectSmells({
    changed: ["src/a.ts", "README.md"], battlefield: ["src/**"], onField: (f) => f.startsWith("src/"),
    failStreak: { check: "npm test", n: 2, code: 1 },
    output: "error TS2304: Cannot find name 'Foo'.",
    loc: locBudget(1) * 3, files: 4, questLevel: 1,
  });
  const ids = smells.map((s) => s.id).sort();
  assert.deepEqual(ids, ["hallucinated-api", "over-engineered", "scope-creep", "tunnel-vision"]);
});

test("overdrive charges, gates on bosses, and picks distinct providers", () => {
  const world: World = { version: 1, party: [], enemies: [], treasury: { gold: 1, spent: 0 }, battles: [], overdrive: 0 };
  chargeOverdrive(world, 40);
  assert.equal(overdriveOf(world), 40);
  const boss: Enemy = { id: "d", name: "Dragon", kind: "dragon", level: 15, description: "", status: "lurking", criteria: [], budget: {} };
  assert.equal(canSpendOverdrive(world, boss), false);
  chargeOverdrive(world, 80);
  assert.equal(canSpendOverdrive(world, boss), true);
  assert.equal(spendOverdrive(world), true);
  assert.equal(overdriveOf(world), 0);
  const party = [hero("a", "fighter", "claude-code"), hero("b", "mage", "claude-code"), hero("c", "cleric", "codex"), hero("d", "thief", "gemini-cli")];
  const picked = councilPincerParty(party, 3);
  assert.equal(picked.length, 3);
  assert.equal(new Set(picked.map((c) => c.adapter)).size, 3);
});

test("gear equips into three slots and tough wins drop relics", () => {
  const world: World = { version: 1, party: [hero("aria", "fighter")], enemies: [], treasury: { gold: 1, spent: 0 }, battles: [] };
  ensureInventory(world);
  const item = equip(world, world.party[0], "acc-test-first");
  assert.equal(item.slot, "accessory");
  assert.equal(world.party[0].gear?.accessory, "acc-test-first");
  assert.match(accessoryPrompt(world, world.party[0]), /failing test/);
  const relic = maybeDropRelic(world, { id: "boss", name: "Lich", kind: "lich", level: 10, description: "", status: "lurking", criteria: [], budget: {} }, true);
  assert.ok(relic);
  assert.ok(world.inventory?.includes(relic!.item.id));
});

test("guard locks restore drifted files and checkpoints wait for a command", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-lock-"));
  writeFileSync(join(dir, "keep.ts"), "ok\n");
  const locks = lockFiles(dir, ["keep.ts"]);
  writeFileSync(join(dir, "keep.ts"), "changed\n");
  assert.deepEqual(enforceLocks(dir, locks), ["keep.ts"]);
  const book = new CheckpointBook(dir);
  const cp = book.create({ battle: "b", quest: "q", turn: 1, hero: "aria", sha: "abcd", commands: ["continue", "libra"], bench: [], lockable: [], statuses: [] });
  const waiting = book.wait(cp.id, 2000, 20);
  book.decide(cp.id, "libra");
  const done = await waiting;
  assert.equal(done.decision, "libra");
});
