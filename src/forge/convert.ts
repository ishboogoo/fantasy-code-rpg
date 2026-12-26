// Deterministic 16-bit pixel-art converter: any RGBA/PNG (or a generated sprite grid)
// becomes a native-size, palette-snapped, outlined sprite in the game's late-SNES look.

import { decodePng, encodePng, isPng, type RgbaImage } from "./png.ts";
import { loadPalette, nearestColor, type Palette } from "./palette.ts";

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

/** Knock out a solid or edge-connected background so the sprite sits on transparency. */
export function removeBackground(img: RgbaImage): RgbaImage {
  const out: RgbaImage = { w: img.w, h: img.h, data: new Uint8Array(img.data) };
  const { w, h, data } = out;
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  let br = 0, bg = 0, bb = 0, n = 0, opaqueCorners = 0;
  for (const o of corners) {
    if (data[o + 3]! < 16) continue;
    br += data[o]!; bg += data[o + 1]!; bb += data[o + 2]!; n++; opaqueCorners++;
  }
  if (n) { br = Math.round(br / n); bg = Math.round(bg / n); bb = Math.round(bb / n); }
  const chroma = n >= 2;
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
    return dist2(data, o, br, bg, bb) <= 38 * 38;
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
  void opaqueCorners;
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

/** Nearest-neighbour snap into the native canvas, feet toward the bottom. */
export function snapToNative(img: RgbaImage, tw: number, th: number, pad = 2): RgbaImage {
  const box = boundsOf(img);
  const out: RgbaImage = { w: tw, h: th, data: new Uint8Array(tw * th * 4) };
  if (!box) return out;
  const bw = box.r - box.l + 1, bh = box.b - box.t + 1;
  const innerW = Math.max(1, tw - pad * 2), innerH = Math.max(1, th - pad * 2);
  const scale = Math.min(innerW / bw, innerH / bh);
  const nw = Math.max(1, Math.round(bw * scale)), nh = Math.max(1, Math.round(bh * scale));
  const ox = Math.round((tw - nw) / 2);
  const oy = th - pad - nh; // stand on the ground
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx = box.l + Math.min(bw - 1, Math.floor((x + 0.5) / scale));
    const sy = box.t + Math.min(bh - 1, Math.floor((y + 0.5) / scale));
    const so = idx(img, sx, sy);
    if (img.data[so + 3]! < 24) continue;
    const dx = ox + x, dy = oy + y;
    if (dx < 0 || dy < 0 || dx >= tw || dy >= th) continue;
    const d = idx(out, dx, dy);
    out.data[d] = img.data[so]!; out.data[d + 1] = img.data[so + 1]!; out.data[d + 2] = img.data[so + 2]!; out.data[d + 3] = 255;
  }
  return out;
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
  const snapped = snapToNative(cut, size.w, size.h, kind === "portrait" ? 1 : 2);
  return applyOutline(quantize(snapped, pal), pal);
}

function gridBounds(grid: Array<Array<string | null>>): { l: number; t: number; r: number; b: number } | null {
  const H = grid.length, W = grid[0]?.length ?? 0;
  let l = W, t = H, r = -1, b = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y]![x]) {
    if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
  }
  return r < 0 ? null : { l, t, r, b };
}

function rowEdge(grid: Array<Array<string | null>>, y: number, dir: number): number {
  const W = grid[0]?.length ?? 0;
  if (y < 0 || y >= grid.length) return -1;
  if (dir < 0) { for (let x = 0; x < W; x++) if (grid[y]![x]) return x; }
  else { for (let x = W - 1; x >= 0; x--) if (grid[y]![x]) return x; }
  return -1;
}

function scaleGrid(grid: Array<Array<string | null>>, scale: number): Array<Array<string | null>> {
  const H = grid.length, W = grid[0]?.length ?? 0;
  const box = gridBounds(grid);
  const out = emptyGrid(W, H);
  if (!box) return out;
  const bw = box.r - box.l + 1, bh = box.b - box.t + 1;
  const nw = Math.max(1, Math.round(bw * scale)), nh = Math.max(1, Math.round(bh * scale));
  const ox = Math.round((W - nw) / 2), oy = H - nh - 1;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx = box.l + Math.min(bw - 1, Math.floor((x + 0.5) / scale));
    const sy = box.t + Math.min(bh - 1, Math.floor((y + 0.5) / scale));
    const dx = ox + x, dy = oy + y;
    if (dx >= 0 && dx < W && dy >= 0 && dy < H) out[dy]![dx] = grid[sy]![sx] ?? null;
  }
  return out;
}

function horn(grid: Array<Array<string | null>>, cx: number, top: number, h: number, lean: number, wide: number, color: string, tip: string): void {
  const H = grid.length, W = grid[0]?.length ?? 0;
  for (let i = 0; i < h; i++) {
    const yy = top - 1 - i;
    const xx = cx + Math.round(lean * i / Math.max(1, h - 1));
    const w = i < 2 ? wide : (i > h - 3 ? 0 : Math.max(0, wide - 1));
    for (let dx = -w; dx <= w; dx++) {
      const px = xx + dx;
      if (px >= 0 && yy >= 0 && px < W && yy < H) grid[yy]![px] = i >= h - 2 ? tip : color;
    }
  }
}

function spike(grid: Array<Array<string | null>>, yy: number, dir: number, len: number, color: string): void {
  const W = grid[0]?.length ?? 0;
  const edge = rowEdge(grid, yy, dir);
  if (edge < 0) return;
  for (let i = 1; i <= len; i++) {
    const px = edge + dir * i;
    if (px < 0 || px >= W) break;
    grid[yy]![px] = color;
    if (i < len - 1 && yy + 1 < grid.length) grid[yy + 1]![px] = color;
  }
}

function aura(grid: Array<Array<string | null>>, color: string): void {
  const H = grid.length, W = grid[0]?.length ?? 0;
  const src = cloneGrid(grid);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (src[y]![x]) continue;
    if (neighbour(src, x, y) && ((x + y) & 1) === 0) grid[y]![x] = color;
  }
}

function recolorBody(grid: Array<Array<string | null>>, from: string[], to: string[]): void {
  for (let y = 0; y < grid.length; y++) for (let x = 0; x < (grid[0]?.length ?? 0); x++) {
    const c = grid[y]![x];
    if (!c) continue;
    const i = from.indexOf(c);
    if (i >= 0) grid[y]![x] = to[Math.min(i, to.length - 1)]!;
  }
}

/**
 * Three unmistakable evolution stages from a stage-0 enemy sprite.
 * Changes silhouette, mass and body colour the way foe.cjs does — never a flat sticker.
 */
export function evolveEnemy(base: Sprite, pal: Palette = loadPalette()): [Sprite, Sprite, Sprite] {
  const ember = pal.ramps.ember ?? ["#9a2a20", "#e05a38", "#ff9a70", "#ffd0b0"];
  const gold = pal.ramps.gold ?? ["#9a7018", "#e0b040", "#ffe090", "#fff6d0"];
  const forest = pal.ramps.forest ?? ["#2c5020", "#4c8038", "#80b060", "#c8e8a0"];
  const arcane = pal.ramps.arcane ?? ["#2a1e44", "#5a38a0", "#9a68e0", "#d0a8ff"];
  const stage0 = applyOutline({ W: base.W, H: base.H, grid: cloneGrid(base.grid) }, pal);

  // Keep a 2px margin so horns, aura and the outline still fit on the native canvas.
  const fit = (grid: Array<Array<string | null>>, want: number) => {
    const box = gridBounds(grid);
    if (!box) return grid;
    const bw = box.r - box.l + 1, bh = box.b - box.t + 1;
    const maxS = Math.min((base.W - 6) / bw, (base.H - 8) / bh);
    return scaleGrid(grid, Math.min(want, Math.max(1, maxS)));
  };

  const s1grid = fit(cloneGrid(base.grid), 1.08);
  recolorBody(s1grid, forest, ember);
  const box1 = gridBounds(s1grid);
  if (box1) {
    const cx = Math.round((box1.l + box1.r) / 2);
    const shoulder = box1.t + Math.round((box1.b - box1.t) * 0.38);
    horn(s1grid, cx, box1.t, 8, 2, 2, ember[1]!, ember[3]!);
    spike(s1grid, shoulder, -1, 4, ember[1]!);
    spike(s1grid, shoulder, 1, 4, ember[1]!);
    aura(s1grid, ember[2]!);
  }
  const stage1 = applyOutline({ W: base.W, H: base.H, grid: s1grid }, pal);

  const s2grid = fit(cloneGrid(base.grid), 1.16);
  recolorBody(s2grid, forest, gold);
  recolorBody(s2grid, ember, gold);
  const box2 = gridBounds(s2grid);
  if (box2) {
    const cx = Math.round((box2.l + box2.r) / 2);
    const shoulder = box2.t + Math.round((box2.b - box2.t) * 0.38);
    horn(s2grid, cx - 4, box2.t, 10, -3, 2, gold[1]!, gold[3]!);
    horn(s2grid, cx + 4, box2.t, 10, 3, 2, gold[1]!, gold[3]!);
    spike(s2grid, shoulder, -1, 5, gold[1]!);
    spike(s2grid, shoulder, 1, 5, gold[1]!);
    spike(s2grid, shoulder + 5, -1, 4, gold[2]!);
    spike(s2grid, shoulder + 5, 1, 4, gold[2]!);
    aura(s2grid, gold[2]!);
    // Crown gem
    if (box2.t - 11 >= 0) s2grid[Math.max(0, box2.t - 11)]![cx] = arcane[3]!;
  }
  const stage2 = applyOutline({ W: base.W, H: base.H, grid: s2grid }, pal);
  return [stage0, stage1, stage2];
}

export function fingerprint(sprite: Sprite): string {
  return sprite.grid.map((row) => row.map((c) => c ?? ".").join("")).join("|");
}

export function solidCount(sprite: Sprite): number {
  let n = 0;
  for (const row of sprite.grid) for (const c of row) if (c) n++;
  return n;
}
