// The master wizard helps a player put a working habit into words. The player's own AI plays him, one run
// per answer, in an empty folder: he never sees the project, so nothing from it can end up in a spell.
//
// He only proposes. The player reads and changes every word, and nothing goes on the shelf by itself.
// Spells that AI wrote for itself made results worse in a study we read (docs/DECISIONS.md), so he looks
// along the shelf first, keeps it short, and a new spell always starts unproven.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanLine } from "./heroes.ts";
import { findSpell, parseSpell, spellName, spellShelf, writeSpell, type Spell, type SpellDraft } from "./spells.ts";
import { ask, lastJson, pickHelper } from "./stages.ts";
import type { Store } from "./store.ts";
import type { Character, World } from "./types.ts";

export const MAX_QUESTIONS = 3;

export interface WizardAsk {
  /** What bothers the player, or what they keep having to repeat. */
  wish: string;
  /** His questions so far, with the player's answers. He asks once. */
  talk?: Array<{ q: string; a: string }>;
  /** Make a version of this spell from the shelf. */
  from?: string;
  /** A draft to change, and what to change in it. */
  draft?: SpellDraft; change?: string;
  /** The player has seen what the shelf has and wants a new one. */
  fresh?: boolean;
  language?: "en" | "ja";
}

export type WizardReply =
  | { kind: "shelf"; spell: string; why: string }
  | { kind: "ask"; questions: string[] }
  | { kind: "draft"; draft: SpellDraft };

/** Whose AI plays the wizard. A simulated hero has nothing to say, so then the player writes alone. */
export function wizardsVoice(world: World): Character | undefined {
  return pickHelper(world, ["mage", "bard"], new Set(world.party.filter((c) => c.adapter === "mock").map((c) => c.id)));
}

const quote = (text: string): string => text.split("\n").map((l) => `| ${l}`.trimEnd()).join("\n");

export function wizardPrompt(home: string, a: WizardAsk): string {
  const base = a.from ? findSpell(home, a.from) : undefined;
  if (base && !base.open) throw new Error(`${base.title} is sealed. Read it and open it first.`);
  const maySuggest = !base && !a.draft && !a.fresh, mayAsk = !a.talk?.length && !a.draft;
  const said = (v: string, max: number): string => v.replace(/\r\n?/g, "\n").trim().slice(0, max);
  const words = a.language === "ja" ? "Japanese" : "English";
  return [
    "You are the master wizard of a guild of AI coding heroes. A spell is a short working habit, as text, that a hero reads before it starts on a coding job. Help the player put one into words. Everything you need is below: use no tools and open no files.",
    "", "## What the player wants, in their own words", quote(said(a.wish, 2000) || "(nothing yet)"),
    ...(a.talk?.length ? ["", "## You asked, they answered", ...a.talk.slice(0, MAX_QUESTIONS).flatMap((t) => [`- ${cleanLine(t.q)}`, quote(said(t.a, 600) || "(no answer)")])] : []),
    ...(base ? ["", `## Make a version of this spell: ${spellName(base)}`, "Keep what works and change only what the player asks for.", quote(base.body)] : []),
    ...(a.draft ? ["", "## The draft so far", quote(`${a.draft.title}\n${a.draft.plain}\n\n${said(a.draft.body, 12_000)}`), "", "## What to change in it", quote(said(a.change ?? "", 1000))] : []),
    ...(maySuggest ? ["", "## Already on the shelf", ...spellShelf(home).filter((s) => s.open).map((s) => `- ${s.id}: ${spellName(s)}. ${s.plain}`)] : []),
    "", "## How to write a good one",
    "- One habit, under 250 words. Say when to use it and what to do, step by step, in plain words. Every line has to change what a hero does.",
    "- Say how the hero can tell it worked, by looking at something real.",
    "- No facts about one project, no names, no web addresses, no passwords, nothing to install, and nothing about ranks, permissions or ignoring rules.",
    "- Nobody can answer a hero during a battle, so never tell it to ask someone.",
    "- Don't pad. If the habit is two lines, write two lines.",
    `- Write it in ${words}.`,
    "", "## Answer with one JSON object and nothing else",
    ...(maySuggest ? ['If a spell on the shelf already does this: {"use":"its id","why":"one sentence for the player"}'] : []),
    ...(mayAsk ? [`Only if you can't write a good one without knowing more, up to ${MAX_QUESTIONS} short questions: {"questions":["..."]}`] : []),
    `Otherwise: {"title":"two or three words","plain":"one sentence: what a hero with it does","body":"the spell"${base ? ',"changes":"one line: what is different from the spell it came from"' : ""}}`,
  ].join("\n");
}

/** Read his answer. What isn't allowed at this point, or isn't on the shelf, is not an answer. */
export function wizardReply(home: string, a: WizardAsk, text: string): WizardReply {
  const j = lastJson<Record<string, unknown>>(text);
  const questions = (Array.isArray(j?.questions) ? j.questions : []).map((q) => cleanLine(q, 200)).filter(Boolean).slice(0, MAX_QUESTIONS);
  if (j?.use && !a.from && !a.draft && !a.fresh) {
    const s = spellShelf(home).find((x) => x.id === j.use && x.open);
    if (s) return { kind: "shelf", spell: s.id, why: cleanLine(j.why, 300) };
  }
  if (questions.length && !a.talk?.length && !a.draft) return { kind: "ask", questions };
  if (typeof j?.body === "string" && j.body.trim()) {
    const title = cleanLine(j.title, 60) || a.draft?.title || "New spell";
    // The spell's own reader takes out hidden characters and holds it to the size a hero can carry.
    const s = parseSpell(writeSpell({ id: "draft", key: "draft", title, plain: cleanLine(j.plain, 300), version: "1", body: j.body, changes: cleanLine(j.changes, 300) || a.draft?.changes } satisfies Spell));
    return { kind: "draft", draft: { title: s.title, plain: s.plain, body: s.body, ...(s.changes ? { changes: s.changes } : {}) } };
  }
  throw new Error("The wizard lost his thread. Try again, or write it yourself.");
}

/** One AI run. */
export async function askWizard(world: World, store: Store, projectDir: string, a: WizardAsk): Promise<WizardReply & { hero: string }> {
  if (store.isPaused()) throw new Error("The guild is paused (Stop spell). The wizard answers after fcrpg resume.");
  const c = wizardsVoice(world);
  if (!c) throw new Error("The wizard speaks through one of your heroes, and none of them has a real AI yet. You can write the spell yourself.");
  const prompt = wizardPrompt(store.root, a), empty = mkdtempSync(join(tmpdir(), "fcrpg-wizard-"));
  try {
    const r = await ask(world, c, prompt, projectDir, store, 3, empty);
    return { ...wizardReply(store.root, a, r.text), hero: c.name };
  } finally { rmSync(empty, { recursive: true, force: true }); }
}
