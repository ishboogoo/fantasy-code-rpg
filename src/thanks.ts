// Thank-you letters: one player helped another, and the one who was helped says so.
//
// Only the helped player can write one, so nobody records their own help. The game shows the exact public words
// first, opens GitHub's own form, and sends nothing itself. A person reads every letter before it shows.
// There is no ranking, no total for a person and no reward: a reward would be farmed.
//
// This file is the format and the rules. It fits a spell and a city visit alike.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanLine } from "./heroes.ts";
import { configDir } from "./trust.ts";

/** `by` is the number of a GitHub account. It proves who is who and is never shown. */
export interface Person { name: string; by: number }
export interface Thanks {
  id: string;
  kind: "spell" | "city";
  /** Who was helped, and who helped. */
  from: Person; to: Person;
  /** What it was. A spell's ref is key@version, a city's is owner/repo#number. */
  for: { title: string; ref: string };
  words: string;
  at: string;
}

export const MAX_WORDS = 280;
export const NOBODY = "A grateful player";
const PROJECT = "https://github.com/ishboogoo/fantasy-code-rpg";
const REF = { spell: /^[a-z0-9][a-z0-9-]{1,59}@[\w.-]{1,20}$/, city: /^[\w.-]{1,39}\/[\w.-]{1,100}#[1-9]\d{0,8}$/ };

/** Words from somebody else: plain text on one line, with no hidden or direction-changing characters. */
const plain = (v: unknown, max: number): string => cleanLine(String(v ?? "").replace(/[\p{Cf}\p{Co}\p{Cn}]/gu, ""), max);

/** The same person thanking for the same thing is the same letter, so it can't be counted twice. */
export function letterId(from: number, ref: string): string { return createHash("sha256").update(`${from}\0${ref}`).digest("hex").slice(0, 16); }

/** Read one letter from the public file. Anything that isn't a whole, honest letter is left out. */
export function parseThanks(v: unknown): Thanks | undefined {
  const j = (v ?? {}) as Record<string, unknown>, kind = j.kind === "spell" || j.kind === "city" ? j.kind : undefined;
  const who = (p: unknown, fallback: string): Person => { const x = (p ?? {}) as Record<string, unknown>; return { name: plain(x.name, 40) || fallback, by: Number(x.by) }; };
  const what = (j.for ?? {}) as Record<string, unknown>, from = who(j.from, NOBODY), to = who(j.to, ""), title = plain(what.title, 80), ref = String(what.ref ?? "");
  if (!kind || !REF[kind].test(ref) || !title || !to.name || ![from.by, to.by].every((n) => Number.isInteger(n) && n > 0) || from.by === to.by) return undefined;
  if (j.id !== letterId(from.by, ref)) return undefined;
  return { id: j.id, kind, from, to, for: { title, ref }, words: plain(j.words, MAX_WORDS), at: /^\d{4}-\d\d-\d\d$/.test(String(j.at)) ? String(j.at) : "" };
}

export type LetterProblem = "web" | "private";
/** What doesn't belong in a public letter. `mine` are the player's own names for things, such as the project's folder. */
export function letterProblems(words: string, name: string, mine: string[] = []): LetterProblem[] {
  const all = `${name}\n${words}`, out: LetterProblem[] = [];
  if (/https?:|www\./i.test(all)) out.push("web");
  if (/(\/(Users|home)\/|\b[A-Za-z]:\\|[\w.+-]+@[\w-]+\.[a-z]{2,}|\b[A-Za-z0-9_-]{32,}\b)/.test(all) || mine.some((w) => w.length > 3 && all.toLowerCase().includes(w.toLowerCase()))) out.push("private");
  return out;
}

export interface Draft { kind: Thanks["kind"]; ref: string; title: string; to: string; name: string; words: string }
/** The letter exactly as everyone would read it, and GitHub's form filled in with it. */
export function draftLetter(d: Draft): Draft & { url: string } {
  const out = { ...d, name: plain(d.name, 40), words: plain(d.words, MAX_WORDS) };
  const url = `${PROJECT}/issues/new?${new URLSearchParams({ template: "thanks.yml", title: `[Thanks] ${d.title}`, ref: d.ref, ...(out.name ? { name: out.name } : {}), ...(out.words ? { words: out.words } : {}) })}`;
  return { ...out, name: out.name || NOBODY, url };
}

/** Anyone a letter names can have it taken out. The form needs no reason and no approval. */
export function takeOutLink(t: Thanks): string {
  return `${PROJECT}/issues/new?${new URLSearchParams({ template: "thanks-remove.yml", title: "[Take out] A letter", letter: t.id })}`;
}

// ---------- What this player has seen and written ----------
// Kept with the player's own settings, so a project can't say what they wrote.

const file = (): string => join(configDir(), "thanks.json");
type Mark = "offered" | "written";
function marks(): Record<string, Mark> {
  try {
    const j = JSON.parse(readFileSync(file(), "utf8")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(j).filter((e): e is [string, Mark] => e[1] === "offered" || e[1] === "written"));
  } catch { return {}; }
}
/** Offered: the wizard has mentioned it once and won't again. Written: the form was opened. */
export function markThanks(ref: string, mark: Mark): void {
  const now = marks();
  if (now[ref] === "written") return;
  mkdirSync(dirname(file()), { recursive: true });
  writeFileSync(file(), JSON.stringify({ ...now, [ref]: mark }) + "\n", { mode: 0o600 });
}
export function thanksMarks(): Record<string, Mark> { return existsSync(file()) ? marks() : {}; }
