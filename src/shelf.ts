// The shared shelf: spells that players gave to everyone, in one public file that a person looks after.
//
// The game reads that file only after the player said yes to going online, and keeps a copy. A shared spell is
// text like any other: it arrives sealed, and no hero sees it until the player has read those exact words.
// Nothing is sent from here. To share, the game shows exactly what would become public and opens GitHub's own
// form, where the player presses Submit. The same checks run here and in the project's keeper (scripts/).

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanLine } from "./heroes.ts";
import { builtInSpells, encodeSpell, familyOf, parseSpell, spellDistance, spellHash, spellNotes, writeSpell, type ShelfSpell, type Spell } from "./spells.ts";
import { parseThanks, thanksMarks, type Thanks } from "./thanks.ts";
import { configDir } from "./trust.ts";
import type { World } from "./types.ts";

/** Sharing opens last, once a few invited players have tried it. Until then no screen offers it and nothing is fetched. */
export const SHARING_OPEN = false;
/** Closed until sharing opens for everyone. The variable lets an invited player, or a test, look inside before that. */
export function sharingOpen(): boolean { return SHARING_OPEN || process.env.FCRPG_SHARING === "open"; }
const PROJECT = "https://github.com/ishboogoo/fantasy-code-rpg";
const SHELF_URL = "https://raw.githubusercontent.com/ishboogoo/fantasy-code-rpg/shelf/shelf.json";
const MAX_SHELF_BYTES = 4 * 1024 * 1024;
const FRESH_MS = 10 * 60_000;
/** Shorter than a hero could carry: a person has to read every shared spell. */
export const MAX_SHARED_CHARS = 6000;
/** GitHub refuses an address that is too long, and then the player pastes the code instead. */
const MAX_LINK = 7500;
/** Licences that let everyone use, change and pass on a spell. */
export const LICENCES = ["MIT", "Apache-2.0", "CC-BY-4.0", "CC0-1.0"];

// ---------- Letters ----------

export const GREEK = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta", "Iota", "Kappa", "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho", "Sigma", "Tau", "Upsilon", "Phi", "Chi", "Psi", "Omega"];

/** 1 is Alpha, 24 Omega, 25 Alpha Alpha, 26 Alpha Beta, without end. */
export function letter(n: number): string {
  const out: string[] = [];
  for (; n > 0; n = Math.floor((n - 1) / 24)) out.unshift(GREEK[(n - 1) % 24]);
  return out.join(" ");
}

// ---------- The file ----------

export interface SharedSpell {
  key: string; family: string;
  /** Its place in the family's alphabet. The first spell of a family has none. A letter is never used twice. */
  letter?: number;
  /** The spell file, exactly as it was approved. Gone once it is withdrawn. */
  text?: string;
  /** Reported, and out of sight until a person has looked. */
  hidden?: true;
  withdrawn?: true;
  /** The GitHub account that gave it, by number: only that one may change it later. */
  by?: number;
  /** Its author wants to be thanked by name in the Hall of Helpers. */
  hall?: true;
  at: string;
}
export interface SharedShelf { fcrpg: "shelf/1"; spells: SharedSpell[]; /** Thank-you letters, oldest first. */ thanks?: Thanks[] }

const KEY = /^[a-z0-9][a-z0-9-]{1,59}$/;
export const emptyShelf = (): SharedShelf => ({ fcrpg: "shelf/1", spells: [] });

/** Read the public file. One bad entry is left out; it never takes the rest with it. */
export function parseShelf(raw: string): SharedShelf {
  if (Buffer.byteLength(raw) > MAX_SHELF_BYTES) throw new Error("The shared shelf is too large to read.");
  const j = JSON.parse(raw) as { fcrpg?: unknown; spells?: unknown };
  if (j?.fcrpg !== "shelf/1" || !Array.isArray(j.spells)) throw new Error("That isn't a shared shelf this version of the game can read.");
  const out = emptyShelf(), seen = new Set<string>();
  for (const v of j.spells as Array<Record<string, unknown>>) {
    const key = String(v?.key ?? ""), family = String(v?.family ?? "");
    if (!KEY.test(key) || !KEY.test(family) || seen.has(key)) continue;
    const n = Number(v.letter), s: SharedSpell = { key, family, at: cleanLine(v.at, 10), ...(Number.isInteger(n) && n > 0 && n < 100_000 ? { letter: n } : {}) };
    if (Number.isInteger(v.by) && Number(v.by) > 0) s.by = Number(v.by);
    if (v.hall === true) s.hall = true;
    if (v.withdrawn) s.withdrawn = true;
    else {
      if (typeof v.text !== "string") continue;
      try { if (parseSpell(v.text).key !== key) continue; } catch { continue; }
      s.text = v.text;
      if (v.hidden) s.hidden = true;
    }
    seen.add(key); out.spells.push(s);
  }
  const letters = new Map((Array.isArray((j as { thanks?: unknown }).thanks) ? (j as { thanks: unknown[] }).thanks : []).map(parseThanks).filter((x) => !!x).map((x) => [x.id, x]));
  if (letters.size) out.thanks = [...letters.values()];
  return out;
}

/** The next free letter in a family. Withdrawn versions keep theirs, so a letter always means one spell. */
export function nextLetter(shelf: SharedShelf, family: string): number {
  return 1 + Math.max(0, ...shelf.spells.filter((s) => s.family === family).map((s) => s.letter ?? 0));
}

// ---------- The copy on this computer ----------

const copyFile = (): string => join(configDir(), "shared-shelf.json");
interface Copy { online: boolean; at?: string; shelf: SharedShelf }

export function shelfCopy(): Copy {
  try {
    const j = JSON.parse(readFileSync(copyFile(), "utf8")) as { online?: unknown; at?: unknown; shelf?: unknown };
    return { online: j.online === true, ...(typeof j.at === "string" ? { at: j.at } : {}), shelf: parseShelf(JSON.stringify(j.shelf)) };
  } catch { return { online: false, shelf: emptyShelf() }; }
}

function keepCopy(c: Copy): void {
  mkdirSync(dirname(copyFile()), { recursive: true });
  writeFileSync(copyFile(), JSON.stringify(c) + "\n", { mode: 0o600 });
}

/** The player's yes or no to going online for shared spells. A no also forgets the copy. */
export function shelfOnline(on: boolean): void { keepCopy(on ? { ...shelfCopy(), online: true } : { online: false, shelf: emptyShelf() }); }

/** Fetch the public file if the player allows it and the copy is older than ten minutes. True when something changed. */
export async function refreshShelf(get: typeof fetch = fetch, url = SHELF_URL): Promise<boolean> {
  if (!sharingOpen()) return false;
  const old = shelfCopy();
  if (!old.online || (old.at && Date.now() - Date.parse(old.at) < FRESH_MS)) return false;
  const res = await get(url, { signal: AbortSignal.timeout(8000), redirect: "error" });
  if (res.status !== 200 && res.status !== 404) throw new Error("The shared shelf didn't answer. The copy on this computer still works.");
  const shelf = res.status === 404 ? emptyShelf() : parseShelf(await res.text());
  if (!shelfCopy().online) return false; // the player changed their mind while it loaded
  keepCopy({ online: true, at: new Date().toISOString(), shelf });
  return JSON.stringify(shelf) !== JSON.stringify(old.shelf);
}

/** Shared spells the game may show: not hidden, not withdrawn, and only while the player is online by choice. */
export function sharedSpells(): Spell[] {
  if (!sharingOpen() || !existsSync(copyFile())) return [];
  const file = statSync(copyFile()), stamp = `${copyFile()} ${file.mtimeMs} ${file.size}`;
  if (read?.stamp !== stamp) read = { stamp, spells: shown(shelfCopy()) };
  return read.spells;
}

let read: { stamp: string; spells: Spell[] } | undefined; // the shelf is asked for on every screen and every hero's turn

function shown(c: Copy): Spell[] {
  if (!c.online) return [];
  return c.shelf.spells.flatMap((s) => s.text && !s.hidden ? [{ ...parseSpell(s.text), mark: s.letter ? letter(s.letter) : undefined }] : []);
}

/** Keys a person has hidden or withdrawn. A local copy of one of these must leave the heroes who carry it. */
export function moderatedSharedKeys(): Set<string> {
  if (!sharingOpen()) return new Set();
  const c = shelfCopy();
  if (!c.online) return new Set();
  return new Set(c.shelf.spells.filter((s) => s.hidden || s.withdrawn).map((s) => s.key));
}

// ---------- Saying thanks ----------

/** The letters the player may read, newest first. */
export function helpersHall(): Thanks[] {
  const c = sharingOpen() ? shelfCopy() : undefined;
  return c?.online ? [...(c.shelf.thanks ?? [])].reverse() : [];
}

/** May this player thank somebody for this spell? Only after a kept victory with it ready, and only somebody who agreed to be named. */
export function thanksFor(world: World, s: ShelfSpell): { to: string; ref: string; mark?: "offered" | "written" } | undefined {
  if (!sharingOpen() || !s.shared || s.yours || !s.author) return undefined;
  const c = shelfCopy(), entry = c.online && c.shelf.spells.find((x) => x.key === s.key), ref = `${s.key}@${s.version}`;
  if (!entry || !entry.hall || !entry.by || entry.hidden) return undefined;
  if (!world.battles.some((b) => b.review === "kept" && b.verdict.outcome === "victory" && Object.values(b.spells ?? {}).flat().some((u) => u.key === s.key && u.version === s.version))) return undefined;
  return { to: s.author, ref, mark: thanksMarks()[ref] };
}

// ---------- Giving one ----------

export type ShareProblem = "long" | "plain" | "same" | "changes" | "licence" | "runs" | "web" | "secrets" | "overrides" | "private" | "parent" | "twin" | "here";

/** Worth a second look by whoever reads it, but no reason to stop. */
const SOFT: ShareProblem[] = ["runs", "web", "twin"];
export function blocks(p: ShareProblem[]): boolean { return p.some((x) => !SOFT.includes(x)); }

/**
 * What stands between a spell and the shared shelf. Used by the game before the form opens, and again by the
 * keeper on GitHub, which trusts nothing the form says. It only knows some patterns: a person still reads every word.
 */
export function shareProblems(s: Spell, shelf: SharedShelf, mine: string[] = []): ShareProblem[] {
  const out: ShareProblem[] = [], all = writeSpell(s);
  const known = new Map<string, Spell>([...builtInSpells().map((x) => [x.key, x] as const), ...shelf.spells.flatMap((x) => x.text ? [[x.key, parseSpell(x.text)] as const] : [])]);
  const old = shelf.spells.find((x) => x.key === s.key), now = known.get(s.key);
  if (s.body.length > MAX_SHARED_CHARS) out.push("long");
  if (!s.plain) out.push("plain");
  if (!s.licence || !LICENCES.includes(s.licence)) out.push("licence");
  if (s.parent) {
    const parent = known.get(s.parent.key);
    if (!parent || familyOf(s) !== familyOf(parent)) out.push("parent");
    else if (parent.licence && s.licence !== parent.licence) out.push("licence");
    if (!s.changes) out.push("changes");
  } else if (!old && [...known.values()].some((x) => x.title.toLowerCase() === s.title.toLowerCase())) out.push("same");
  out.push(...spellNotes(s));
  // Home folders, drive letters, mail addresses and long random strings belong to somebody, not in a spell.
  if (/(\/(Users|home)\/[^/\s]+|\b[A-Za-z]:\\|[\w.+-]+@[\w-]+\.[a-z]{2,}|\b[A-Za-z0-9_-]{32,}\b)/.test(all) || mine.some((w) => w.length > 3 && all.toLowerCase().includes(w.toLowerCase()))) out.push("private");
  if (old?.withdrawn || builtInSpells().some((x) => x.key === s.key) || (now && spellHash(now) === spellHash(s))) out.push("here");
  // Nearly the same as another one: better as a change to that one.
  if ([...known.values()].some((x) => x.key !== s.key && spellDistance(x, s) < 0.12)) out.push("twin");
  return [...new Set(out)];
}

/** The spell exactly as everyone would see it: the player's chosen name, and the nearest version before it that is public. */
export function publicSpell(mine: ShelfSpell[], s: ShelfSpell, name: string, shelf: SharedShelf): Spell {
  const open = new Set([...builtInSpells().map((x) => x.key), ...shelf.spells.filter((x) => x.text).map((x) => x.key)]);
  let up = s.parent;
  for (let n = 0; up && !open.has(up.key) && n < 50; n++) up = mine.find((x) => x.key === up!.key)?.parent;
  const { builtIn: _b, open: _o, yours: _y, shared: _s, mark: _m, parent: _p, root: _r, source: _src, ...rest } = s;
  return parseSpell(writeSpell({ ...rest, id: s.key.slice(0, 40), author: cleanLine(name, 40) || "A player", licence: s.licence ?? "MIT", ...(up ? { parent: up, root: familyOf(s) } : {}) }));
}

/** GitHub's own form, filled in. Without `code` in it when the address would be too long: then the player pastes the code. */
export function shareLink(s: Spell, hall: string): { url: string; paste: boolean; code: string } {
  const code = encodeSpell(s);
  const link = (withCode: boolean): string => `${PROJECT}/issues/new?${new URLSearchParams({ template: "spell.yml", title: `[Spell] ${s.title}`, ...(withCode ? { code } : {}), ...(hall ? { hall } : {}) })}`;
  const url = link(true);
  return url.length <= MAX_LINK ? { url, paste: false, code } : { url: link(false), paste: true, code };
}

export function reportLink(s: Spell): string {
  return `${PROJECT}/issues/new?${new URLSearchParams({ template: "spell-report.yml", title: `[Report] ${s.title}`, key: s.key })}`;
}
