import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATALOG } from "../src/achievements.ts";
import { CheckpointBook, commandFrom, commandWord } from "../src/commands.ts";
import { KNOWLEDGE_LEVELS, explainCommand } from "../src/knowledge.ts";

const src = join(import.meta.dirname, "..", "src");
/** Spell and item names that belong to other games. */
const BORROWED = /\b(cura|curaga|esuna|phoenix down|libra|overdrive)\b|ケアル|エスナ|フェニックスの尾|フェニックスのお|ライブラ|オーバードライブ/i;

test("the names players read are the game's own, in English and Japanese", () => {
  const w: { I18N?: Record<string, unknown> } = {};
  new Function("window", readFileSync(join(src, "web", "i18n.js"), "utf8"))(w);
  const words = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(words) : []);
  const seen = [
    ...words(w.I18N),
    ...CATALOG.flatMap((a) => [a.title.en, a.title.ja, a.description.en, a.description.ja]),
    ...["phoenix", "libra", "esuna", "overdrive", "guard", "tag-in"].flatMap((c) => KNOWLEDGE_LEVELS.map((l) => explainCommand(l, c, {}))),
    ...execFileSync(process.execPath, [join(src, "cli.ts"), "--help"], { encoding: "utf8" }).split("\n"),
  ];
  assert.ok(seen.length > 500);
  assert.deepEqual(seen.filter((s) => BORROWED.test(s)), []);
});

test("battle commands take the new words and still take the old ones", () => {
  assert.deepEqual(["rewind", "foresight", "sweep"].map(commandFrom), ["phoenix", "libra", "esuna"]);
  assert.deepEqual(["phoenix", "libra", "esuna", "guard"].map(commandFrom), ["phoenix", "libra", "esuna", "guard"]);
  assert.equal(commandWord("libra"), "foresight");
  // A pause saved by an earlier version still opens and can be answered.
  const book = new CheckpointBook(mkdtempSync(join(tmpdir(), "sp-names-")));
  const cp = book.create({ battle: "b", quest: "q", turn: 1, hero: "aria", sha: "abcd", commands: ["continue", "libra"], bench: [], lockable: [], statuses: [] });
  assert.equal(book.decide(cp.id, commandFrom("foresight")).decision, "libra");
});
