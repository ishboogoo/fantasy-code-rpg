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

/** The last line of every note the game wrote, with what the note is about. Only those are ever changed or removed. */
const OURS = /%%fcrpg ([a-z]+:\S*)%%\s*$/;
/** File names stay the same in every language, so a player's own links keep working. The title inside is translated. */
const FOLDERS = { quests: "Quests", heroes: "Heroes", spells: "Spells" } as const;
type Folder = keyof typeof FOLDERS;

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

/** Every note, by its path inside the notebook. `kept` holds the paths of notes written before: a renamed quest stays where it was. */
export function notebookPages(store: Store, language: Language = "en", kept: Map<string, string> = new Map()): Map<string, string> {
  const w = store.load(), t = WORDS[language], pages = new Map<string, string>(), taken = new Set<string>(), at = new Map<string, string>(), called = new Map<string, string>();
  const shelf = spellShelf(store.root).filter((s) => s.open);
  for (const p of kept.values()) taken.add(p.toLowerCase());
  const place = (folder: Folder, id: string, name: string): void => {
    called.set(`${folder}:${id}`, name);
    const before = kept.get(`${folder}:${id}`);
    if (before) { at.set(`${folder}:${id}`, before); return; }
    let n = noteName(name);
    const path = (): string => `${FOLDERS[folder]}/${n}`;
    if (taken.has(path().toLowerCase())) n = noteName(`${n.slice(0, 40)} ${id}`);
    for (let i = 2; taken.has(path().toLowerCase()); i++) n = `${n.slice(0, 50)} ${i}`;
    taken.add(path().toLowerCase());
    at.set(`${folder}:${id}`, path());
  };
  for (const q of w.enemies) place("quests", q.id, q.name);
  for (const c of w.party) place("heroes", c.id, c.name);
  for (const s of shelf) place("spells", s.id, spellName(s));
  const link = (folder: Folder, id: string): string => { const p = at.get(`${folder}:${id}`); return p ? `[[${p}|${noteName(called.get(`${folder}:${id}`)!)}]]` : oneLine(id); };
  const list = (xs: string[]): string => xs.length ? xs.map((x) => `- ${x}`).join("\n") : t.none;
  const page = (about: string, path: string, head: string, ...parts: Array<string | false | undefined>): void => {
    // A title that differs from the file's name is also its other name, so a notes app finds it by both.
    const other = noteName(head), also = other === path.slice(path.indexOf("/") + 1) ? [] : [`---\naliases: [${JSON.stringify(other)}]\n---`];
    pages.set(`${path}.md`, [...also, `# ${oneLine(head)}`, ...parts.filter((p) => !!p), `*${t.ours}*`, `%%fcrpg ${about}%%`].join("\n\n") + "\n");
  };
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
    page(`quests:${q.id}`, at.get(`quests:${q.id}`)!, q.name, `**${stand(q)}**`, plainWords(q.description),
      `## ${t.conditions}\n\n${q.criteria.length ? q.criteria.map((k) => `- [${k.met ? "x" : " "}] ${oneLine(k.description)}`).join("\n") : t.none}`,
      `## ${t.fought}\n\n${list(mine.map((b) => `${b.at.slice(0, 10)}: ${b.party.map((p) => link("heroes", p.characterId)).join(", ")} (${how(b)})`))}`,
      mine.some((b) => spellsIn(b).length) && `## ${t.used}\n\n${list([...new Set(mine.flatMap(spellsIn))].map((s) => link("spells", s.id)))}`,
      own.length > 0 && `## ${t.learned}\n\n${list(own.map((l) => l.text))}`,
      diary && `## ${t.diary}\n\n${plainWords(diary)}`);
  }
  for (const c of w.party) {
    const mine = w.battles.filter((b) => b.party.some((p) => p.characterId === c.id));
    page(`heroes:${c.id}`, at.get(`heroes:${c.id}`)!, c.name, `${title(c)} · ${t.level} ${c.level} · ${t.rank} ${c.tier}`,
      `## ${t.ready}\n\n${list((c.spells?.ready ?? []).filter((id) => at.has(`spells:${id}`)).map((id) => link("spells", id)))}`,
      !!c.skills?.length && `## ${t.skills}\n\n${list(c.skills.map(oneLine))}`,
      `## ${t.battles}\n\n${list([...new Set(mine.map((b) => b.enemyId))].map((id) => link("quests", id)))}`);
  }
  for (const s of shelf) {
    const r = spellRecord(w, s), up = s.parent && shelf.find((x) => x.key === s.parent!.key), kin = shelf.filter((x) => x.parent?.key === s.key);
    page(`spells:${s.id}`, at.get(`spells:${s.id}`)!, spellName(s), plainWords(language === "ja" && s.plainJa ? s.plainJa : s.plain), `${t.by}: ${oneLine(s.author || "?")}${up ? ` · ${t.grown}: ${link("spells", up.id)}` : ""}`,
      `${t.record}: ${r.won} ${t.won}, ${r.lost} ${t.lost}`,
      kin.length > 0 && `## ${t.versions}\n\n${list(kin.map((x) => link("spells", x.id)))}`,
      `## ${t.carried}\n\n${list([...new Set(w.battles.filter((b) => spellsIn(b).includes(s)).map((b) => b.enemyId))].map((id) => link("quests", id)))}`,
      `## ${t.text}\n\n${plainWords(s.body)}`);
  }
  page("page:lessons", "Lessons", t.lessons, list(lessons.map(lessonLine)));
  page("page:guild", "Guild", t.guild, `[[Lessons|${t.lessons}]]`,
    `## ${t.heroes}\n\n${list(w.party.map((c: Character) => link("heroes", c.id)))}`,
    `## ${t.quests}\n\n${list(w.enemies.map((q) => `${link("quests", q.id)} (${stand(q)})`))}`,
    `## ${t.spells}\n\n${list([...shelf].sort((a, b) => familyOf(a).localeCompare(familyOf(b))).map((s) => link("spells", s.id)))}`);
  return pages;
}

const look = (p: string) => lstatSync(p, { throwIfNoEntry: false });
/** What a note of ours is about, or nothing when it is the player's own. */
const aboutOf = (p: string): string | undefined => { try { return look(p)?.isFile() ? OURS.exec(readFileSync(p, "utf8"))?.[1] : undefined; } catch { return undefined; } };

/** Write the notebook, or bring it up to date. The player's own notes stay, and a link that leads out of the folder is refused. */
export function writeNotebook(store: Store, language: Language = "en"): { dir: string; notes: number; changed: number } {
  const dir = notebookDir(store), folders = Object.values(FOLDERS);
  for (const d of [dir, ...folders.map((f) => join(dir, f))]) if (look(d) && !look(d)!.isDirectory()) throw new Error(`The notebook can't be written: ${d} isn't a normal folder. Move it away and try again.`);
  const before = new Map<string, string>(); // our notes that are there now, by path
  for (const f of ["", ...folders]) {
    for (const name of look(join(dir, f)) ? readdirSync(join(dir, f)) : []) {
      const path = f ? `${f}/${name}` : name, about = name.endsWith(".md") ? aboutOf(join(dir, path)) : undefined;
      if (about) before.set(path, about);
    }
  }
  // A copy the player made of one of our notes is theirs: the shortest name is the original.
  const kept = new Map([...before].sort((a, b) => b[0].length - a[0].length).filter(([path, about]) => path.startsWith(`${FOLDERS[about.split(":")[0] as Folder]}/`)).map(([path, about]) => [about, path.slice(0, -3)]));
  const pages = notebookPages(store, language, kept);
  const now = new Set<string>();
  let changed = 0;
  mkdirSync(dir, { recursive: true });
  for (const [path, text] of pages) {
    const file = join(dir, path);
    if (look(file) && !before.has(path)) continue; // the player's own note under the same name
    now.add(OURS.exec(text)![1]);
    if (path.includes("/")) mkdirSync(join(dir, path.slice(0, path.indexOf("/"))), { recursive: true });
    if (writeIfChanged(file, text)) changed++;
  }
  // Notes about things that are gone.
  for (const [path, about] of before) if (!pages.has(path) && !now.has(about)) { rmSync(join(dir, path)); changed++; }
  return { dir, notes: pages.size, changed };
}
