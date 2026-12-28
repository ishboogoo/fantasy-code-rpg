import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "chk-inst-"));
// Git's default quotes names outside ASCII. Some computers turn that off, so turn it on for this check.
process.env.GIT_CONFIG_COUNT = "1"; process.env.GIT_CONFIG_KEY_0 = "core.quotePath"; process.env.GIT_CONFIG_VALUE_0 = "true";
const { Store } = await import("../src/store.ts");
const { battle } = await import("../src/battle.ts");
const { Council } = await import("../src/council.ts");
const ok = 'node -e "process.exit(0)"';
const git = (dir, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir, encoding: "utf8" });
function setup(files, writes, battlefield) {
  const dir = mkdtempSync(join(tmpdir(), "chk-repo-"));
  git(dir, "init", "-q");
  mkdirSync(join(dir, "src"));
  for (const [f, text] of Object.entries({ "README.md": "hello\n", ...files })) writeFileSync(join(dir, f), text);
  git(dir, "add", "-A"); git(dir, "commit", "-q", "-m", "init");
  const store = new Store(dir); store.init(); const world = store.load(); world.treasury.gold = 10;
  // The hero is a small script, kept outside the project, that writes the files named here.
  const script = join(mkdtempSync(join(tmpdir(), "chk-hero-")), "hero.cjs");
  writeFileSync(script, `const fs=require("fs");for(const f of ${JSON.stringify(writes)})fs.writeFileSync(f,"changed by the hero\\n");`);
  world.party.push({ id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { command: `node "${script}"` } });
  world.enemies.push({ id: "q1", name: "Quest", kind: "slime", questType: "fix", level: 1, description: "", status: "lurking", battlefield,
    criteria: [{ id: "c", description: "done", check: ok, met: false }], budget: { gold: 1 } });
  const go = (inPlace) => battle({ world, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "tests" }, cwd: dir, council: new Council(store.chronicleDir), isolate: inPlace ? false : undefined });
  return { dir, go };
}
const outcome = async (s, inPlace) => (await s.go(inPlace)).verdict;
test("core: a Japanese file name inside the battlefield is fine", async () => {
  const v = await outcome(setup({ "src/日本語.ts": "a\n" }, ["src/日本語.ts"], ["src/**"])); assert.equal(v.outcome, "victory", v.notes);
});
test("core: in place, the game's own records don't count", async () => {
  const s = setup({}, ["out.txt"], ["out.txt"]); const v = await outcome(s, true); assert.equal(v.outcome, "victory", v.notes); assert.ok(existsSync(join(s.dir, "out.txt")));
});
test("core: in place, work already in the folder doesn't count", async () => {
  const s = setup({ ".gitignore": ".fcrpg/\n" }, ["out.txt"], ["out.txt"]); writeFileSync(join(s.dir, "README.md"), "my own change\n"); writeFileSync(join(s.dir, "notes.txt"), "mine\n");
  const v = await outcome(s, true); assert.equal(v.outcome, "victory", v.notes);
});
test("core: a real change outside the list still fails", async () => {
  for (const inPlace of [false, true]) { const v = await outcome(setup({ ".gitignore": ".fcrpg/\n" }, ["README.md"], ["out.txt"]), inPlace); assert.equal(v.outcome, "critical", `in place: ${inPlace}`); }
});
test("edge: in place, a Japanese file name works too", async () => {
  const v = await outcome(setup({ ".gitignore": ".fcrpg/\n", "src/日本語.ts": "a\n" }, ["src/日本語.ts"], ["src/**"]), true); assert.equal(v.outcome, "victory", v.notes);
});
test("edge: the hero changing a file you had already changed still counts", async () => {
  const s = setup({ ".gitignore": ".fcrpg/\n" }, ["README.md"], ["out.txt"]); writeFileSync(join(s.dir, "README.md"), "my own change\n");
  assert.equal((await outcome(s, true)).outcome, "critical");
});
