// The guild's records as a folder of linked notes: lessons, quests, heroes and spells, each pointing at the others.
//
// The notes are plain Markdown files, so any editor opens them. In Obsidian the links also draw a map. The game never
// needs either: it reads nothing back from here, and heroes aren't told about it.
//
// Quest and lesson text may come from an AI or from somebody else's project, so none of it can become a link, a picture
// that loads from the internet, or code that a notes app would run.

import { lstatSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { familyOf, spellName, spellRecord, spellShelf, type ShelfSpell } from "./spells.ts";
import { title } from "./rules.ts";
import type { Store } from "./store.ts";
import type { BattleReport, Character, Enemy } from "./types.ts";
import { writeIfChanged } from "./write-if-changed.ts";

type Language = "en" | "ja";
const WORDS = {
  en: {
    guild: "Guild", lessons: "Lessons", quests: "Quests", heroes: "Heroes", spells: "Spells",
    ours: "Written by Fantasy Code RPG. Changes to this note are lost when the game writes it again. Your own notes in this folder are left alone.",
    none: "Nothing yet.", conditions: "Victory conditions", fought: "Who fought", used: "Spells they had ready", diary: "Diary", from: "From", learned: "Lessons from this quest",
    level: "Level", rank: "Rank", ready: "Spells ready", skills: "Habits", battles: "Quests fought", by: "By", grown: "Grown from", versions: "Versions", carried: "Quests it was ready for", record: "Checked battles", won: "won", lost: "lost", text: "The spell",
    outcome: { victory: "won", defeat: "lost", retreat: "retreat", critical: "critical failure", undone: "undone", pending: "waiting for you" } as Record<string, string>,
    open: "open", done: "done", dropped: "dropped",
  },
  ja: {
    guild: "ギルド", lessons: "教訓", quests: "クエスト", heroes: "ヒーロー", spells: "呪文",
    ours: "Fantasy Code RPGが書いたノートです。ゲームが書き直すと、ここへの変更は消えます。このフォルダに自分で作ったノートはそのまま残ります。",
    none: "まだありません。", conditions: "勝利条件", fought: "戦ったヒーロー", used: "準備していた呪文", diary: "日記", from: "出どころ", learned: "このクエストからの教訓",
    level: "レベル", rank: "ランク", ready: "準備した呪文", skills: "身についた習慣", battles: "戦ったクエスト", by: "作者", grown: "元の呪文", versions: "別の版", carried: "準備して戦ったクエスト", record: "確認つきの戦い", won: "勝ち", lost: "負け", text: "呪文の本文",
    outcome: { victory: "勝利", defeat: "敗北", retreat: "撤退", critical: "大失敗", undone: "取り消し", pending: "確認待ち" } as Record<string, string>,
    open: "進行中", done: "完了", dropped: "取りやめ",
  },
};

/** The last line of every note the game wrote. Only those are ever changed or removed. */
const OURS = "%%fcrpg%%";
const FOLDERS = ["quests", "heroes", "spells"] as const;

/** Text from a quest, a hero or a spell, as words only. A bare web address is broken too, so it reads the same but can't be clicked. */
export function plainWords(s: unknown): string {
  return String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]|\p{Cf}/gu, "").replace(/[\\`*_[\]<>#|~$%^{}]/g, "\\$&").replace(/:\/\//g, ":\\//").replace(/\b(www)\./gi, "$1\\.");
}
const oneLine = (s: unknown): string => plainWords(s).replace(/\s+/g, " ").trim();

/** A file name that Windows, macOS, Linux and a notes app's links all accept. */
export function noteName(name: string): string {
  const s = name.replace(/[\u0000-\u001f\u007f-\u009f]|\p{Cf}/gu, "").replace(/[\\/:*?"<>|#^[\]%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/^[. ]+|[. ]+$/g, "");
  return !s ? "note" : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? `${s} note` : s;
}

export function notebookDir(store: Store): string { return join(store.root, "notebook"); }

/** Every note, by its path inside the notebook. */
export function notebookPages(store: Store, language: Language = "en"): Map<string, string> {
  const w = store.load(), t = WORDS[language], pages = new Map<string, string>(), taken = new Set<string>(), at = new Map<string, string>();
  const shelf = spellShelf(store.root).filter((s) => s.open);
  const place = (folder: typeof FOLDERS[number], id: string, name: string): void => {
    let n = noteName(name);
    if (taken.has(`${folder}/${n}`.toLowerCase())) n = noteName(`${n.slice(0, 40)} ${id}`);
    for (let i = 2; taken.has(`${folder}/${n}`.toLowerCase()); i++) n = `${n.slice(0, 50)} ${i}`;
    taken.add(`${folder}/${n}`.toLowerCase());
    at.set(`${folder}:${id}`, `${t[folder]}/${n}`);
  };
  for (const q of w.enemies) place("quests", q.id, q.name);
  for (const c of w.party) place("heroes", c.id, c.name);
  for (const s of shelf) place("spells", s.id, spellName(s));
  const link = (folder: typeof FOLDERS[number], id: string, name = id): string => { const p = at.get(`${folder}:${id}`); return p ? `[[${p}|${p.slice(p.indexOf("/") + 1)}]]` : oneLine(name); };
  const list = (xs: string[]): string => xs.length ? xs.map((x) => `- ${x}`).join("\n") : t.none;
  const page = (path: string, head: string, ...parts: Array<string | false | undefined>): void => { pages.set(`${path}.md`, [`# ${oneLine(head)}`, ...parts.filter((p) => !!p), `*${t.ours}*`, OURS].join("\n\n") + "\n"); };
  const how = (b: BattleReport): string => t.outcome[b.review === "undone" || b.review === "pending" ? b.review : b.verdict.outcome] ?? b.verdict.outcome;
  const fights = (q: Enemy): BattleReport[] => w.battles.filter((b) => b.enemyId === q.id);
  const stand = (q: Enemy): string => q.closed ? t[q.closed] : fights(q).length ? how(fights(q).at(-1)!) : q.status === "defeated" ? t.done : t.open;
  const spellsIn = (b: BattleReport): ShelfSpell[] => { const keys = new Set(Object.values(b.spells ?? {}).flat().map((u) => u.key)); return shelf.filter((s) => keys.has(s.key)); };

  // A lesson says which quest it came from, at its end. That becomes the link.
  const lessons = store.lore().split("\n").filter((l) => l.startsWith("- ")).map((l) => {
    const m = l.slice(2).match(/^(.*) \((?:lesson from ([\w.-]+), written by .*|from you, after undoing ([\w.-]+))\)$/), quest = m?.[2] ?? m?.[3];
    return { quest, text: oneLine(m ? m[1] : l.slice(2)) };
  });
  const lessonLine = (l: typeof lessons[number]): string => l.text + (l.quest ? ` (${t.from} ${link("quests", l.quest)})` : "");

  for (const q of w.enemies) {
    const mine = fights(q), own = lessons.filter((l) => l.quest === q.id), diary = store.scroll(q.id).trim().slice(-20_000);
    page(at.get(`quests:${q.id}`)!, q.name, `**${stand(q)}**`, plainWords(q.description),
      `## ${t.conditions}\n\n${q.criteria.length ? q.criteria.map((k) => `- [${k.met ? "x" : " "}] ${oneLine(k.description)}`).join("\n") : t.none}`,
      `## ${t.fought}\n\n${list(mine.map((b) => `${b.at.slice(0, 10)}: ${b.party.map((p) => link("heroes", p.characterId)).join(", ")} (${how(b)})`))}`,
      mine.some((b) => spellsIn(b).length) && `## ${t.used}\n\n${list([...new Set(mine.flatMap(spellsIn))].map((s) => link("spells", s.id)))}`,
      own.length > 0 && `## ${t.learned}\n\n${list(own.map((l) => l.text))}`,
      diary && `## ${t.diary}\n\n${plainWords(diary)}`);
  }
  for (const c of w.party) {
    const mine = w.battles.filter((b) => b.party.some((p) => p.characterId === c.id));
    page(at.get(`heroes:${c.id}`)!, c.name, `${title(c)} · ${t.level} ${c.level} · ${t.rank} ${c.tier}`,
      `## ${t.ready}\n\n${list((c.spells?.ready ?? []).filter((id) => at.has(`spells:${id}`)).map((id) => link("spells", id)))}`,
      !!c.skills?.length && `## ${t.skills}\n\n${list(c.skills.map(oneLine))}`,
      `## ${t.battles}\n\n${list([...new Set(mine.map((b) => b.enemyId))].map((id) => link("quests", id)))}`);
  }
  for (const s of shelf) {
    const r = spellRecord(w, s), up = s.parent && shelf.find((x) => x.key === s.parent!.key), kin = shelf.filter((x) => x.parent?.key === s.key);
    page(at.get(`spells:${s.id}`)!, spellName(s), plainWords(language === "ja" && s.plainJa ? s.plainJa : s.plain), `${t.by}: ${oneLine(s.author || "?")}${up ? ` · ${t.grown}: ${link("spells", up.id)}` : ""}`,
      `${t.record}: ${r.won} ${t.won}, ${r.lost} ${t.lost}`,
      kin.length > 0 && `## ${t.versions}\n\n${list(kin.map((x) => link("spells", x.id)))}`,
      `## ${t.carried}\n\n${list([...new Set(w.battles.filter((b) => spellsIn(b).includes(s)).map((b) => b.enemyId))].map((id) => link("quests", id)))}`,
      `## ${t.text}\n\n${plainWords(s.body)}`);
  }
  page(t.lessons, t.lessons, list(lessons.map(lessonLine)));
  page(t.guild, t.guild, `[[${t.lessons}]]`,
    `## ${t.heroes}\n\n${list(w.party.map((c: Character) => link("heroes", c.id)))}`,
    `## ${t.quests}\n\n${list(w.enemies.map((q) => `${link("quests", q.id)} (${stand(q)})`))}`,
    `## ${t.spells}\n\n${list([...shelf].sort((a, b) => familyOf(a).localeCompare(familyOf(b))).map((s) => link("spells", s.id)))}`);
  return pages;
}

const look = (p: string) => lstatSync(p, { throwIfNoEntry: false });
const ours = (p: string): boolean => { try { return !!look(p)?.isFile() && readFileSync(p, "utf8").trimEnd().endsWith(OURS); } catch { return false; } };

/** Write the notebook, or bring it up to date. The player's own notes stay, and a link that leads out of the folder is refused. */
export function writeNotebook(store: Store, language: Language = "en"): { dir: string; notes: number; changed: number } {
  const dir = notebookDir(store), pages = notebookPages(store, language), folders = [...new Set([WORDS.en, WORDS.ja].flatMap((t) => FOLDERS.map((f) => t[f])))];
  for (const d of [dir, ...folders.map((f) => join(dir, f))]) if (look(d) && !look(d)!.isDirectory()) throw new Error(`The notebook can't be written: ${d} isn't a normal folder. Move it away and try again.`);
  let changed = 0;
  mkdirSync(dir, { recursive: true });
  for (const [path, text] of pages) {
    const file = join(dir, path);
    if (look(file) && !ours(file)) continue; // the player's own note under the same name
    if (path.includes("/")) mkdirSync(join(dir, path.slice(0, path.indexOf("/"))), { recursive: true });
    if (writeIfChanged(file, text)) changed++;
  }
  // Notes about things that are gone or renamed, and the other language's.
  for (const f of ["", ...folders]) {
    for (const name of look(join(dir, f)) ? readdirSync(join(dir, f)) : []) {
      const path = f ? `${f}/${name}` : name;
      if (name.endsWith(".md") && !pages.has(path) && ours(join(dir, path))) { rmSync(join(dir, path)); changed++; }
    }
  }
  return { dir, notes: pages.size, changed };
}
