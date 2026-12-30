// The victory clip: what a short video of a won battle may show.
//
// The page draws the video from this and nothing else. A project's name, a quest's name, the player's own words
// and file names leave here only when the player's switch for that one is on, so a video can't show a name the
// player didn't choose to show. Commands, web addresses, searches and what heroes said never leave here at all.

import { existsSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { isPractice } from "./practice.ts";
import type { Store } from "./store.ts";
import type { World } from "./types.ts";

export interface ClipShow { project?: boolean; quest?: boolean; request?: boolean; files?: boolean }
/** One moment of the fight. `hp` is the enemy's health after it. */
export type ClipBeat =
  | { kind: "move"; hero: string; move: string; file?: string }
  | { kind: "block"; hero: string }
  | { kind: "hit" | "heal"; hero?: string; hp: number; by: number }
  | { kind: "combo"; id: string; hero?: string }
  | { kind: "form"; stage: number }
  | { kind: "final"; hp: number; by: number };
export interface ClipFoe { id: string; kind: string; stage: number; role: string; custom: string | null }
export interface Clip {
  heroes: string[];
  foe: { level: number; hp: number; maxHp: number; fleet: ClipFoe[] };
  beats: ClipBeat[];
  met: number; of: number;
  /** Conditions only the player can judge, while the work still waits at the Vault. */
  waits: number;
  xp: Record<string, number>; promotions: string[];
  /** Simulated heroes: the video says so, because a practice win is not real work. */
  practice: boolean;
  project?: string; quest?: string; request?: string;
}

/** Few enough moments for a video of about 15 seconds. */
export const BEATS = 7;
const MOVES = new Set(["SCAN", "FORGE", "TRIAL", "CAST", "SCRY", "SUMMON", "INVOKE", "USE"]);
type Event = Record<string, unknown> & { type?: string; battle?: string };

/** One battle's lines from the event file. A hero's moves carry no battle id: they come from the Gatekeeper. */
function eventsOf(file: string, battle: string, quest: string): Event[] {
  if (!existsSync(file)) return [];
  const out: Event[] = [];
  let on = false;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!on && !line.includes(battle)) continue;
    let e: Event;
    try { e = JSON.parse(line) as Event; } catch { continue; }
    if (e.battle === battle && e.type === "battle_start") { on = true; out.length = 0; }
    if (!on) continue;
    if (e.battle === battle || (e.type === "action" && e.battle === undefined && (e.quest === undefined || e.quest === quest))) out.push(e);
    if (e.battle === battle && e.type === "battle_end") break;
  }
  return out;
}

const num = (v: unknown, or = 0): number => typeof v === "number" && Number.isFinite(v) ? v : or;
const str = (v: unknown): string => typeof v === "string" ? v : "";

/** The last part of a path that a hero wrote to. The folders above it can name a client or a person. */
function fileOf(target: string): string | undefined {
  const name = target.split(/[\\/]/).pop()?.replace(/^…/, "") ?? "";
  return name && name !== "files" && name !== "." ? name.slice(0, 40) : undefined;
}

/** The moments worth a second each, still in the order they happened. */
export function pickBeats(all: ClipBeat[], most = BEATS): ClipBeat[] {
  const seen = new Map<string, number>();
  const worth = all.map((b, i) => {
    const key = b.kind === "move" ? `${b.hero} ${b.move}` : b.kind, again = seen.get(key) ?? 0;
    seen.set(key, again + 1);
    const base = b.kind === "hit" ? 8 : b.kind === "form" ? 7 : b.kind === "combo" ? 6 : b.kind === "block" ? 5 : b.kind === "heal" ? 4
      : b.kind === "move" ? (b.move === "FORGE" ? 3 : b.move === "TRIAL" ? 2.5 : 2) : 0;
    return { b, i, worth: base - again * 1.5 };
  });
  return worth.sort((x, y) => y.worth - x.worth || x.i - y.i).slice(0, most).sort((x, y) => x.i - y.i).map((x) => x.b);
}

export function victoryClip(world: World, store: Store, id: string, show: ClipShow = {}): Clip {
  const b = world.battles.find((x) => x.id === id);
  if (!b || b.verdict.outcome !== "victory" || b.review === "undone") throw new Error("Only a victory you haven't undone makes a clip.");
  const quest = world.enemies.find((e) => e.id === b.enemyId);
  const events = eventsOf(store.eventsFile, b.id, b.enemyId);
  const start = (events.find((e) => e.type === "battle_start")?.quest ?? {}) as Record<string, unknown>;
  const maxHp = Math.max(1, num(start.maxHp, quest?.criteria.length ?? 1));
  const fought = Math.min(maxHp, num(start.hp, maxHp));

  const beats: ClipBeat[] = [], copies = new Map<string, number>();
  let hp = fought, final: ClipBeat | undefined;
  for (const e of events) {
    const hero = str(e.hero);
    if (e.type === "action" && hero) {
      if (e.allowed === false) { beats.push({ kind: "block", hero }); continue; }
      const move = MOVES.has(str(e.move)) ? str(e.move) : "USE";
      const file = show.files === true && move === "FORGE" ? fileOf(str(e.target)) : undefined;
      const last = beats.at(-1);
      // The same move on the same file again, or ten reads in a row, is one moment.
      if (last?.kind === "move" && last.hero === hero && last.move === move && last.file === file) continue;
      beats.push({ kind: "move", hero, move, ...(file ? { file } : {}) });
    } else if (e.type === "progress") {
      // As on the battle screen: with two approaches at once, the enemy's health is the best one's.
      copies.set(str(e.copy), num(e.hp, hp));
      const best = Math.min(...copies.values()), by = hp - best;
      if (by) beats.push({ kind: by > 0 ? "hit" : "heal", hero: hero || undefined, hp: best, by: Math.abs(by) });
      hp = best;
    } else if (e.type === "combo") { if (b.combos?.some((c) => c.id === e.id && c.ok)) beats.push({ kind: "combo", id: str(e.id), hero: hero || undefined }); } // a combo that broke is no highlight
    else if (e.type === "evolution") beats.push({ kind: "form", stage: num(e.stage) });
    else if (e.type === "verdict") { const left = Math.max(0, num(e.hp)); final = { kind: "final", hp: left, by: Math.max(0, hp - left) }; }
  }
  final ??= { kind: "final", hp: 0, by: hp };
  // Conditions only the player could judge were still open at the verdict. Keeping the work met them.
  if (b.review === "kept" && final.kind === "final" && final.hp > 0) final = { kind: "final", hp: 0, by: final.by + final.hp };

  const stage = num(start.stage), kind = str(start.kind) || b.kind || quest?.kind || "slime";
  const crew = Array.isArray(start.fleet) ? start.fleet as Array<Record<string, unknown>> : [];
  const fleet = crew.length ? crew.slice(0, 5).map((m) => ({ id: str(m.id), kind: str(m.kind) || kind, stage: num(m.stage), role: str(m.role) || "boss", custom: str(m.custom) || null }))
    : [{ id: b.enemyId, kind, stage, role: "boss", custom: null }];
  for (const m of fleet) if (m.role === "boss") { m.stage = Math.max(m.stage, stage); m.custom ??= quest?.custom ?? null; }
  const conditions = quest?.criteria ?? [];
  return {
    heroes: b.party.map((p) => p.characterId).filter((h) => world.party.some((c) => c.id === h)),
    foe: { level: num(start.level, quest?.level ?? 1), hp: fought, maxHp, fleet },
    beats: [...pickBeats(beats), final],
    met: conditions.filter((k) => k.met).length, of: conditions.length,
    waits: b.review === "pending" ? (b.awaitingYou ?? []).length : 0,
    xp: b.xpAwarded, promotions: b.promotions,
    practice: isPractice(world),
    ...(show.project === true ? { project: basename(dirname(store.root)) } : {}),
    ...(show.quest === true && quest ? { quest: quest.name } : {}),
    ...(show.request === true && quest ? { request: (quest.request ?? quest.description).replace(/\s+/g, " ").trim().slice(0, 240) } : {}),
  };
}
