// Portable share codes and .fcrpg-art.json files for forged heroes and enemies.
// Codes look like FCRPG-HERO-... / FCRPG-FOE-... and carry compressed JSON.

import { deflateSync, inflateSync } from "node:zlib";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { NATIVE, type Sprite } from "./convert.ts";
import { loadPalette } from "./palette.ts";
import type { CustomArt, EnemyArt, HeroArt } from "./persist.ts";

export const ART_FORMAT = "fantasy-code-rpg/art";
export const HERO_PREFIX = "FCRPG-HERO-";
export const FOE_PREFIX = "FCRPG-FOE-";

export interface ArtFile {
  format: typeof ART_FORMAT;
  version: 1;
  kind: "hero" | "enemy";
  id: string;
  name: string;
  mode: "ai" | "remix";
  description: string;
  createdAt: string;
  remix?: unknown;
  chassis?: string;
  folklore?: string;
  unlock?: { level: number; territory: string };
  sprite?: Sprite;
  portrait?: Sprite;
  stages?: [Sprite, Sprite, Sprite];
}

function compactSprite(s: Sprite): { W: number; H: number; g: Array<Array<string | 0>> } {
  return { W: s.W, H: s.H, g: s.grid.map((row) => row.map((c) => c ?? 0)) };
}

function expandSprite(raw: unknown, label: string): Sprite {
  if (!raw || typeof raw !== "object") throw new Error(`${label} is missing.`);
  const o = raw as { W?: number; H?: number; grid?: Array<Array<string | null>>; g?: Array<Array<string | 0>> };
  const W = Number(o.W), H = Number(o.H);
  const rows = o.grid ?? o.g;
  if (!W || !H || !Array.isArray(rows) || rows.length !== H) throw new Error(`${label} has the wrong size.`);
  const grid = rows.map((row, y) => {
    if (!Array.isArray(row) || row.length !== W) throw new Error(`${label} row ${y} has the wrong width.`);
    return row.map((c) => (!c || c === "0" ? null : String(c)));
  });
  return { W, H, grid };
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64url(s: string): Buffer {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

export function toArtFile(art: CustomArt): ArtFile {
  if (art.kind === "hero") {
    return {
      format: ART_FORMAT, version: 1, kind: "hero", id: art.id, name: art.name, mode: art.mode,
      description: art.description, createdAt: art.createdAt, remix: art.remix,
      sprite: art.sprite, portrait: art.portrait,
    };
  }
  return {
    format: ART_FORMAT, version: 1, kind: "enemy", id: art.id, name: art.name, mode: art.mode,
    description: art.description, createdAt: art.createdAt, remix: art.remix,
    chassis: art.chassis, folklore: art.folklore, unlock: art.unlock, stages: art.stages,
  };
}

export function encodeShareCode(art: CustomArt): string {
  const file = toArtFile(art);
  const packed = {
    ...file,
    sprite: file.sprite ? compactSprite(file.sprite) : undefined,
    portrait: file.portrait ? compactSprite(file.portrait) : undefined,
    stages: file.stages ? file.stages.map(compactSprite) : undefined,
  };
  const prefix = art.kind === "hero" ? HERO_PREFIX : FOE_PREFIX;
  return prefix + b64url(deflateSync(Buffer.from(JSON.stringify(packed)), { level: 9 }));
}

function assertSprite(sprite: Sprite, kind: "hero" | "portrait" | "enemy", label: string): void {
  const size = NATIVE[kind];
  if (sprite.W !== size.w || sprite.H !== size.h) throw new Error(`${label} must be ${size.w}×${size.h}.`);
  const pal = loadPalette();
  const allowed = new Set(pal.colors.map((c) => c.toLowerCase()));
  let solid = 0;
  for (const row of sprite.grid) for (const c of row) {
    if (!c) continue;
    solid++;
    if (!allowed.has(c.toLowerCase())) throw new Error(`${label} uses a colour outside the game palette: ${c}`);
  }
  if (solid < 20) throw new Error(`${label} is empty.`);
}

export function validateArtFile(raw: unknown): CustomArt {
  if (!raw || typeof raw !== "object") throw new Error("That share data is not Art Forge JSON.");
  const o = raw as ArtFile;
  if (o.format !== ART_FORMAT) throw new Error("That file is not a Fantasy Code RPG art share.");
  if (o.kind !== "hero" && o.kind !== "enemy") throw new Error("Share data must be a hero or an enemy.");
  if (!o.id || !o.name) throw new Error("Share data needs an id and a name.");
  if (o.kind === "hero") {
    const sprite = expandSprite(o.sprite, "Hero sprite");
    const portrait = expandSprite(o.portrait, "Hero portrait");
    assertSprite(sprite, "hero", "Hero sprite");
    assertSprite(portrait, "portrait", "Hero portrait");
    const art: HeroArt = {
      kind: "hero", id: String(o.id), name: String(o.name).slice(0, 24), mode: o.mode === "ai" ? "ai" : "remix",
      description: String(o.description ?? ""), createdAt: String(o.createdAt ?? new Date().toISOString()),
      remix: o.remix as HeroArt["remix"], sprite, portrait,
    };
    return art;
  }
  if (!Array.isArray(o.stages) || o.stages.length !== 3) throw new Error("An enemy share needs 3 evolution stages.");
  const stages = o.stages.map((s, i) => expandSprite(s, `Enemy stage ${i}`)) as [Sprite, Sprite, Sprite];
  stages.forEach((s, i) => assertSprite(s, "enemy", `Enemy stage ${i}`));
  const art: EnemyArt = {
    kind: "enemy", id: String(o.id), name: String(o.name).slice(0, 40), mode: o.mode === "ai" ? "ai" : "remix",
    description: String(o.description ?? ""), createdAt: String(o.createdAt ?? new Date().toISOString()),
    remix: o.remix as EnemyArt["remix"], chassis: String(o.chassis ?? "goblin"), folklore: String(o.folklore ?? o.description ?? ""),
    stages, unlock: o.unlock ?? { level: 3, territory: "the Near Meadow" },
  };
  return art;
}

export function decodeShareCode(code: string): CustomArt {
  const text = code.trim().replace(/\s+/g, "");
  let body = "";
  if (text.startsWith(HERO_PREFIX)) body = text.slice(HERO_PREFIX.length);
  else if (text.startsWith(FOE_PREFIX)) body = text.slice(FOE_PREFIX.length);
  else throw new Error("A share code starts with FCRPG-HERO- or FCRPG-FOE-.");
  let json: unknown;
  try { json = JSON.parse(inflateSync(fromB64url(body)).toString("utf8")); }
  catch { throw new Error("That share code is damaged or incomplete."); }
  const art = validateArtFile(json);
  if (text.startsWith(HERO_PREFIX) && art.kind !== "hero") throw new Error("That code is not a hero.");
  if (text.startsWith(FOE_PREFIX) && art.kind !== "enemy") throw new Error("That code is not an enemy.");
  return art;
}

export function readArtShare(input: string): CustomArt {
  const text = input.trim();
  if (text.startsWith(HERO_PREFIX) || text.startsWith(FOE_PREFIX)) return decodeShareCode(text);
  if (existsSync(text)) return validateArtFile(JSON.parse(readFileSync(text, "utf8")));
  if (text.startsWith("{")) return validateArtFile(JSON.parse(text));
  throw new Error("Paste a share code, or give a .fcrpg-art.json file.");
}

export function writeArtFile(path: string, art: CustomArt): void {
  writeFileSync(path, JSON.stringify(toArtFile(art), null, 2) + "\n");
}

export function looksLikeShare(input: string): boolean {
  const t = input.trim();
  return t.startsWith(HERO_PREFIX) || t.startsWith(FOE_PREFIX) || t.endsWith(".fcrpg-art.json") || t.endsWith(".json");
}
