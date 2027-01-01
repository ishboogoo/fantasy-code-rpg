// Local files for free online painters: opt-in, per-service consent, Cloudflare's daily cap, and a picture cache.
// Your switches and answers are kept in your own config folder, one entry per project, like trust.json. The count is
// kept there too, for all projects together, because it is your one Cloudflare account that has the limit.
// Several game windows may be open, so every change goes through shared-file.ts. In doubt, a painter stays off.
// Only finished pictures are kept with the guild. Nothing here talks to the internet.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { changeShared, readShared } from "../shared-file.ts";
import { configDir, folderKey } from "../trust.ts";

export type FreeId = "cloudflare" | "horde";
export type ConsentChoice = "once" | "always" | "cancel";

export const DEFAULT_CLOUDFLARE_CAP = 60;
/** Cloudflare's free tier is about 90 pictures a day. The game never lets the cap reach that. */
export const MAX_CLOUDFLARE_CAP = 89;

export interface OnlinePrefs {
  /** Free online painters. Off until the player opts in. */
  online: boolean;
  /** The player's own Cloudflare account. Off until they turn it on. */
  cloudflare: boolean;
  /** AI Horde. Off until the player turns it on after the public-dataset warning. */
  horde: boolean;
  cloudflareCap: number;
}

export interface ConsentBook {
  always: Partial<Record<FreeId, boolean>>;
}

const DEFAULT_PREFS: OnlinePrefs = { online: false, cloudflare: false, horde: false, cloudflareCap: DEFAULT_CLOUDFLARE_CAP };

const answersFile = (): string => join(configDir(), "forge-online.json");
const dayFile = (): string => join(configDir(), "forge-cloudflare-day.json");

function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return undefined; }
}

/** What the player chose for one guild. `root` is its .fcrpg folder. */
type Answers = Partial<OnlinePrefs> & Partial<ConsentBook>;

const everyAnswer = (raw: unknown): Record<string, Answers> => raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, Answers> : {};
const project = (root: string): string => folderKey(dirname(root));

function answers(root: string): Answers {
  // An unreadable file means no permission was given.
  try { return everyAnswer(readShared(answersFile()))[project(root)] ?? {}; } catch { return {}; }
}

/** Change one project's answers. `patch` sees them as they are saved at that moment. */
function keepAnswers(root: string, patch: (mine: Answers) => Answers): Answers {
  let mine: Answers = {};
  changeShared(answersFile(), {}, (saved) => {
    const all = everyAnswer(saved), key = project(root);
    mine = { ...all[key], ...patch(all[key] ?? {}) };
    return { ...all, [key]: mine };
  });
  return mine;
}

export function clampCloudflareCap(value: unknown, max = MAX_CLOUDFLARE_CAP): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_CLOUDFLARE_CAP;
  return Math.max(1, Math.min(max, n));
}

function prefsIn(raw: Answers, capMax: number): OnlinePrefs {
  return {
    online: raw.online === true,
    cloudflare: raw.cloudflare === true,
    horde: raw.horde === true,
    cloudflareCap: clampCloudflareCap(raw.cloudflareCap ?? DEFAULT_CLOUDFLARE_CAP, capMax),
  };
}

function consentIn(raw: Answers): ConsentBook {
  const always: ConsentBook["always"] = {};
  for (const id of ["cloudflare", "horde"] as const) {
    if (raw.always?.[id] === true) always[id] = true;
  }
  return { always };
}

export function loadPrefs(root: string, capMax = MAX_CLOUDFLARE_CAP): OnlinePrefs { return prefsIn(answers(root), capMax); }

/** Save the switches. `askAgain` takes back an "always" in the same step, so it can't be saved without it. */
export function savePrefs(root: string, patch: Partial<OnlinePrefs>, capMax = MAX_CLOUDFLARE_CAP, askAgain?: FreeId): OnlinePrefs {
  return prefsIn(keepAnswers(root, (mine) => {
    const { always } = consentIn(mine);
    if (askAgain) delete always[askAgain];
    return { ...prefsIn({ ...prefsIn(mine, capMax), ...patch }, capMax), always };
  }), capMax);
}

export function loadConsent(root: string): ConsentBook { return consentIn(answers(root)); }

export function rememberAlways(root: string, service: FreeId): ConsentBook {
  return consentIn(keepAnswers(root, (mine) => ({ always: { ...consentIn(mine).always, [service]: true } })));
}

export function forgetAlways(root: string, service?: FreeId): ConsentBook {
  return consentIn(keepAnswers(root, (mine) => {
    const { always } = consentIn(mine);
    if (service) delete always[service];
    return { always: service ? always : {} };
  }));
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

interface DayCount { day: string; count: number; /** The count of a later day, from before the clock was set back. */ later?: { day: string; count: number } }

/**
 * The record that counts at this moment. In doubt the day is full, never empty, and it starts again tomorrow: for a
 * damaged record, and for one more than a day ahead, left by a clock that was wrong. A record of the day that is just
 * about to begin stays as it is, so a clock set back around midnight can't empty it. A record that had to make way is
 * kept beside the new one, and counts again when its day comes.
 */
function countAt(raw: unknown, now = Date.now()): DayCount {
  const today = utcDay(now), full = { day: today, count: MAX_CLOUDFLARE_CAP };
  if (raw === undefined) return { day: today, count: 0 };
  const sound = (x: unknown): { day: string; count: number } | undefined => {
    const { day, count } = (x ?? {}) as { day?: unknown; count?: unknown };
    // A day that is in the calendar, and a whole number. The game writes nothing else.
    const real = typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) && utcDay(Date.parse(day)) === day;
    return real && Number.isSafeInteger(count) && (count as number) >= 0 ? { day, count: count as number } : undefined;
  };
  const saved = sound(raw), later = sound((raw as DayCount | null)?.later);
  if (!saved) return full;
  if (saved.day > utcDay(now + 86_400_000)) return { ...full, later: later ?? saved };
  if (saved.day >= today) return { ...saved, ...(later ? { later } : {}) };
  return later?.day === today ? later : { day: today, count: 0, ...(later && later.day > today ? { later } : {}) };
}

export function cloudflareUsedToday(now?: number): number {
  try { return countAt(readShared(dayFile()), now).count; } catch { return MAX_CLOUDFLARE_CAP; }
}

/** True when today's cap is used up. A record that is damaged or far ahead gets today's date, so it ends tomorrow. */
export function cloudflareFull(cap: number, now?: number): boolean {
  if (cloudflareUsedToday(now) < cap) return false;
  const stands = (saved: unknown): boolean => isDeepStrictEqual(saved, countAt(saved, now));
  let sound = false;
  try { sound = stands(readShared(dayFile())); } catch { /* damaged */ }
  if (!sound) try { changeShared(dayFile(), null, (saved) => stands(saved) ? undefined : countAt(saved, now)); } catch { /* still full */ }
  return true;
}

/**
 * Count one Cloudflare request. Returns the new total, or undefined if today's cap is already used.
 * Throws when the request can't be counted, and then it must not be sent. The clock is read once it's this window's
 * turn, because a window that had to wait may begin on one day and count on the next.
 */
export function takeCloudflareSlot(cap: number, now?: number): number | undefined {
  let slot: number | undefined;
  changeShared(dayFile(), null, (saved) => {
    const counts = countAt(saved, now);
    if (counts.count < cap) slot = ++counts.count;
    return counts;
  });
  return slot;
}

export function cacheKey(service: FreeId, kind: string, prompt: string, model: string): string {
  return createHash("sha256").update(`${service}\n${kind}\n${model}\n${prompt}`).digest("hex");
}

export interface CachedPicture { mime: "image/png" | "image/jpeg" | "image/webp"; bytes: Buffer }

export function readCache(root: string, key: string): CachedPicture | undefined {
  const path = join(root, "forge-cache", `${key}.json`);
  const raw = readJson(path) as { mime?: string; bytes?: string } | undefined;
  if (!raw?.bytes || (raw.mime !== "image/png" && raw.mime !== "image/jpeg" && raw.mime !== "image/webp")) return undefined;
  return { mime: raw.mime, bytes: Buffer.from(raw.bytes, "base64") };
}

export function writeCache(root: string, key: string, picture: CachedPicture): void {
  const dir = join(root, "forge-cache");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${key}.json`), JSON.stringify({ mime: picture.mime, bytes: picture.bytes.toString("base64") }) + "\n", { mode: 0o600 });
}

export { DEFAULT_PREFS };
