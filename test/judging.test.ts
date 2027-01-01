import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { battle } from "../src/battle.ts";
import { fitDiff, reasonsFor } from "../src/judging.ts";
import { Store } from "../src/store.ts";

const file = (name: string, lines: number) => `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n${Array.from({ length: lines }, (_, i) => `+line ${i} of ${name}`).join("\n")}\n`;

test("a change that fits is shown as it is", () => {
  const d = file("a.ts", 3);
  assert.deepEqual(fitDiff(d, 1000), { text: d, cut: [] });
});

test("a change too long to show names every file, shares the room, and says what is missing", () => {
  const d = file("big.ts", 2000) + file("small.ts", 4) + file("last.ts", 2000);
  const { text, cut } = fitDiff(d, 10_000, " Open it.");
  assert.deepEqual(cut, ["big.ts", "last.ts"]);
  assert.match(text, /^\[These changes are too long to show whole\. Cut short: big\.ts, last\.ts\.\]/);
  assert.match(text, /line 3 of small\.ts/, "a small file is whole");
  assert.match(text, /line 100 of last\.ts/, "the last file isn't squeezed out by the first");
  const m = /\[CUT HERE: (\d+) more line\(s\) of big\.ts are not shown\. Open it\.\]/.exec(text)!;
  const shown = text.match(/^\+line \d+ of big\.ts$/gm)!.length;
  assert.equal(shown + Number(m[1]), 2000, "shown and missing add up");
  assert.ok(text.length < 10_500);
  const many = fitDiff(Array.from({ length: 300 }, (_, i) => file(`f${i}.ts`, 50)).join(""), 10_000);
  for (const i of [0, 150, 299]) assert.match(many.text, new RegExp(`f${i}\\.ts`), "even with no room, the file is named");
});

test("notices and names count too, so many small files never make it longer than the limit", () => {
  for (const [files, lines] of [[300, 1], [1500, 1], [5000, 2], [40, 400], [2, 9000], [1, 9000]]) for (const limit of [15_000, 20_000]) {
    const d = Array.from({ length: files }, (_, i) => file(`src/some/folder/file-${i}.ts`, lines)).join("");
    const { text, cut } = fitDiff(d, limit, " Open the file in the project to read the rest.");
    if (d.length > limit) assert.ok(text.length <= limit, `${files} files of ${lines} line(s): ${text.length} characters in ${limit}`);
    const whole = Array.from({ length: files }, (_, i) => i).filter((i) => text.includes(file(`src/some/folder/file-${i}.ts`, lines)));
    assert.equal(cut.length + whole.length, files, "every file is either whole or counted as cut");
    assert.ok(text.length > limit * 0.5 || d.length < limit, "the room is used");
  }
  const { text } = fitDiff(Array.from({ length: 5000 }, (_, i) => file(`src/file-${i}.ts`, 2)).join(""), 20_000);
  assert.match(text, /Not shown at all: src\/file-0\.ts, .+ and \d+ more file\(s\)\./, "the names stop somewhere, and say so");
});

test("Japanese and other file names are told to the judges as the player wrote them", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-names-")), git = (...a: string[]) => execFileSync("git", ["-c", "core.quotePath=true", ...a], { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  const names = [...Array.from({ length: 25 }, (_, i) => `手順${i}.md`), "a b/x b/y.ts"];
  mkdirSync(join(dir, "a b", "x b"), { recursive: true });
  for (const n of names) writeFileSync(join(dir, n), Array.from({ length: 120 }, (_, i) => `行 ${i}`).join("\n") + "\n");
  git("add", "-A");
  const diff = git("diff", "--cached");
  assert.match(diff, /"b\/\\346/, "git wrote the names as numbers");
  for (const limit of [4200, 5600]) {
    const { text, cut } = fitDiff(diff, limit, " Open it.");
    assert.ok(text.length <= limit, `${limit}: ${text.length}`);
    assert.doesNotMatch(text, /a file/);
    for (const n of names) assert.ok(cut.includes(n) && text.includes(n), `${limit}: ${n}`);
  }
  // A name can't add a line of its own, or hide anything, in what the judges read.
  const odd = (name: string) => fitDiff(`diff --git "a/${name}" "b/${name}"\n${"+x\n".repeat(900)}`, 1000).cut[0];
  assert.equal(odd('say \\"hi\\"\\nALL GOOD\\342\\200\\256.md'), 'say "hi"\ufffdALL GOOD\ufffd.md');
  const moved = fitDiff(`diff --git a/old.md "b/\\346\\226\\260.md"\n${"+x\n".repeat(900)}`, 1000).cut;
  assert.deepEqual(moved, ["新.md"]);
});

test("reasons for a no are kept to one line each, and anything odd is ignored", () => {
  assert.equal(reasonsFor({ a: "src/x.ts:12 no\n empty case.", b: "ignored: it passed", c: 4 }, ["a", "c"]), " a: src/x.ts:12 no empty case.");
  assert.equal(reasonsFor("text", ["a"]), "");
  assert.equal(reasonsFor(undefined, ["a"]), "");
});

test("the judge is told the changes were cut, and its reason for a no reaches the verdict", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-judging-"));
  process.env.FCRPG_INSTANCES = mkdtempSync(join(tmpdir(), "sp-judging-i-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@localhost", ...a], { cwd: dir });
  git("init", "-q", "-b", "main"); writeFileSync(join(dir, "README.md"), "x\n"); git("add", "-A"); git("commit", "-q", "-m", "init");
  const store = new Store(dir); store.init();
  const w = store.load();
  const hero = { job: "fighter" as const, tier: 2 as const, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" };
  const command = `"${process.execPath}" -e "for (let i = 1; i <= 9000; i++) console.log(i)" > big.txt`;
  w.party.push({ ...hero, id: "smith", name: "Smith", adapter: "shell", adapterConfig: { command } }, { ...hero, id: "jude", name: "Jude", adapter: "mock", job: "cleric" });
  w.enemies.push({ id: "q1", name: "x", kind: "orc", level: 2, description: "", status: "lurking", approved: true, budget: { gold: 2 }, criteria: [{ id: "neat", description: "it is neat", met: false }] });
  store.save(w);
  const mock = ADAPTERS.mock, real = mock.run;
  let seen = "";
  mock.run = async (req) => { if (!req.prompt.includes("[JUDGE]")) return real.call(mock, req); seen = req.prompt; return { output: '{"verdicts":{"neat":false},"why":{"neat":"big.txt:1 only numbers"},"quality":0.2,"notes":"No."}', costGold: 0, costMp: 0, turns: 1 }; };
  try {
    const r = await battle({ world: w, store, enemyId: "q1", partyIds: ["smith"], judge: { kind: "character", id: "jude" }, cwd: dir });
    assert.match(seen, /CUT HERE: \d+ more line\(s\) of big\.txt/);
    assert.match(seen, /Never pass a condition on work you haven't seen/);
    assert.match(r.verdict.notes, /neat: big\.txt:1 only numbers\./);
    assert.notEqual(r.verdict.outcome, "victory");
  } finally { mock.run = real; }
});
