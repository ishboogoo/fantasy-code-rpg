// Does a finished sprite fit the game's look? Measured, not judged by a model: the limits below were set so that
// every piece of the game's own art passes with room to spare, while noise, blanks and mud don't.

import type { Sprite, SpriteKind } from "./convert.ts";

export interface StyleReport {
  ok: boolean;
  /** Plain-word reasons, ready to show to the player. */
  reasons: string[];
  measures: { filled: number; box: number; body: number; speckle: number; light: number; contrast: number };
}

/** The battle screen's own dark, which a sprite has to stand out from. */
const BATTLE_DARK = 26;

const LIMITS: Record<SpriteKind, { filled: [number, number]; box: number; body: number; speckle: number; light: number; contrast: number }> = {
  hero: { filled: [0.12, 0.8], box: 0.93, body: 0.8, speckle: 0.45, light: 22, contrast: 22 },
  portrait: { filled: [0.25, 0.94], box: 0.96, body: 0.85, speckle: 0.45, light: 18, contrast: 24 },
  enemy: { filled: [0.1, 0.9], box: 0.985, body: 0.75, speckle: 0.45, light: 28, contrast: 24 },
};

const cache = new Map<string, [number, number, number]>();
function rgb(c: string): [number, number, number] {
  let v = cache.get(c);
  if (!v) { v = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; cache.set(c, v); }
  return v;
}
const luma = (c: string) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b; };
const far = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 150; };

export function measure(sprite: Sprite): StyleReport["measures"] {
  const { W, H, grid } = sprite;
  let solid = 0, stray = 0, inner = 0, sum = 0;
  let l0 = W, t0 = H, r0 = -1, b0 = -1;
  const lights: number[] = [];
  const label = new Int32Array(W * H);
  let biggest = 0, next = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = grid[y]![x];
    if (!c) continue;
    solid++;
    l0 = Math.min(l0, x); r0 = Math.max(r0, x); t0 = Math.min(t0, y); b0 = Math.max(b0, y);
    const l = luma(c);
    sum += l; lights.push(l);
    // A stray pixel is far in colour from most of the pixels right beside it.
    const near = [grid[y - 1]?.[x], grid[y + 1]?.[x], grid[y]![x - 1], grid[y]![x + 1]].filter((n): n is string => !!n);
    if (near.length === 4) { inner++; if (near.filter((n) => far(c, n)).length >= 3) stray++; }
    if (label[y * W + x]) continue;
    const id = ++next, todo = [y * W + x];
    label[todo[0]!] = id;
    let size = 0;
    while (todo.length) {
      const i = todo.pop()!, px = i % W, py = (i - px) / W;
      size++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = px + dx, ny = py + dy, n = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || label[n] || !grid[ny]![nx]) continue;
        label[n] = id; todo.push(n);
      }
    }
    if (size > biggest) biggest = size;
  }
  const mean = solid ? sum / solid : 0;
  const contrast = solid ? Math.sqrt(lights.reduce((a, l) => a + (l - mean) ** 2, 0) / solid) : 0;
  return { filled: solid / (W * H), box: solid ? solid / ((r0 - l0 + 1) * (b0 - t0 + 1)) : 0, body: solid ? biggest / solid : 0, speckle: inner ? stray / inner : 0, light: mean - BATTLE_DARK, contrast };
}

export function checkStyle(sprite: Sprite, kind: SpriteKind): StyleReport {
  const m = measure(sprite), limit = LIMITS[kind];
  const reasons: string[] = [];
  if (m.filled < limit.filled[0]) reasons.push("there is hardly anything in the picture");
  else if (m.filled > limit.filled[1] || m.box > limit.box) reasons.push("the background is still there, so no figure stands out");
  if (m.filled >= limit.filled[0] && m.body < limit.body) reasons.push("it is in pieces instead of one clear figure");
  if (m.speckle > limit.speckle) reasons.push("it is too speckled to read at game size");
  if (m.light < limit.light) reasons.push("it is too dark to see on the battle screen");
  if (m.contrast < limit.contrast) reasons.push("its light and shade are too flat to show a shape");
  return { ok: reasons.length === 0, reasons, measures: m };
}
