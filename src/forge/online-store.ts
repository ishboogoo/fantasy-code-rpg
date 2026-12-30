// Local files for free online painters: opt-in, per-service consent, Cloudflare's daily cap, and a picture cache.
// Your switches and answers are kept in your own config folder, one entry per project, like trust.json. The count is
// kept there too, for all projects together, because it is your one Cloudflare account that has the limit.
// Only finished pictures are kept with the guild. Nothing here talks to the internet.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
}

/** What the player chose for one guild. `root` is its .fcrpg folder. */
type Answers = Partial<OnlinePrefs> & Partial<ConsentBook>;

function allAnswers(): Record<string, Answers> {
  const raw = readJson(answersFile());
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, Answers> : {};
}

function answers(root: string): Answers {
  return allAnswers()[folderKey(dirname(root))] ?? {};
}

function keepAnswers(root: string, patch: Answers): void {
  const all = allAnswers(), project = folderKey(dirname(root));
  writeJson(answersFile(), { ...all, [project]: { ...all[project], ...patch } });
}

export function clampCloudflareCap(value: unknown, max = MAX_CLOUDFLARE_CAP): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_CLOUDFLARE_CAP;
  return Math.max(1, Math.min(max, n));
}

export function loadPrefs(root: string, capMax = MAX_CLOUDFLARE_CAP): OnlinePrefs {
  const raw = answers(root);
  return {
    online: raw.online === true,
    cloudflare: raw.cloudflare === true,
    horde: raw.horde === true,
    cloudflareCap: clampCloudflareCap(raw.cloudflareCap ?? DEFAULT_CLOUDFLARE_CAP, capMax),
  };
}

export function savePrefs(root: string, patch: Partial<OnlinePrefs>, capMax = MAX_CLOUDFLARE_CAP): OnlinePrefs {
  const next = { ...loadPrefs(root, capMax), ...patch };
  next.online = next.online === true;
  next.cloudflare = next.cloudflare === true;
  next.horde = next.horde === true;
  next.cloudflareCap = clampCloudflareCap(next.cloudflareCap, capMax);
  keepAnswers(root, next);
  return next;
}

export function loadConsent(root: string): ConsentBook {
  const said = answers(root).always;
  const always: ConsentBook["always"] = {};
  for (const id of ["cloudflare", "horde"] as const) {
    if (said?.[id] === true) always[id] = true;
  }
  return { always };
}

export function rememberAlways(root: string, service: FreeId): ConsentBook {
  const book = loadConsent(root);
  book.always[service] = true;
  keepAnswers(root, book);
  return book;
}

export function forgetAlways(root: string, service?: FreeId): ConsentBook {
  const book = loadConsent(root);
  if (service) delete book.always[service];
  else book.always = {};
  keepAnswers(root, book);
  return book;
}

function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function cloudflareUsedToday(now = Date.now()): number {
  const raw = readJson(dayFile()) as { day?: string; count?: number } | undefined;
  return raw?.day === utcDay(now) ? Math.max(0, Math.floor(Number(raw.count) || 0)) : 0;
}

/** Count one Cloudflare request. Returns the new total, or undefined if today's cap is already used. */
export function takeCloudflareSlot(cap: number, now = Date.now()): number | undefined {
  const used = cloudflareUsedToday(now);
  if (used >= cap) return undefined;
  const count = used + 1;
  writeJson(dayFile(), { day: utcDay(now), count });
  return count;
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
  writeJson(join(dir, `${key}.json`), { mime: picture.mime, bytes: picture.bytes.toString("base64") });
}

export { DEFAULT_PREFS };
