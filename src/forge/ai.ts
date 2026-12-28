// Mode A: AI Art Forge. Builds a locked 16-bit JRPG prompt, calls the player's own
// OpenAI or Gemini image API with fetch, then runs the deterministic converter.

import { convertImage, evolveEnemy, type Sprite } from "./convert.ts";
import { LOOK_WORDS, lookSheet } from "./look.ts";
import { loadPalette } from "./palette.ts";
import { checkStyle } from "./style.ts";
import { isPng } from "./png.ts";

// Image models get retired. When AI mode always falls back, check the providers' deprecation pages first:
// https://developers.openai.com/api/docs/deprecations and https://ai.google.dev/gemini-api/docs/deprecations
export const OPENAI_IMAGE_MODEL = "gpt-image-2.5-flare";
export const GEMINI_IMAGE_MODEL = "gemini-3.1-flash-image";

const NAMES = { openai: "OpenAI", gemini: "Google" } as const;

export type ForgeKind = "hero" | "enemy";

export interface AiKeys {
  openai?: string;
  gemini?: string;
}

export interface AiResult {
  ok: boolean;
  message: string;
  provider?: "openai" | "gemini";
  image?: Buffer;
  /** A monster's first stage. */
  sprite?: Sprite;
  /** A hero's face. Battle bodies are always the game's own (docs/character-art-journey.md, 14 and 15). */
  portrait?: Sprite;
  stages?: [Sprite, Sprite, Sprite];
}

export function imageKeys(env: NodeJS.ProcessEnv = process.env): AiKeys {
  return {
    openai: env.OPENAI_API_KEY || undefined,
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.GOOGLE_GENAI_API_KEY || undefined,
  };
}

export function hasImageKey(env: NodeJS.ProcessEnv = process.env): boolean {
  const k = imageKeys(env);
  return !!(k.openai || k.gemini);
}

export function stylePrompt(kind: ForgeKind, description: string): string {
  const pal = loadPalette();
  const ramps = Object.entries(pal.ramps).map(([n, cols]) => `${n}: ${cols.join(" ")}`).join("; ");
  const size = kind === "hero" ? "head-and-shoulders portrait of one adult hero, three-quarter view facing left, the face large and clear, readable at 64x64 pixels"
    : "one whole monster facing right toward the heroes, big simple shapes, readable at 64x64 pixels";
  return [
    "16-bit late-SNES Japanese RPG pixel art, original design, never a copy of an existing game.",
    "Bright enough to read on a dark battlefield. Top-left key light, 3 to 4 shaded tones per surface, coloured outlines, clean silhouette.",
    "Solid chroma background (pure magenta #FF00FF) or fully transparent. No scenery, no text, no UI.",
    size + ".",
    "Limited palette only: " + ramps + ".",
    kind === "hero"
      ? "Adult, glamorous 90s JRPG styling, never explicit."
      : "Match Fantasy Code RPG monster proportions. Folklore creature, readable at small size.",
    "Subject: " + description.trim(),
  ].join(" ");
}

async function readImageBytes(res: Response): Promise<Buffer> {
  const buf = Buffer.from(await res.arrayBuffer());
  if (isPng(buf)) return buf;
  throw new Error("The image API did not return a PNG.");
}

async function openaiImage(prompt: string, look: Buffer | undefined, key: string, fetchFn: typeof fetch): Promise<Buffer> {
  // Example pictures only go to the edits address: https://developers.openai.com/api/reference/resources/images/methods/edit
  const res = await fetchFn(`https://api.openai.com/v1/images/${look ? "edits" : "generations"}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: OPENAI_IMAGE_MODEL, prompt, size: "1024x1024", output_format: "png", n: 1,
      ...(look ? { images: [{ image_url: `data:image/png;base64,${look.toString("base64")}` }] } : {}),
    }),
  });
  const json = await res.json() as { data?: Array<{ b64_json?: string; url?: string }>; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message || `OpenAI image API failed (${res.status}).`);
  const row = json.data?.[0];
  if (row?.b64_json) return Buffer.from(row.b64_json, "base64");
  if (row?.url) return readImageBytes(await fetchFn(row.url));
  throw new Error("OpenAI returned no image.");
}

async function geminiImage(prompt: string, look: Buffer | undefined, key: string, fetchFn: typeof fetch): Promise<Buffer> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODEL}:generateContent`;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, ...(look ? [{ inline_data: { mime_type: "image/png", data: look.toString("base64") } }] : [])] }],
      // Without a type, Gemini returns opaque pictures as JPEG, which the converter can't read.
      generationConfig: { responseModalities: ["TEXT", "IMAGE"], responseFormat: { image: { mimeType: "IMAGE_PNG" } } },
    }),
  });
  const json = await res.json() as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } }> } }>;
  };
  if (!res.ok) throw new Error(json.error?.message || `Gemini image API failed (${res.status}).`);
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  for (const p of parts) {
    const data = p.inlineData?.data ?? p.inline_data?.data;
    if (data) return Buffer.from(data, "base64");
  }
  throw new Error("Gemini returned no image.");
}

/** Turn a painted PNG into game art, or say in plain words why it doesn't fit. */
export function fitPicture(kind: ForgeKind, image: Buffer, painter: string): AiResult {
  if (!isPng(image)) throw new Error("The image API did not return a PNG the Art Forge can convert.");
  const art = convertImage(image, kind === "hero" ? "portrait" : "enemy");
  const style = checkStyle(art, kind === "hero" ? "portrait" : "enemy");
  if (!style.ok) return { ok: false, message: `The picture from ${painter} doesn't fit the game: ${style.reasons.join("; ")}.` };
  const done = { ok: true, message: `Painted by ${painter}.` };
  return kind === "hero" ? { ...done, portrait: art } : { ...done, sprite: art, stages: evolveEnemy(art) };
}

export async function generateAiArt(
  kind: ForgeKind,
  description: string,
  opts: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; keys?: AiKeys } = {},
): Promise<AiResult> {
  const keys = opts.keys ?? imageKeys(opts.env);
  const fetchFn = opts.fetch ?? fetch;
  if (!keys.openai && !keys.gemini) {
    return { ok: false, message: "No image API key is configured. Set OPENAI_API_KEY or GEMINI_API_KEY, or let a hero or your own words pick the parts." };
  }
  const look = lookSheet(kind);
  const prompt = stylePrompt(kind, description) + (look ? ` ${LOOK_WORDS}` : "");
  try {
    let image: Buffer;
    let provider: "openai" | "gemini";
    if (keys.openai) { image = await openaiImage(prompt, look, keys.openai, fetchFn); provider = "openai"; }
    else { image = await geminiImage(prompt, look, keys.gemini!, fetchFn); provider = "gemini"; }
    // A picture costs money, so a poor one is never quietly redone: say why, and let the player decide.
    return { ...fitPicture(kind, image, NAMES[provider]), provider, image };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
