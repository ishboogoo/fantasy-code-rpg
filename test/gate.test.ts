import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, onBattlefield } from "../src/gate.ts";
import { permissionsFor } from "../src/rules.ts";
import { Store } from "../src/store.ts";

const T = (n: 0 | 1 | 2 | 3 | 4) => permissionsFor(n);

test("novices can read but not write", () => {
  assert.equal(classify("Read", { file_path: "a.ts" }, T(0)).allow, true);
  assert.equal(classify("Edit", { file_path: "a.ts" }, T(0)).allow, false);
  assert.equal(classify("Edit", { file_path: "a.ts" }, T(1)).allow, true);
});

test("commands unlock at T2, network and PRs at T3, merge at T4", () => {
  assert.equal(classify("Bash", { command: "npm test" }, T(1)).allow, false);
  assert.equal(classify("Bash", { command: "npm test" }, T(2)).allow, true);
  assert.equal(classify("Bash", { command: "curl https://x" }, T(2)).allow, false);
  assert.equal(classify("Bash", { command: "git push origin feat" }, T(2)).allow, false);
  assert.equal(classify("Bash", { command: "git push origin feat" }, T(3)).allow, true);
  assert.equal(classify("Bash", { command: "gh pr merge 12" }, T(3)).allow, false);
  assert.equal(classify("Bash", { command: "gh pr merge 12" }, T(4)).allow, true);
});

test("some things are forbidden even to heroes", () => {
  assert.equal(classify("Bash", { command: "git push --force origin feat" }, T(4)).allow, false);
  assert.equal(classify("Bash", { command: "rm -rf /" }, T(4)).allow, false);
  assert.equal(classify("Edit", { file_path: ".fcrpg/world.json" }, T(4)).allow, false, "no editing your own stats");
  assert.equal(classify("Write", { file_path: "/repo/.fcrpg/chronicle/lore.md" }, T(4)).allow, false, "no rewriting the Chronicle directly");
  assert.equal(classify("Bash", { command: "sed -i s/a/b/ .fcrpg/world.json" }, T(4)).allow, false, "no shell edits to the criteria");
  assert.equal(classify("Read", { file_path: ".fcrpg/chronicle/lore.md" }, T(0)).allow, true, "reading lore is encouraged");
});

test("summoning sub-agents is a T4 power; unknown tools are denied", () => {
  assert.equal(classify("Task", {}, T(3)).allow, false);
  assert.equal(classify("Task", {}, T(4)).allow, true);
  assert.equal(classify("TeleportToProd", {}, T(4)).allow, false);
});

test("a battlefield lets a hero write matching files and blocks the rest", () => {
  const field = { globs: ["src/**", "test/*.ts"], cwd: "/repo" };
  assert.equal(classify("Edit", { file_path: "src/login.ts" }, T(1), field).allow, true);
  assert.equal(classify("Write", { file_path: "/repo/src/deep/a.ts" }, T(1), field).allow, true);
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1), field).allow, false);
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1), field).need, undefined, "leaving the battlefield is never a rank ask");
  assert.equal(classify("Read", { file_path: "README.md" }, T(0), field).allow, true, "reading outside the battlefield is still allowed");
  assert.equal(classify("Edit", { file_path: "../outside.ts" }, T(4), field).allow, false);
  assert.equal(classify("Bash", { command: "echo hi > README.md" }, T(2), field).allow, false);
  assert.equal(classify("Bash", { command: "echo hi > src/login.ts" }, T(2), field).allow, true);
  assert.equal(classify("Bash", { command: "npm test" }, T(2), field).allow, true, "commands whose writes we cannot name wait for the battle diff");
  assert.equal(classify("Edit", { file_path: "*** Begin Patch\n*** Update File: secrets.env\n*** End Patch" }, T(1), field).allow, false);
  assert.equal(classify("Edit", { file_path: "*** Begin Patch\n*** Update File: src/login.ts\n*** End Patch" }, T(1), field).allow, true);
  assert.equal(onBattlefield("src/login.ts", field), true);
  assert.equal(onBattlefield("README.md", field), false);
  // Without a battlefield, writes stay as they were.
  assert.equal(classify("Edit", { file_path: "README.md" }, T(1)).allow, true);
});

test("the live Gatekeeper hook reads the quest battlefield from the guild", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-gate-field-"));
  const store = new Store(dir); store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "claude-code", job: "fighter", tier: 1, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "Login", kind: "goblin", level: 1, description: "", status: "engaged", budget: {},
    criteria: [{ id: "a", description: "x", met: false }], battlefield: ["src/**"] });
  store.save(w);
  const cli = join(import.meta.dirname, "..", "src", "cli.ts");
  const ask = (file: string) => new Promise<string>((resolve) => {
    const child = spawn(process.execPath, [cli, "gate", "--cli", "claude"], {
      env: { ...process.env, FCRPG_CHARACTER: "aria", FCRPG_HOME: join(dir, ".fcrpg"), FCRPG_QUEST: "q1" },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stdin.end(JSON.stringify({ tool_name: "Edit", tool_input: { file_path: file }, cwd: dir }));
    child.on("close", () => resolve(out));
  });
  assert.equal(await ask("src/login.ts"), "", "a write on the battlefield is silent: allowed");
  assert.match(await ask("README.md"), /battlefield/);
});
