// Deterministic 16-bit pixel-art converter: any RGBA/PNG (or a generated sprite grid)
// becomes a native-size, palette-snapped, outlined sprite in the game's late-SNES look.

import { decodePng, encodePng, isPng, type RgbaImage } from "./png.ts";
import { addRim, fitSprite, growSpines } from "./parts.ts";
import { DEFAULT_PALETTE, loadPalette, nearestColor, type Palette } from "./palette.ts";

export type SpriteKind = "hero" | "portrait" | "enemy";

export interface Sprite {
  W: number;
  H: number;
  grid: Array<Array<string | null>>;
}

export const NATIVE: Record<SpriteKind, { w: number; h: number }> = {
  hero: { w: 42, h: 54 },
  portrait: { w: 64, h: 64 },
  enemy: { w: 64, h: 64 },
};

export function emptyGrid(w: number, h: number): Array<Array<string | null>> {
  return Array.from({ length: h }, () => Array<string | null>(w).fill(null));
}

export function cloneGrid(grid: Array<Array<string | null>>): Array<Array<string | null>> {
  return grid.map((row) => row.slice());
}

export function spriteFromGrid(grid: Array<Array<string | null>>): Sprite {
  return { W: grid[0]?.length ?? 0, H: grid.length, grid: cloneGrid(grid) };
}

function hexRgb(c: string): [number, number, number] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

export function gridToRgba(sprite: Sprite): RgbaImage {
  const data = new Uint8Array(sprite.W * sprite.H * 4);
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    const c = sprite.grid[y]?.[x];
    const o = (y * sprite.W + x) * 4;
    if (!c) { data[o + 3] = 0; continue; }
    const [r, g, b] = hexRgb(c);
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return { w: sprite.W, h: sprite.H, data };
}

export function spritePng(sprite: Sprite): Buffer {
  return encodePng(gridToRgba(sprite));
}

export function rgbaFromUnknown(input: Buffer | RgbaImage | Sprite): RgbaImage {
  if (Buffer.isBuffer(input)) {
    if (!isPng(input)) throw new Error("Art Forge converts PNG images.");
    return decodePng(input);
  }
  if ("grid" in input) return gridToRgba(input);
  return input;
}

function idx(img: RgbaImage, x: number, y: number): number {
  return (y * img.w + x) * 4;
}

function dist2(a: Uint8Array, ao: number, r: number, g: number, b: number): number {
  const dr = a[ao]! - r, dg = a[ao + 1]! - g, db = a[ao + 2]! - b;
  return dr * dr + dg * dg + db * db;
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Knock out a solid or edge-connected background so the sprite sits on transparency. */
export function removeBackground(img: RgbaImage): RgbaImage {
  const out: RgbaImage = { w: img.w, h: img.h, data: new Uint8Array(img.data) };
  const { w, h, data } = out;
  const edgeR: number[] = [], edgeG: number[] = [], edgeB: number[] = [];
  const takeEdge = (x: number, y: number) => {
    const o = idx(out, x, y);
    if (data[o + 3]! < 16) return;
    edgeR.push(data[o]!); edgeG.push(data[o + 1]!); edgeB.push(data[o + 2]!);
  };
  for (let x = 0; x < w; x++) { takeEdge(x, 0); takeEdge(x, h - 1); }
  for (let y = 1; y < h - 1; y++) { takeEdge(0, y); takeEdge(w - 1, y); }
  const chroma = edgeR.length >= 2;
  const br = median(edgeR), bg = median(edgeG), bb = median(edgeB);
  const seen = new Uint8Array(w * h);
  const qx: number[] = [], qy: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (seen[i]) return;
    seen[i] = 1;
    qx.push(x); qy.push(y);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  const isBg = (x: number, y: number) => {
    const o = idx(out, x, y);
    if (data[o + 3]! < 24) return true;
    if (!chroma) return false;
    // Median of the whole edge, then flood-fill. Past 32 the walk eats dark hair and beards.
    return dist2(data, o, br, bg, bb) <= 32 * 32;
  };
  for (let i = 0; i < qx.length; i++) {
    const x = qx[i]!, y = qy[i]!;
    if (!isBg(x, y)) continue;
    data[idx(out, x, y) + 3] = 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  // Magenta / chroma-green leftovers anywhere in the image.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = idx(out, x, y);
    if (data[o + 3]! < 24) { data[o + 3] = 0; continue; }
    const r = data[o]!, g = data[o + 1]!, b = data[o + 2]!;
    if (r > 220 && b > 220 && g < 50) data[o + 3] = 0;
    if (g > 220 && r < 50 && b < 50) data[o + 3] = 0;
  }
  return out;
}

function boundsOf(img: RgbaImage): { l: number; t: number; r: number; b: number } | null {
  let l = img.w, t = img.h, r = -1, b = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (img.data[idx(img, x, y) + 3]! < 24) continue;
    if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
  }
  return r < 0 ? null : { l, t, r, b };
}

/**
 * Shrink into the native canvas, feet toward the bottom. Each new pixel is the average of everything under it, so a
 * detailed picture turns into clean shades; picking single pixels kept its noise (docs/character-art-journey.md, 7 and 13).
 */
export function snapToNative(img: RgbaImage, tw: number, th: number, pad = 2): RgbaImage {
  const box = boundsOf(img);
  const out: RgbaImage = { w: tw, h: th, data: new Uint8Array(tw * th * 4) };
  if (!box) return out;
  const bw = box.r - box.l + 1, bh = box.b - box.t + 1;
  const scale = Math.min(Math.max(1, tw - pad * 2) / bw, Math.max(1, th - pad * 2) / bh);
  const nw = Math.max(1, Math.round(bw * scale)), nh = Math.max(1, Math.round(bh * scale));
  const ox = Math.round((tw - nw) / 2);
  const oy = th - pad - nh; // stand on the ground
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const x0 = box.l + x / nw * bw, x1 = box.l + (x + 1) / nw * bw, y0 = box.t + y / nh * bh, y1 = box.t + (y + 1) / nh * bh;
    let r = 0, g = 0, b = 0, solid = 0, all = 0;
    for (let sy = Math.floor(y0); sy < Math.min(Math.ceil(y1), img.h); sy++) for (let sx = Math.floor(x0); sx < Math.min(Math.ceil(x1), img.w); sx++) {
      const area = (Math.min(x1, sx + 1) - Math.max(x0, sx)) * (Math.min(y1, sy + 1) - Math.max(y0, sy));
      const o = idx(img, sx, sy);
      all += area;
      if (img.data[o + 3]! < 24) continue;
      solid += area;
      r += img.data[o]! * area; g += img.data[o + 1]! * area; b += img.data[o + 2]! * area;
    }
    if (solid < all / 2) continue;
    const dx = ox + x, dy = oy + y;
    if (dx < 0 || dy < 0 || dx >= tw || dy >= th) continue;
    const d = idx(out, dx, dy);
    out.data[d] = Math.round(r / solid); out.data[d + 1] = Math.round(g / solid); out.data[d + 2] = Math.round(b / solid); out.data[d + 3] = 255;
  }
  return out;
}

/** How bright the game's own art sits on average, so a dark picture is lifted to where it reads on the battle screen. */
const TARGET_LIGHT: Record<SpriteKind, number> = { hero: 90, portrait: 105, enemy: 105 };

/** Lift a dark picture before its colours snap to the palette. A picture that is bright enough is left alone. */
export function brighten(img: RgbaImage, kind: SpriteKind): RgbaImage {
  const out: RgbaImage = { w: img.w, h: img.h, data: new Uint8Array(img.data) };
  let sum = 0, n = 0;
  for (let o = 0; o < img.data.length; o += 4) {
    if (img.data[o + 3]! < 24) continue;
    sum += 0.299 * img.data[o]! + 0.587 * img.data[o + 1]! + 0.114 * img.data[o + 2]!; n++;
  }
  const mean = n ? sum / n : 0;
  const gain = Math.min(2.2, Math.max(1, TARGET_LIGHT[kind] / Math.max(1, mean)));
  if (gain === 1) return out;
  const pivot = mean * gain;
  for (let o = 0; o < out.data.length; o += 4) for (let k = 0; k < 3; k++) {
    out.data[o + k] = Math.max(0, Math.min(255, Math.round((img.data[o + k]! * gain - pivot) * 1.1 + pivot)));
  }
  return out;
}

/** Drop loose crumbs that aren't part of the figure. */
export function dropCrumbs(sprite: Sprite): Sprite {
  const { W, H } = sprite, grid = cloneGrid(sprite.grid), seen = new Uint8Array(W * H);
  const parts: number[][] = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !grid[(i - i % W) / W]![i % W]) continue;
    const part = [i], todo = [i];
    seen[i] = 1;
    while (todo.length) {
      const at = todo.pop()!, x = at % W, y = (at - x) / W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, n = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[n] || !grid[ny]![nx]) continue;
        seen[n] = 1; part.push(n); todo.push(n);
      }
    }
    parts.push(part);
  }
  const big = Math.max(0, ...parts.map((p) => p.length));
  for (const p of parts) if (p.length < Math.max(4, big * 0.02)) for (const i of p) grid[(i - i % W) / W]![i % W] = null;
  return { W, H, grid };
}

export function quantize(img: RgbaImage, pal: Palette = loadPalette()): Sprite {
  const grid = emptyGrid(img.w, img.h);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const o = idx(img, x, y);
    if (img.data[o + 3]! < 24) continue;
    grid[y]![x] = nearestColor(img.data[o]!, img.data[o + 1]!, img.data[o + 2]!, pal);
  }
  return { W: img.w, H: img.h, grid };
}

function neighbour(grid: Array<Array<string | null>>, x: number, y: number): string | null {
  const H = grid.length, W = grid[0]?.length ?? 0;
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dy] of dirs) {
    const nx = x + dx!, ny = y + dy!;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H && grid[ny]![nx]) return grid[ny]![nx]!;
  }
  return null;
}

/** Crisp 1px outline: ink, or a darker neighbour when the body is already ink-dark. */
export function applyOutline(sprite: Sprite, pal: Palette = loadPalette()): Sprite {
  const ink = pal.ramps.ink ?? ["#08081c", "#1a1428", "#3a3450", "#6a6488"];
  const grid = cloneGrid(sprite.grid);
  const H = sprite.H, W = sprite.W;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (sprite.grid[y]![x]) continue;
    const n = neighbour(sprite.grid, x, y);
    if (!n) continue;
    const dark = ink.includes(n) || n === ink[0];
    grid[y]![x] = dark ? (pal.ramps.arcane?.[1] ?? "#5a38a0") : (ink[1] ?? "#1a1428");
  }
  return { W, H, grid };
}

export function convertImage(input: Buffer | RgbaImage | Sprite, kind: SpriteKind, pal: Palette = loadPalette()): Sprite {
  const src = rgbaFromUnknown(input);
  const size = NATIVE[kind];
  const cut = removeBackground(src);
  // Already native: keep the silhouette, snap colours, refresh the outline.
  if (cut.w === size.w && cut.h === size.h) {
    return applyOutline(quantize(cut, pal), pal);
  }
  // Monsters keep a margin, so later stages can grow spines without being cut off.
  const snapped = snapToNative(cut, size.w, size.h, kind === "portrait" ? 1 : kind === "enemy" ? 6 : 2);
  return applyOutline(dropCrumbs(quantize(brighten(snapped, kind), pal)), pal);
}

/**
 * Three unmistakable evolution stages from one enemy sprite: as it is, with ember spines, then with a taller gold
 * crest. Spines start on the body, so none float, and nothing is cut off at the edge.
 */
export function evolveEnemy(base: Sprite, pal: Palette = loadPalette()): [Sprite, Sprite, Sprite] {
  const calm = fitSprite(base, NATIVE.enemy.w, NATIVE.enemy.h, 5);
  const grown = (every: number, tall: number, ramp: "ember" | "gold", shade: number) =>
    addRim(growSpines(calm, every, tall, ramp), (pal.ramps[ramp] ?? DEFAULT_PALETTE[ramp])[shade]!);
  return [calm, grown(9, 4, "ember", 1), grown(6, 7, "gold", 2)];
}

export function fingerprint(sprite: Sprite): string {
  return sprite.grid.map((row) => row.map((c) => c ?? ".").join("")).join("|");
}

export function solidCount(sprite: Sprite): number {
  let n = 0;
  for (const row of sprite.grid) for (const c of row) if (c) n++;
  return n;
}
