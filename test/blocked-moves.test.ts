import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { battle, type BattleOptions } from "../src/battle.ts";
import { Store } from "../src/store.ts";
import type { Character } from "../src/types.ts";

process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-blocked-"));
const posix = process.platform !== "win32";
const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

/** Anna and Bo each do some work. The hero named in `tries` also asks the live Gatekeeper for something no rank may do. */
function setup(tries: "anna" | "bo") {
  const dir = mkdtempSync(join(tmpdir(), "sp-blocked-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir });
  git("init", "-q", "-b", "main"); writeFileSync(join(dir, "README.md"), "x\n"); git("add", "-A"); git("commit", "-q", "-m", "init");
  const store = new Store(dir); store.init();
  const w = store.load(); w.treasury.gold = 10; w.overdrive = 100;
  const move = JSON.stringify({ tool_name: "Edit", tool_input: { file_path: ".fcrpg/world.json" } });
  const hero = (id: string, work: string): Character => ({ id, name: id[0].toUpperCase() + id.slice(1), adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "",
    adapterConfig: { command: work + (id === tries ? `; echo '${move}' | FCRPG_CHARACTER=${id} FCRPG_HOME='${store.root}' FCRPG_QUEST=q1 '${process.execPath}' '${CLI}' gate --cli claude` : "") } });
  // Anna's work passes every check, so hers is the approach that gets chosen.
  w.party.push(hero("anna", "echo a > a.txt; echo b > b.txt"), hero("bo", "echo b > b.txt"));
  w.enemies.push({ id: "q1", name: "x", kind: "dragon", questType: "build", level: 8, description: "", status: "lurking", approved: true, budget: { gold: 2 },
    criteria: [{ id: "a", description: "a", check: "test -f a.txt", met: false }, { id: "b", description: "b", check: "test -f b.txt", met: false }],
    parts: [{ id: "p1", name: "One", criteria: ["a"], hero: "anna" }, { id: "p2", name: "Two", criteria: ["b"], hero: "bo" }] });
  store.save(w);
  const fight = (o: Partial<BattleOptions>) => battle({ world: w, store, enemyId: "q1", partyIds: ["anna", "bo"], judge: { kind: "tests" }, cwd: dir, ...o });
  const failures = (id: string) => w.party.find((c) => c.id === id)!.records.fighter?.failures ?? 0;
  return { dir, store, w, fight, failures };
}

const KINDS: Array<[string, Partial<BattleOptions>]> = [["a relay", {}], ["a siege", { formation: "siege" }], ["a pincer", { formation: "pincer" }], ["a council fight", { overdrive: true }]];

for (const [name, how] of KINDS) {
  test(`${name}: a blocked move costs trust and the work isn't kept`, { skip: !posix }, async () => {
    // Bo's approach is never the chosen one in a pincer or a council fight, and Bo still answers for it.
    const { dir, store, fight, failures } = setup("bo");
    const r = await fight(how);
    assert.equal(store.violationCount("bo"), 1);
    assert.equal(r.verdict.outcome, "critical");
    assert.match(r.verdict.notes, /Bo was stopped by the Gatekeeper/);
    assert.equal(r.review, "undone");
    assert.equal(failures("bo"), 3, "the full mark of a critical failure");
    assert.equal(existsSync(join(dir, "a.txt")), false);
    assert.equal(execFileSync("git", ["branch"], { cwd: dir, encoding: "utf8" }).trim(), "* main", "every copy is gone");
  });
}

test("without a blocked move, the approach that wasn't chosen still costs its hero nothing", { skip: !posix }, async () => {
  for (const how of [{ formation: "pincer" }, { overdrive: true }] as Array<Partial<BattleOptions>>) {
    const { w, fight, failures } = setup("bo");
    w.party[1].adapterConfig!.command = "echo b > b.txt";
    const r = await fight(how);
    assert.equal(r.verdict.outcome, "victory");
    assert.equal(failures("bo"), 0);
  }
});

test("a chosen approach with a blocked move isn't kept either, and the other hero isn't blamed", { skip: !posix }, async () => {
  const { fight, failures } = setup("anna");
  const r = await fight({ formation: "pincer" });
  assert.equal(r.verdict.outcome, "critical");
  assert.equal(failures("anna"), 3);
  assert.equal(failures("bo"), 0);
});
