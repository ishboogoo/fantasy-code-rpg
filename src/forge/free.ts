// Free online painters. Offline art is the default. Nothing here runs until the player opts in, and then only after
// they see the exact prompt and the destination. No service is ever paid, and no shared key ships.
//
// The code below knows every address it may talk to. The list in assets/forge/free-services.json ships with the game
// and is read from the installed package. It can switch a service off or name a newer model. It cannot add an address.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ForgeKind } from "./ai.ts";
import { LOOK_WORDS, lookSheet } from "./look.ts";
import {
  cacheKey, cloudflareUsedToday, DEFAULT_CLOUDFLARE_CAP, loadConsent, loadPrefs, MAX_CLOUDFLARE_CAP,
  readCache, rememberAlways, takeCloudflareSlot, writeCache,
  type ConsentChoice, type FreeId, type OnlinePrefs,
} from "./online-store.ts";

export type { ConsentChoice, FreeId, OnlinePrefs };
export { DEFAULT_CLOUDFLARE_CAP, MAX_CLOUDFLARE_CAP };

export interface FreeEntry {
  id: FreeId;
  on: boolean;
  /** Which model to ask for. Empty lets the service choose. */
  model: string;
}

/** Used when the packaged list can't be read. Kept equal to assets/forge/free-services.json by a test. */
export const BUILT_IN_LIST: FreeEntry[] = [
  { id: "pollinations", on: true, model: "" },
  { id: "cloudflare", on: true, model: "@cf/black-forest-labs/flux-2-klein-4b" },
  { id: "horde", on: true, model: "" },
];

export const FREE_NAMES: Record<FreeId, string> = { cloudflare: "Cloudflare", pollinations: "Pollinations", horde: "AI Horde" };

const LIST_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "forge", "free-services.json");

export interface PackedList {
  services: FreeEntry[];
  cloudflareDailyCap: number;
  cloudflareDailyCapMax: number;
}

/** Read the list strictly. Anything unknown is skipped; a list with nothing usable is no list. */
export function readFreeList(raw: unknown): FreeEntry[] | undefined {
  const rows = (raw as { services?: unknown } | null)?.services;
  if (!Array.isArray(rows)) return undefined;
  const out: FreeEntry[] = [];
  for (const row of rows.slice(0, 20) as Array<Record<string, unknown> | null>) {
    const known = BUILT_IN_LIST.find((b) => b.id === row?.id);
    if (!known || out.some((e) => e.id === known.id)) continue;
    const model = row!.model;
    // A model name goes into an address or a request body, so only plain names pass.
    const plain = typeof model === "string" && model.length <= 80 && !model.includes("..") && /^(@cf\/)?[A-Za-z0-9][A-Za-z0-9 ._()/-]*$/.test(model);
    if (known.id === "cloudflare" && plain && !model.startsWith("@cf/")) continue;
    out.push({ id: known.id, on: row!.on !== false, model: model === "" ? "" : plain ? model : known.model });
  }
  return out.length ? out : undefined;
}

function capFromList(raw: unknown, key: "cloudflareDailyCap" | "cloudflareDailyCapMax", fallback: number): number {
  const n = Math.floor(Number((raw as Record<string, unknown> | null)?.[key]));
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, MAX_CLOUDFLARE_CAP);
}

/** The packaged list, read from disk. Never fetched from the internet. */
export function localFreeList(): PackedList {
  let raw: unknown;
  try {
    if (existsSync(LIST_FILE)) raw = JSON.parse(readFileSync(LIST_FILE, "utf8"));
  } catch { /* missing or broken: the built-in list works */ }
  const services = readFreeList(raw) ?? BUILT_IN_LIST;
  const capMax = capFromList(raw, "cloudflareDailyCapMax", MAX_CLOUDFLARE_CAP);
  const cap = Math.min(capFromList(raw, "cloudflareDailyCap", DEFAULT_CLOUDFLARE_CAP), capMax);
  return { services, cloudflareDailyCap: cap, cloudflareDailyCapMax: capMax };
}

export interface FreePicture { mime: "image/png" | "image/jpeg" | "image/webp"; bytes: Buffer }

/** What a picture really is, whatever the service calls it. */
export function sniff(bytes: Buffer): FreePicture["mime"] | undefined {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return undefined;
}

const PICTURE_MAX = 6 * 1024 * 1024;
function picture(bytes: Buffer): FreePicture {
  const mime = sniff(bytes);
  if (!mime || bytes.length > PICTURE_MAX) throw new Error("sent something that isn't a picture");
  return { mime, bytes };
}

/** Small free models draw long colour lists as text, so this prompt stays short. The converter does the rest. */
export function freePrompt(kind: ForgeKind, description: string): string {
  const shot = kind === "hero"
    ? "head-and-shoulders portrait of one adult fantasy hero, three-quarter view facing left, large clear face"
    : "one whole fantasy monster, full body, facing right, big simple shapes";
  return `16-bit role-playing game pixel art, ${shot}. ${description.trim().replace(/\s+/g, " ").slice(0, 400)}. `
    + "Bright colours, dark outline, light from the top left, plain solid magenta background, no scenery, no text, no frame. Original design, fully clothed.";
}

export interface ConsentAsk {
  service: FreeId;
  name: string;
  url: string;
  prompt: string;
  extra: string;
}

/** The exact destination and prompt a service would receive. Shown to the player before anything is sent. */
export function destination(id: FreeId, prompt: string, model: string, kind: ForgeKind, env: NodeJS.ProcessEnv): ConsentAsk {
  if (id === "pollinations") {
    const query = pollinationsQuery(model);
    return {
      service: id, name: FREE_NAMES[id], prompt,
      url: `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${query}`,
      extra: "Pollinations receives this prompt in the request URL. No account or key is sent.",
    };
  }
  if (id === "cloudflare") {
    const keys = cloudflareKeys(env);
    const usedModel = model || BUILT_IN_LIST.find((e) => e.id === "cloudflare")!.model;
    const look = usedModel.includes("flux-2") ? lookSheet(kind) : undefined;
    return {
      service: id, name: FREE_NAMES[id], prompt: look ? `${prompt} ${LOOK_WORDS}` : prompt,
      url: `https://api.cloudflare.com/client/v4/accounts/${keys?.account ?? "<your-account>"}/ai/run/${usedModel}`,
      extra: look
        ? "Cloudflare receives this prompt and the game's look sheet, billed to your own Cloudflare account."
        : "Cloudflare receives this prompt, billed to your own Cloudflare account.",
    };
  }
  return {
    service: id, name: FREE_NAMES[id], prompt,
    url: "https://aihorde.net/api/v2/generate/async",
    extra: "AI Horde is keyless. Its terms say keyless prompts and pictures go to a public research dataset.",
  };
}

function pollinationsQuery(model: string): string {
  return new URLSearchParams({ width: "512", height: "512", safe: "true", ...(model ? { model } : {}) }).toString();
}

export interface FreeContext {
  env: NodeJS.ProcessEnv;
  fetch: typeof fetch;
  signal: AbortSignal;
  root: string;
  prefs: OnlinePrefs;
  /** Tell the player what is going on, in plain words. */
  say(text: string): void;
  wait(ms: number): Promise<void>;
  askConsent?(ask: ConsentAsk): Promise<ConsentChoice>;
  now?: number;
}

/**
 * The player's own Cloudflare account for free pictures: account ID, a colon, then the token. It has a name of its own
 * so that a Cloudflare key you already use for other work, maybe on a paid plan, is never picked up without asking.
 */
export const CLOUDFLARE_KEY = "CLOUDFLARE_ART_KEY";
export function cloudflareKeys(env: NodeJS.ProcessEnv): { account: string; token: string } | undefined {
  const [, account, token] = /^([a-f0-9]{32}):([A-Za-z0-9_-]{8,200})$/i.exec((env[CLOUDFLARE_KEY] ?? "").trim()) ?? [];
  return account && token ? { account, token } : undefined;
}

const within = (signal: AbortSignal, ms: number) => AbortSignal.any([signal, AbortSignal.timeout(ms)]);

/** A refusal in plain words. The service's own text is never shown: it could hold a key or anything else. */
function refused(status: number): Error {
  if (status === 401) return new Error("didn't accept the key");
  if (status === 402 || status === 403) return new Error("won't do this for free right now");
  if (status === 429) return new Error("is out of free pictures for now");
  return new Error(`isn't answering (${status})`);
}

const PAINTERS: Record<FreeId, (prompt: string, model: string, kind: ForgeKind, ctx: FreeContext) => Promise<FreePicture>> = {
  async cloudflare(prompt, model, kind, ctx) {
    const keys = cloudflareKeys(ctx.env);
    if (!keys) throw new Error("needs your own free account first");
    const usedModel = model || BUILT_IN_LIST.find((e) => e.id === "cloudflare")!.model;
    const url = `https://api.cloudflare.com/client/v4/accounts/${keys.account}/ai/run/${usedModel}`;
    const headers: Record<string, string> = { authorization: `Bearer ${keys.token}` };
    let body: string | FormData;
    // The FLUX.2 models take a form, with example pictures smaller than 512 by 512; the others take JSON and no examples
    // (Cloudflare's docs, December 2026).
    if (usedModel.includes("flux-2")) {
      const look = lookSheet(kind);
      body = new FormData();
      body.append("prompt", look ? `${prompt} ${LOOK_WORDS}` : prompt); body.append("width", "768"); body.append("height", "768");
      if (look) body.append("input_image_0", new Blob([new Uint8Array(look)], { type: "image/png" }), "look.png");
    } else { headers["content-type"] = "application/json"; body = JSON.stringify({ prompt }); }
    const res = await ctx.fetch(url, { method: "POST", headers, body, signal: within(ctx.signal, 60_000) });
    if (!res.ok) throw refused(res.status);
    if (/^image\//.test(res.headers.get("content-type") ?? "")) return picture(Buffer.from(await res.arrayBuffer()));
    const json = await res.json() as { result?: { image?: string } };
    if (!json.result?.image) throw new Error("sent no picture");
    return picture(Buffer.from(json.result.image, "base64"));
  },
  async pollinations(prompt, model, _kind, ctx) {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${pollinationsQuery(model)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await ctx.fetch(url, { signal: within(ctx.signal, 90_000) });
      if (res.ok) return picture(Buffer.from(await res.arrayBuffer()));
      // Free Classic allows one picture every 45 seconds per network. Wait once, then say so.
      if (res.status === 402 && attempt === 0) {
        const waitSec = Math.min(60, Math.max(1, Number(res.headers.get("retry-after")) || 45));
        ctx.say(`Pollinations allows one free picture every 45 seconds. Waiting ${waitSec} seconds.`);
        await ctx.wait(waitSec * 1000);
        if (ctx.signal.aborted) throw new Error("was stopped");
        continue;
      }
      if (res.status === 402) throw new Error("is busy: free pictures are one every 45 seconds");
      throw refused(res.status);
    }
    throw new Error("is busy: free pictures are one every 45 seconds");
  },
  async horde(prompt, model, _kind, ctx) {
    const base = "https://aihorde.net/api/v2/generate";
    const headers = { "content-type": "application/json", apikey: "0000000000", "client-agent": "fantasy-code-rpg:1:github.com/ishboogoo/fantasy-code-rpg" };
    const start = await ctx.fetch(`${base}/async`, {
      method: "POST", headers, signal: within(ctx.signal, 20_000),
      body: JSON.stringify({ prompt, params: { width: 512, height: 512, steps: 20, n: 1 }, nsfw: false, censor_nsfw: true, /* always so without an account; say it plainly */ shared: true, r2: false, ...(model ? { models: [model] } : {}) }),
    });
    if (!start.ok) throw refused(start.status);
    const id = String((await start.json() as { id?: string }).id ?? "");
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) throw new Error("didn't take the request");
    // The volunteers' queue drops a request after ten minutes, so waiting longer is pointless.
    const until = Date.now() + 10 * 60_000;
    let done = false;
    try {
      while (Date.now() < until) {
        await ctx.wait(5000);
        if (ctx.signal.aborted) throw new Error("was stopped");
        const check = await ctx.fetch(`${base}/check/${id}`, { headers, signal: within(ctx.signal, 20_000) });
        if (!check.ok) { if (check.status === 429) continue; throw refused(check.status); }
        const now = await check.json() as { done?: boolean; faulted?: boolean; is_possible?: boolean; wait_time?: number; queue_position?: number };
        if (now.faulted) throw new Error("dropped the request");
        if (now.is_possible === false) throw new Error("has no volunteer for this right now");
        if (now.done) { done = true; break; }
        const left = Math.ceil(Number(now.wait_time ?? 0) / 60);
        ctx.say(left > 1 ? `AI Horde is run by volunteers. About ${left} minutes left, by its own guess.` : "AI Horde is nearly there.");
      }
      if (!done) throw new Error("took longer than ten minutes");
      const res = await ctx.fetch(`${base}/status/${id}`, { headers, signal: within(ctx.signal, 60_000) });
      if (!res.ok) throw refused(res.status);
      const made = (await res.json() as { generations?: Array<{ img?: string; censored?: boolean }> }).generations?.[0];
      if (!made?.img || made.censored) throw new Error(made?.censored ? "filtered the picture out" : "sent no picture");
      // r2: false asks for the picture itself. A link instead would mean visiting an address the game doesn't know.
      if (/^https?:/.test(made.img)) throw new Error("sent a link instead of a picture");
      return picture(Buffer.from(made.img, "base64"));
    } finally {
      // Give the place in the queue back when the player stops waiting.
      if (!done) void ctx.fetch(`${base}/status/${id}`, { method: "DELETE", headers, signal: AbortSignal.timeout(5000) }).catch(() => undefined);
    }
  },
};

export interface FreeResult { picture?: FreePicture; service?: FreeId; message: string; cached?: boolean; needConsent?: ConsentAsk }

function enabledPainters(prefs: OnlinePrefs, env: NodeJS.ProcessEnv, list: FreeEntry[]): FreeEntry[] {
  const ready = list.filter((e) => {
    if (!e.on) return false;
    if (e.id === "pollinations") return prefs.online;
    if (e.id === "cloudflare") return prefs.online && prefs.cloudflare && !!cloudflareKeys(env);
    if (e.id === "horde") return prefs.online && prefs.horde;
    return false;
  });
  // The player's own Cloudflare account, when they turned it on, goes first because it can take the look sheet.
  return (["cloudflare", "pollinations", "horde"] as const).map((id) => ready.find((e) => e.id === id)).filter((e): e is FreeEntry => !!e);
}

async function allowed(entry: FreeEntry, ask: ConsentAsk, ctx: FreeContext): Promise<boolean> {
  if (loadConsent(ctx.root).always[entry.id]) return true;
  if (!ctx.askConsent) return false;
  const choice = await ctx.askConsent(ask);
  if (choice === "always") { rememberAlways(ctx.root, entry.id); return true; }
  if (choice === "cancel") throw new Error("cancelled");
  return choice === "once";
}

/** Ask the opted-in free services until one paints something. Offline art stays the default. It never goes on to a paid one. */
export async function paintFree(kind: ForgeKind, description: string, opts: Partial<FreeContext> & { root: string }): Promise<FreeResult> {
  const packed = localFreeList();
  const prefs = opts.prefs ?? loadPrefs(opts.root, packed.cloudflareDailyCapMax);
  if (!prefs.online) return { message: "Free online painters are off. The game's own art is the default." };
  const signal = opts.signal ?? new AbortController().signal;
  const ctx: FreeContext = {
    env: opts.env ?? process.env, fetch: opts.fetch ?? fetch, signal, root: opts.root, prefs,
    say: opts.say ?? (() => undefined),
    askConsent: opts.askConsent, now: opts.now,
    wait: opts.wait ?? ((ms) => new Promise((done) => { const timer = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(timer); done(); }, { once: true }); })),
  };
  const missed: string[] = [];
  const prompt = freePrompt(kind, description);
  const list = enabledPainters(prefs, ctx.env, packed.services);
  if (!list.length) return { message: "No free online painter is switched on. Pollinations is the keyless one; Cloudflare needs your own account; AI Horde stays off until you turn it on." };

  for (const entry of list) {
    if (ctx.signal.aborted) break;
    const key = cacheKey(entry.id, kind, prompt, entry.model);
    const cached = readCache(ctx.root, key);
    if (cached) return { picture: cached, service: entry.id, cached: true, message: `Painted for free by ${FREE_NAMES[entry.id]}. (from the local cache)` };

    if (entry.id === "cloudflare") {
      const cap = Math.min(prefs.cloudflareCap, packed.cloudflareDailyCapMax);
      if (cloudflareUsedToday(ctx.root, ctx.now) >= cap) {
        missed.push(`Cloudflare has reached today's cap of ${cap} pictures.`);
        continue;
      }
    }

    const ask = destination(entry.id, prompt, entry.model, kind, ctx.env);
    try {
      if (!(await allowed(entry, ask, ctx))) {
        if (ctx.signal.aborted) break;
        if (!ctx.askConsent) return { needConsent: ask, message: `Waiting for permission to send this prompt to ${FREE_NAMES[entry.id]}.` };
        missed.push(`${FREE_NAMES[entry.id]} was not sent anything.`);
        continue;
      }
    } catch (e) {
      if (e instanceof Error && e.message === "cancelled") return { message: "Stopped. Nothing was sent." };
      throw e;
    }

    if (entry.id === "cloudflare") {
      const cap = Math.min(prefs.cloudflareCap, packed.cloudflareDailyCapMax);
      if (takeCloudflareSlot(ctx.root, cap, ctx.now) === undefined) {
        missed.push(`Cloudflare has reached today's cap of ${cap} pictures.`);
        continue;
      }
    }

    ctx.say(`Asking ${FREE_NAMES[entry.id]}…`);
    try {
      const made = await PAINTERS[entry.id](prompt, entry.model, kind, ctx);
      writeCache(ctx.root, key, made);
      const before = missed.length ? ` ${missed.join(" ")}` : "";
      return { picture: made, service: entry.id, message: `Painted for free by ${FREE_NAMES[entry.id]}.${before}` };
    } catch (e) {
      if (ctx.signal.aborted) break;
      const why = e instanceof Error && e.name === "Error" ? e.message : e instanceof Error && e.name === "TimeoutError" ? "took too long" : "couldn't be reached";
      missed.push(`${FREE_NAMES[entry.id]} ${why}.`);
    }
  }
  if (ctx.signal.aborted) return { message: "Stopped. Nothing was made." };
  return { message: missed.join(" ") || "No free service is switched on right now." };
}
