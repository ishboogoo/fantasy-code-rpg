// Local files for free online painters: opt-in, per-service consent, Cloudflare's daily cap, and a picture cache.
// Everything stays under the guild folder on this computer. Nothing here talks to the internet.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type FreeId = "cloudflare" | "pollinations" | "horde";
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

function file(root: string, name: string): string {
  return join(root, name);
}

function readJson(path: string): unknown {
  if (!existsSync(path)) return undefined;
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { return undefined; }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

export function clampCloudflareCap(value: unknown, max = MAX_CLOUDFLARE_CAP): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_CLOUDFLARE_CAP;
  return Math.max(1, Math.min(max, n));
}

export function loadPrefs(root: string, capMax = MAX_CLOUDFLARE_CAP): OnlinePrefs {
  const raw = readJson(file(root, "forge-online.json")) as Partial<OnlinePrefs> | undefined;
  return {
    online: raw?.online === true,
    cloudflare: raw?.cloudflare === true,
    horde: raw?.horde === true,
    cloudflareCap: clampCloudflareCap(raw?.cloudflareCap ?? DEFAULT_CLOUDFLARE_CAP, capMax),
  };
}

export function savePrefs(root: string, patch: Partial<OnlinePrefs>, capMax = MAX_CLOUDFLARE_CAP): OnlinePrefs {
  const next = { ...loadPrefs(root, capMax), ...patch };
  next.online = next.online === true;
  next.cloudflare = next.cloudflare === true;
  next.horde = next.horde === true;
  next.cloudflareCap = clampCloudflareCap(next.cloudflareCap, capMax);
  writeJson(file(root, "forge-online.json"), next);
  return next;
}

export function loadConsent(root: string): ConsentBook {
  const raw = readJson(file(root, "forge-consent.json")) as ConsentBook | undefined;
  const always: ConsentBook["always"] = {};
  for (const id of ["cloudflare", "pollinations", "horde"] as const) {
    if (raw?.always?.[id] === true) always[id] = true;
  }
  return { always };
}

export function rememberAlways(root: string, service: FreeId): ConsentBook {
  const book = loadConsent(root);
  book.always[service] = true;
  writeJson(file(root, "forge-consent.json"), book);
  return book;
}

export function forgetAlways(root: string, service?: FreeId): ConsentBook {
  const book = loadConsent(root);
  if (service) delete book.always[service];
  else book.always = {};
  writeJson(file(root, "forge-consent.json"), book);
  return book;
}

function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function cloudflareUsedToday(root: string, now = Date.now()): number {
  const raw = readJson(file(root, "forge-cloudflare-day.json")) as { day?: string; count?: number } | undefined;
  return raw?.day === utcDay(now) ? Math.max(0, Math.floor(Number(raw.count) || 0)) : 0;
}

/** Count one Cloudflare request. Returns the new total, or undefined if today's cap is already used. */
export function takeCloudflareSlot(root: string, cap: number, now = Date.now()): number | undefined {
  const used = cloudflareUsedToday(root, now);
  if (used >= cap) return undefined;
  const count = used + 1;
  writeJson(file(root, "forge-cloudflare-day.json"), { day: utcDay(now), count });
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
