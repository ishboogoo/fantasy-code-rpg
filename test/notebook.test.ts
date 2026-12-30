import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notebookPages, noteName, plainWords, writeNotebook } from "../src/notebook.ts";
import { startPlay } from "../src/play.ts";
import { findSpell, makeSpell, spellTrial, teach } from "../src/spells.ts";
import { Store } from "../src/store.ts";
import type { BattleReport, Character, Enemy } from "../src/types.ts";

function guild(): Store {
  const s = new Store(mkdtempSync(join(tmpdir(), "fcrpg-notebook-"))); s.init();
  const w = s.load(), aria: Character = { id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", skills: ["Reads the error first"] };
  const quest = (id: string, name: string, more: Partial<Enemy> = {}): Enemy => ({ id, name, kind: "goblin", level: 1, description: `About ${name}`, criteria: [{ id: "c", description: "it works", check: "true", met: true }], budget: {}, status: "lurking", ...more });
  makeSpell(s.root, { title: "", plain: "mine", body: "Only one file at a time, please.", changes: "Shorter" }, "feather-step");
  teach(s.root, aria, "feather-step");
  w.party.push(aria);
  w.enemies.push(quest("q1", "Login: crashes on empty?"), quest("q2", "login  crashes on empty"), quest("q3", "CON"), quest("q4", "![x](https://example.com/spy.png)", { description: "[[Guild]] <script>x</script> <% code %> `= dv` #tag" }));
  w.battles.push({ id: "b1", enemyId: "q1", at: "2027-01-02T00:00:00Z", review: "kept", party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1, verdict: { outcome: "victory", correctness: 1, notes: "", judgedBy: [] }, xpAwarded: {}, promotions: [], curses: [], ...spellTrial(s.root, w.enemies[0], [aria]) } as unknown as BattleReport);
  s.save(w);
  s.addLore("Empty input reaches the server (lesson from q1, written by Aria)");
  s.addLore("House rule: ask first (from you, after undoing q2)");
  s.writeScroll("q1", "Aria", "Looked at ![pic](http://example.com/a.png)");
  return s;
}

test("notes link lessons, quests, heroes and spells to each other", () => {
  const p = notebookPages(guild());
  assert.match(p.get("Lessons.md")!, /- Empty input reaches the server \(From \[\[Quests\/Login crashes on empty\|Login crashes on empty\]\]\)/);
  const q = p.get("Quests/Login crashes on empty.md")!;
  assert.match(q, /\[\[Heroes\/Aria\|Aria\]\] \(won\)/); assert.match(q, /\[\[Spells\/Feather Step\|Feather Step\]\]/); assert.match(q, /Empty input reaches the server/); assert.match(q, /- \[x\] it works/);
  assert.match(p.get("Heroes/Aria.md")!, /\[\[Spells\/Feather Step\|/); assert.match(p.get("Heroes/Aria.md")!, /\[\[Quests\/Login crashes on empty\|/);
  assert.match(p.get("Spells/Feather Step I.md")!, /Grown from: \[\[Spells\/Feather Step\|/); assert.match(p.get("Spells/Feather Step.md")!, /\[\[Spells\/Feather Step I\|/);
  // Every link leads somewhere.
  for (const [path, text] of p) for (const m of text.matchAll(/(?<!\\)\[\[([^\]|]+)/g)) assert.ok(p.has(`${m[1]}.md`), `${path} → ${m[1]}`);
  assert.ok(notebookPages(guild(), "ja").has("Quests/Login crashes on empty.md"));
});

test("names work as files on every computer, and two quests never share a note", () => {
  const p = [...notebookPages(guild()).keys()];
  assert.equal(new Set(p.map((x) => x.toLowerCase())).size, p.length);
  assert.ok(p.includes("Quests/login crashes on empty q2.md")); assert.ok(p.includes("Quests/CON note.md"));
  assert.deepEqual(["../../etc", "a/b\\c", " .hidden. ", "nul.txt", "???", "x".repeat(99)].map((x) => noteName(x).length > 60 ? "long" : noteName(x)), [".. etc".replace(/^\.\. /, ""), "a b c", "hidden", "nul.txt note", "note", "x".repeat(60)]);
});

test("words from a quest can't load a picture, make a link or run in a notes app", () => {
  const all = [...notebookPages(guild()).values()].join("\n");
  assert.doesNotMatch(all, /(?<!\\)<|!\[(?!\[)|(?<!\\)\]\(|(?<!\\)`/);
  assert.doesNotMatch(all, /:\/\/|\bwww\.\w/);
  assert.equal(plainWords("See www.example.com"), "See www\\.example.com");
  assert.equal(plainWords("![a](http://x) <b> #t `= 1` %%c%%\u202e"), "!\\[a\\](http:\\//x) \\<b\\> \\#t \\`= 1\\` \\%\\%c\\%\\%");
});

test("writing again changes only what is new and leaves the player's own notes alone", () => {
  const s = guild(), first = writeNotebook(s);
  assert.equal(first.changed, first.notes);
  assert.equal(writeNotebook(s).changed, 0);
  writeFileSync(join(first.dir, "My plan.md"), "mine"); writeFileSync(join(first.dir, "Quests", "Lobby.md"), "mine too");
  writeFileSync(join(first.dir, "Quests", "CON note copy.md"), readFileSync(join(first.dir, "Heroes", "Aria.md"), "utf8"));
  writeFileSync(join(first.dir, "Heroes", "Aria my copy.md"), readFileSync(join(first.dir, "Heroes", "Aria.md"), "utf8"));
  const w = s.load(), gone = w.enemies.splice(2, 1)[0]; s.save(w);
  assert.equal(gone.name, "CON");
  writeNotebook(s);
  assert.deepEqual([readFileSync(join(first.dir, "My plan.md"), "utf8"), readFileSync(join(first.dir, "Quests", "Lobby.md"), "utf8")], ["mine", "mine too"]);
  assert.equal(existsSync(join(first.dir, "Quests", "CON note.md")), false, "a note for a quest that is gone doesn't linger");
  for (const copy of ["Quests/CON note copy.md", "Heroes/Aria my copy.md", "Heroes/Aria.md"]) assert.ok(existsSync(join(first.dir, copy)), copy);
});

test("a link from the player's own note survives a change of language and a new name", () => {
  const s = guild(), { dir } = writeNotebook(s), list = (): string[] => readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".md")).sort(), files = list();
  const mine = "See [[Guild]], [[Lessons]], [[Quests/Login crashes on empty]], [[Heroes/Aria]] and [[Spells/Feather Step I]].";
  writeFileSync(join(dir, "Mine.md"), mine);
  for (const language of ["ja", "en", "ja"] as const) {
    writeNotebook(s, language);
    assert.deepEqual(list(), [...files, "Mine.md"].sort(), language);
    for (const m of mine.matchAll(/\[\[([^\]]+)/g)) assert.ok(existsSync(join(dir, `${m[1]}.md`)), `${language}: ${m[1]}`);
  }
  const lessons = readFileSync(join(dir, "Lessons.md"), "utf8");
  assert.match(lessons, /^---\naliases: \["教訓"\]\n---\n\n# 教訓\n/, "found by its Japanese name too");
  assert.match(readFileSync(join(dir, "Guild.md"), "utf8"), /\[\[Lessons\|教訓\]\]/);
  const w = s.load(); w.enemies[0].name = "Sign-in crash"; s.save(w); writeNotebook(s);
  assert.match(readFileSync(join(dir, "Quests", "Login crashes on empty.md"), "utf8"), /aliases: \["Sign-in crash"\][^]*# Sign-in crash/);
  assert.match(readFileSync(join(dir, "Guild.md"), "utf8"), /\[\[Quests\/Login crashes on empty\|Sign-in crash\]\]/);
  assert.deepEqual(list(), [...files, "Mine.md"].sort());
});

test("a folder or note that leads somewhere else is never written through", { skip: process.platform === "win32" }, () => {
  const s = guild(), away = mkdtempSync(join(tmpdir(), "fcrpg-away-"));
  symlinkSync(away, join(s.root, "notebook"));
  assert.throws(() => writeNotebook(s), /isn't a normal folder/);
  const s2 = guild(), dir = join(s2.root, "notebook"); mkdirSync(dir); writeFileSync(join(away, "x"), "keep");
  symlinkSync(join(away, "x"), join(dir, "Guild.md")); symlinkSync(join(away, "new"), join(dir, "Lessons.md"));
  writeNotebook(s2);
  assert.deepEqual([readFileSync(join(away, "x"), "utf8"), existsSync(join(away, "new"))], ["keep", false]);
});

test("the Library writes it when asked, and a refresh never makes one", async () => {
  const s = guild(), srv = await startPlay(join(s.root, ".."), 0), url = new URL(srv.url);
  const cmd = async (body: object) => await (await fetch(`${url.origin}/api/cmd`, { method: "POST", headers: { "x-fcrpg-token": url.searchParams.get("t")!, "content-type": "application/json" }, body: JSON.stringify(body) })).json() as { dir: string | null; notes?: number };
  try {
    assert.equal((await cmd({ cmd: "writeNotebook", refresh: true })).dir, null);
    assert.equal(existsSync(join(s.root, "notebook")), false);
    const r = await cmd({ cmd: "writeNotebook" });
    assert.ok(existsSync(join(r.dir!, "Guild.md"))); assert.ok(r.notes! > 10);
    assert.ok((await cmd({ cmd: "writeNotebook", refresh: true })).dir);
    assert.ok(findSpell(s.root, "feather-step"));
  } finally { srv.close(); }
});
