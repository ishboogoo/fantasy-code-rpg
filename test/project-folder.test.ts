import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { battle } from "../src/battle.ts";
import { changes, changesText, createInstance, keep, rollback, savePoint, workFolder } from "../src/instance.ts";
import { filesSince } from "../src/tactics.ts";
import { Store } from "../src/store.ts";

// A guild can live in one folder of a bigger git project ("apps/shop"): checks and heroes belong in that folder.
const FIX = "echo 'exports.add = (a, b) => a + b;' > sum.cjs";
function guild(commands: string[], battlefield?: string[]) {
  const root = mkdtempSync(join(tmpdir(), "sp-folder-")), shop = join(root, "apps", "shop");
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-folder-i-"));
  mkdirSync(shop, { recursive: true }); mkdirSync(join(root, "lib"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main"); git("config", "user.name", "t"); git("config", "user.email", "t@localhost");
  writeFileSync(join(shop, "sum.cjs"), "exports.add = (a, b) => a - b;\n");
  writeFileSync(join(shop, "check.cjs"), "if (require('./sum.cjs').add(2, 2) !== 4) process.exit(1);\n");
  writeFileSync(join(root, "lib", "shared.txt"), "shared\n");
  git("add", "-A"); git("commit", "-q", "-m", "x");
  const store = new Store(shop); store.init();
  const w = store.load();
  commands.forEach((command, i) => w.party.push({ id: `h${i}`, name: `Hero ${i}`, adapter: "shell", adapterConfig: { command }, job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" }));
  w.enemies.push({ id: "q1", name: "x", kind: "orc", level: 2, description: "", status: "lurking", approved: true, budget: { gold: 2 }, ...(battlefield ? { battlefield } : {}),
    criteria: [{ id: "works", description: "works", met: false, check: `"${process.execPath}" check.cjs` }] });
  store.save(w);
  const fight = (formation?: "pincer") => battle({ world: w, store, enemyId: "q1", partyIds: commands.map((_, i) => `h${i}`), judge: { kind: "tests" }, cwd: shop, ...(formation ? { formation } : {}) });
  return { root, shop, git, fight };
}
const sh = { skip: process.platform === "win32" };

test("a quest in one folder of a bigger project is fought, checked and kept in that folder", sh, async () => {
  const g = guild([FIX], ["sum.cjs"]);
  const r = await g.fight();
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.equal(r.instance!.folder, "apps/shop");
  assert.deepEqual((await changes(r.instance!)).files, ["sum.cjs"], "named as the project's own quests name them");
  assert.match(await changesText(r.instance!), /^diff --git a\/sum\.cjs b\/sum\.cjs/);
  await keep(g.shop, r.instance!);
  assert.match(readFileSync(join(g.shop, "sum.cjs"), "utf8"), /a \+ b/);
  assert.equal(existsSync(join(g.root, "sum.cjs")), false, "nothing lands at the top");
});

test("work beside the project's folder is seen, and never counts as the project's own", sh, async () => {
  const g = guild([`${FIX}; echo changed > ../../lib/shared.txt`], ["**"]);
  const r = await g.fight();
  assert.notEqual(r.verdict.outcome, "victory", "it's outside the battlefield, whatever the battlefield is");
  assert.match(readFileSync(join(g.root, "lib", "shared.txt"), "utf8"), /^shared$/m);

  const inst = await createInstance(g.shop, "b-stray");
  writeFileSync(join(workFolder(inst), "sum.cjs"), "1"); writeFileSync(join(inst.path, "lib", "shared.txt"), "2");
  await savePoint(inst, "turn");
  assert.deepEqual((await changes(inst)).files.sort(), ["../../lib/shared.txt", "sum.cjs"]);
  assert.deepEqual((await filesSince(workFolder(inst), inst.base)).sort(), ["../../lib/shared.txt", "sum.cjs"]);
  assert.match(await changesText(inst), /lib\/shared\.txt/, "the judges see it too");
});

test("a new test in that folder is tried there on the old code too", sh, async () => {
  const test = (body: string) => `${FIX}; mkdir -p test; echo "${body}" > test/sum.test.cjs`;
  for (const [body, notices] of [["if (require('../sum.cjs').add(2, 2) !== 4) process.exit(1);", true], ["require('../sum.cjs');", false]] as const) {
    const g = guild([test(body)]);
    writeFileSync(join(g.shop, "check.cjs"), "const f = require('path').resolve('test/sum.test.cjs'); if (!require('fs').existsSync(f)) process.exit(1); require(f);\n");
    g.git("commit", "-qam", "run the test");
    const r = await g.fight();
    assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
    if (notices) assert.doesNotMatch(r.verdict.notes, /old code/); else assert.match(r.verdict.notes, /also pass on the old code with the new or changed tests \(test\/sum\.test\.cjs\)/);
  }
});

test("a Pincer compares both approaches in that folder", sh, async () => {
  const g = guild(["echo nothing > note.txt", FIX]);
  const r = await g.fight("pincer");
  assert.equal(r.verdict.outcome, "victory", r.verdict.notes);
  assert.deepEqual((await changes(r.instance!)).files, ["sum.cjs"]);
});

test("a folder with nothing committed yet still works, and at the top nothing changes", async () => {
  const g = guild([]);
  const fresh = join(g.root, "apps", "new"); mkdirSync(fresh);
  const inst = await createInstance(fresh, "b-new");
  writeFileSync(join(workFolder(inst), "a.txt"), "1");
  assert.ok(await savePoint(inst, "turn"));
  assert.deepEqual((await changes(inst)).files, ["a.txt"]);
  await rollback(inst);
  assert.equal(existsSync(workFolder(inst)), true, "still there to work in");
  const top = await createInstance(g.root, "b-top");
  assert.equal(top.folder, undefined);
  assert.equal(workFolder(top), top.path);
});
