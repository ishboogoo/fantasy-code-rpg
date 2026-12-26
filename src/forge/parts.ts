// The offline parts box: recolours and small add-ons for the game's own hand-checked sprites.
// Nothing here draws a body. Bodies and faces stay the game's art, so every result keeps the house look.

import type { Sprite } from "./convert.ts";
import { DEFAULT_PALETTE, loadPalette, nearestColor, RAMP_NAMES, type RampName } from "./palette.ts";

type Grid = Array<Array<string | null>>;
type Job = "fighter" | "mage" | "cleric" | "thief" | "bard";
type Pick = (c: string, x: number, y: number) => boolean;
/** Pixels inside x0..x1, y0..y1. */
type Box = [number, number, number, number];

const OUTLINE = "#1a1428";

/** One shade darker than each ramp's darkest, taken from the same palette, so folds keep their depth. */
const DEEP: Record<RampName, string> = {
  ink: "#08081c", night: "#08081c", steel: "#3a3450", ember: "#4a2a18", forest: "#0a3a1e", gold: "#4a2a18", ocean: "#142070",
  arcane: "#08081c", earth: "#1a1428", skin: "#6c4428", umber: "#4a2a18", rose: "#2a1e44", code: "#08081c",
};

/** Two ramps are nearly as dark as the battle screen, so cloth and hides in them borrow a lighter top shade. */
const LIFTED: Partial<Record<RampName, string[]>> = {
  ink: ["#08081c", "#3a3450", "#6a6488", "#6c7890"],
  night: ["#0a1148", "#2a3c9c", "#6a80e0", "#90d0ff"],
};

const RAMP_OF = new Map<string, RampName>();
for (const name of RAMP_NAMES) for (const c of DEFAULT_PALETTE[name]) if (!RAMP_OF.has(c)) RAMP_OF.set(c, name);

function luma(c: string): number {
  return 0.299 * parseInt(c.slice(1, 3), 16) + 0.587 * parseInt(c.slice(3, 5), 16) + 0.114 * parseInt(c.slice(5, 7), 16);
}

function copy(s: Sprite): Sprite {
  return { W: s.W, H: s.H, grid: s.grid.map((r) => r.slice()) };
}

/**
 * Repaint one material (hair, cloth, a monster's hide) in another ramp. The material's darkest shade becomes
 * the new ramp's darkest and its lightest the lightest, so folds and highlights stay where the artist put them.
 */
export function tint(sprite: Sprite, wants: Pick, ramp: RampName): Sprite {
  const out = copy(sprite);
  const shades = [DEEP[ramp], ...(LIFTED[ramp] ?? loadPalette().ramps[ramp] ?? DEFAULT_PALETTE[ramp])];
  const light = shades.map(luma);
  let lo = 256, hi = -1;
  const mine: Array<[number, number, number]> = [];
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    const c = sprite.grid[y]![x];
    if (!c || c === OUTLINE || !wants(c, x, y)) continue;
    const l = luma(c);
    mine.push([x, y, l]);
    if (l < lo) lo = l; if (l > hi) hi = l;
  }
  // A material with few shades uses the middle of the new ramp instead of stretching to pure highlight.
  const spread = Math.min(1, (hi - lo) / 110);
  const top = light[2]! + (light[3]! - light[2]!) * spread, bottom = light[0]! + (light[1]! - light[0]!) * (1 - spread) * 0.6;
  for (const [x, y, l] of mine) {
    const want = hi === lo ? light[2]! : bottom + (l - lo) / (hi - lo) * (top - bottom);
    let best = 0;
    for (let i = 1; i < shades.length; i++) if (Math.abs(light[i]! - want) < Math.abs(light[best]! - want)) best = i;
    out.grid[y]![x] = shades[best]!;
  }
  return out;
}

const inside = (x: number, y: number, ...boxes: Box[]) => boxes.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
const family = (...ramps: RampName[]) => (c: string) => ramps.includes(RAMP_OF.get(c)!);

interface BodyMap { hair?: Pick; outfit: Pick; cape: Pick; skin: Pick; head: { l: number; r: number; top: number; face: -1 | 1 } }

const metal = family("steel"), rose = family("rose"), warm = family("ember", "earth", "umber", "gold", "skin");
const greens = family("forest", "code"), violet = family("arcane", "night"), reds = family("ember", "earth");
/** Cape reds without the bright one, which is skin or lining on these bodies. */
const cloth = (c: string) => reds(c) && c !== "#e05a38" && c !== "#ff9a70";
const greys = (c: string) => metal(c) || c === "#3a3450" || c === "#6a6488";

/** Where each material sits on the five idle bodies in assets/generators/hero.cjs. */
const BODIES: Record<Job, BodyMap> = {
  fighter: {
    hair: (c, x, y) => rose(c) && y <= 22,
    // The sword runs along x + y = 45 to 52 on the lower left and keeps its steel.
    outfit: (c, x, y) => greys(c) && !(x <= 16 && y >= 33 && x + y <= 53),
    cape: (c, x, y) => cloth(c) && (inside(x, y, [25, 20, 41, 46]) || inside(x, y, [23, 41, 25, 44]) || inside(x, y, [13, 38, 16, 45])),
    skin: (c, x, y) => warm(c) && inside(x, y, [18, 14, 24, 20]),
    head: { l: 18, r: 28, top: 9, face: -1 },
  },
  mage: {
    hair: (c, x, y) => greys(c) && inside(x, y, [16, 14, 28, 26]) && c !== "#3a3450",
    outfit: (c, x, y) => (violet(c) || c === "#3a3450") && !inside(x, y, [9, 12, 15, 18]) && x >= 16,
    cape: (c, x, y) => (violet(c) || c === "#3a3450") && (inside(x, y, [9, 12, 15, 18]) || x < 16),
    skin: (c, x, y) => (warm(c) || c === "#c8e8a0") && (inside(x, y, [18, 18, 27, 23]) || inside(x, y, [12, 27, 15, 29]) || inside(x, y, [28, 35, 32, 38])),
    head: { l: 18, r: 27, top: 12, face: 1 },
  },
  cleric: {
    hair: (c, x, y) => rose(c) && y <= 16,
    outfit: (c, x, y) => !metal(c) && y >= 16 && y <= 48 && !(x <= 14 && y <= 30) && !inside(x, y, [18, 12, 24, 16]),
    cape: (c, x, y) => metal(c) && x >= 24 && y <= 22,
    skin: (c, x, y) => warm(c) && inside(x, y, [18, 11, 25, 16]),
    head: { l: 17, r: 26, top: 6, face: -1 },
  },
  thief: {
    outfit: (c, x, y) => greens(c),
    cape: (c, x, y) => reds(c) && y >= 21 && y <= 44 && x + (y - 21) * 0.1 <= 19 && !inside(x, y, [14, 30, 19, 32]) && !inside(x, y, [16, 44, 22, 53]),
    skin: (c, x, y) => warm(c) && (inside(x, y, [22, 14, 30, 20]) || inside(x, y, [12, 33, 17, 36]) || inside(x, y, [30, 32, 34, 36])),
    head: { l: 18, r: 30, top: 9, face: 1 },
  },
  bard: {
    hair: (c, x, y) => rose(c) && y <= 19,
    outfit: (c, x, y) => RAMP_OF.get(c) === "ember" && y >= 20 && x <= 26,
    cape: (c, x, y) => cloth(c) && y >= 23 && y <= 46 && x >= 25,
    skin: (c, x, y) => warm(c) && inside(x, y, [16, 13, 20, 18]),
    head: { l: 14, r: 24, top: 8, face: -1 },
  },
};

export interface BodyColours { hair: RampName; outfit: RampName; cape: RampName; skin: RampName }

/** What the game's art already wears, so asking for those colours changes nothing. */
export const NATURAL: Record<Job, Omit<BodyColours, "skin">> = {
  fighter: { hair: "rose", outfit: "steel", cape: "ember" },
  mage: { hair: "steel", outfit: "arcane", cape: "arcane" },
  cleric: { hair: "rose", outfit: "earth", cape: "steel" },
  thief: { hair: "gold", outfit: "forest", cape: "ember" },
  bard: { hair: "rose", outfit: "ember", cape: "ember" },
};

export const RACE_MARKS = ["human", "elf", "dwarf", "beastkin", "lizardfolk", "demonkin", "automaton", "fae"] as const;
export const COMPANIONS = ["none", "owl", "raven", "bat", "wisp", "lantern", "crystal", "book", "star"] as const;
export type Companion = typeof COMPANIONS[number];

/** Repaint a battle body, then add what the race and the companion bring. The body itself never changes shape. */
export function dressHero(body: Sprite, job: Job, want: BodyColours, race = "human", companion: Companion = "none"): Sprite {
  const map = BODIES[job], own = NATURAL[job];
  const at = (x: number, y: number) => body.grid[y]![x]!;
  let out = tint(copy(body), (_c, x, y) => map.skin(at(x, y), x, y), want.skin);
  if (map.hair && want.hair !== own.hair) out = tint(out, (_c, x, y) => map.hair!(at(x, y), x, y) && !map.skin(at(x, y), x, y), want.hair);
  if (want.cape !== own.cape) out = tint(out, (_c, x, y) => map.cape(at(x, y), x, y) && !map.skin(at(x, y), x, y), want.cape);
  if (want.outfit !== own.outfit) out = tint(out, (_c, x, y) => {
    const c = at(x, y);
    return map.outfit(c, x, y) && !map.skin(c, x, y) && !map.cape(c, x, y) && !(map.hair?.(c, x, y));
  }, want.outfit);
  // The thief's hood has two tips. They are ears on a beastkin, horns on a demonkin, and plain cloth on anyone else.
  if (job === "thief") {
    out = tint(out, (_c, x, y) => warm(at(x, y)) && inside(x, y, [19, 8, 23, 13], [28, 8, 30, 12]) && !map.skin(at(x, y), x, y),
      race === "beastkin" ? want.hair : race === "demonkin" ? "steel" : want.outfit);
  } else markRace(out, job, race, want);
  if (companion !== "none") stamp(out, COMPANION_ART[companion], 31, 0);
  return outlineNew(out, body);
}

/** Letters to colours: 1-4 the ramp from dark to light, # outline, w white, k ink, g gold. */
interface Stamp { ramp: RampName; rows: string[] }

function stamp(out: Sprite, art: Stamp, x0: number, y0: number, mirror = false): void {
  const ramp = loadPalette().ramps[art.ramp] ?? DEFAULT_PALETTE[art.ramp];
  const other: Record<string, string> = { "#": OUTLINE, w: "#ffffff", k: "#08081c", g: "#e0b040", G: "#ffe090", e: "#e05a38", p: "#e06088" };
  art.rows.forEach((row, dy) => [...row].forEach((ch, i) => {
    const x = x0 + (mirror ? row.length - 1 - i : i), y = y0 + dy;
    if (ch === "." || x < 0 || y < 0 || x >= out.W || y >= out.H) return;
    out.grid[y]![x] = other[ch] ?? ramp[Number(ch) - 1] ?? OUTLINE;
  }));
}

function markRace(out: Sprite, job: Job, race: string, want: BodyColours): void {
  const { l, r, top, face } = BODIES[job].head;
  const back = face < 0 ? r : l; // the side of the head away from the face
  if ((race === "elf" || race === "fae") && job !== "mage") {
    stamp(out, { ramp: want.skin, rows: ["...#", "..#3", ".#32", "#321", ".21."] }, back - 2, top + 3, face > 0);
  }
  if (race === "demonkin" && job !== "mage") {
    stamp(out, { ramp: "steel", rows: [".4.", "43.", "32.", "221", ".21"] }, l, top - 3);
    stamp(out, { ramp: "steel", rows: [".3.", ".32", ".21", "121", "12."] }, r - 4, top - 3);
  }
  if (race === "beastkin" && job !== "mage") {
    stamp(out, { ramp: want.hair, rows: [".3.", "332", "3p2", "3p2"] }, l + 1, top - 3);
    stamp(out, { ramp: want.hair, rows: [".3.", "322", "3p2", "3p2"] }, r - 4, top - 3);
  }
  if (race === "dwarf" && job !== "mage") {
    const x = face < 0 ? l : r - 5, y = top + (job === "bard" ? 8 : 9);
    stamp(out, { ramp: want.hair, rows: ["23321", "23322", "13321", ".232.", ".121.", "..1.."] }, x, y);
  }
  if (race === "automaton" && job !== "mage") stamp(out, { ramp: "ocean", rows: ["4", "3"] }, Math.round((l + r) / 2) - 1, top - 1);
}

/** Give anything just added the same 1px ink line the bodies have. */
function outlineNew(out: Sprite, body: Sprite): Sprite {
  const src = copy(out).grid;
  for (let y = 0; y < out.H; y++) for (let x = 0; x < out.W; x++) {
    if (src[y]![x]) continue;
    for (const [nx, ny] of [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]] as const) {
      const c = src[ny]?.[nx];
      if (c && c !== OUTLINE && !body.grid[ny]![nx]) { out.grid[y]![x] = OUTLINE; break; }
    }
  }
  return out;
}

const COMPANION_ART: Record<Exclude<Companion, "none">, Stamp> = {
  owl: { ramp: "umber", rows: ["..........", ".3....3...", ".333333...", ".3w33w3...", ".3k3wk3...", ".33gg33...", ".2344322..", ".2434322..", ".1244321..", "..g..g...."] },
  raven: { ramp: "ink", rows: ["..........", "...333....", "..33w3....", "gg3333....", "..23333...", "..2233333.", "...2222332", "....22..22", "....g.g...", ".........."] },
  bat: { ramp: "arcane", rows: ["..........", "2..3.3..2.", "22.333.22.", "2323g3232.", "2233333322", "2.22333.22", "....22....", "....2.....", "..........", ".........."] },
  wisp: { ramp: "ocean", rows: ["....3.....", "...33.....", "...343....", "..3443.2..", "..34w432..", ".234ww43..", ".23kwk43..", ".22444432.", "..223332..", "...222...."] },
  lantern: { ramp: "gold", rows: ["...g......", "..g.g.....", ".kkkkk....", ".g343g....", ".g4w4g....", ".g3w3g....", ".g343g....", ".kkkkk....", "..ggg.....", ".........."] },
  crystal: { ramp: "arcane", rows: ["....4.....", "...443....", "..44332...", ".4w43322..", ".4443322..", ".3443221..", "..34321...", "...321....", "....1.....", ".........."] },
  book: { ramp: "ember", rows: ["..........", ".22222....", ".2ggg22...", ".2g3g22...", ".2ggg22...", ".222222...", ".2wwwww...", ".222222...", "..........", ".........."] },
  star: { ramp: "gold", rows: ["....3.....", "....3.....", "...343....", "3334w4333.", ".334443...", "..3444....", "..33.33...", ".33...33..", "..........", ".........."] },
};

/** Hair colours that no skin, steel or trim shares, so a face can be given other hair without touching the face. */
const LOOSE_HAIR = new Set<RampName>(["rose", "ocean", "arcane", "forest", "ember"]);

/**
 * Change a portrait's hair, or say no. The journey log rules out repainting finished portraits, and that holds for
 * skin, clothes and any hair that shares its shades with them; this only recolours hair that stands alone.
 */
export function restyleHair(portrait: Sprite, own: RampName, want: RampName, race: string, build: string, job: string): Sprite | undefined {
  // This one portrait has fur, skin and hair in the same red.
  if (!LOOSE_HAIR.has(own) || (race === "beastkin" && build === "feminine" && job === "fighter")) return undefined;
  const shades = new Set([...DEFAULT_PALETTE[own], ...(own === "ocean" ? DEFAULT_PALETTE.night : [])]);
  const { W, H, grid } = portrait, hair = new Uint8Array(W * H), todo: number[] = [];
  const take = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H || hair[y * W + x] || !shades.has(grid[y]![x] ?? "")) return;
    hair[y * W + x] = 1; todo.push(y * W + x);
  };
  // Start at the top of the head and follow the hair down.
  for (let y = 0; y < H * 0.4; y++) for (let x = 0; x < W; x++) take(x, y);
  while (todo.length) {
    const i = todo.pop()!, x = i % W, y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) take(x + dx, y + dy);
  }
  return tint(portrait, (_c, x, y) => hair[y * W + x] === 1, want);
}

/** The ramps that shade together on the monsters, so a hide is repainted whole. */
const KIN: RampName[][] = [["forest", "code"], ["arcane", "night", "ocean"], ["steel", "ink"], ["ember", "rose"], ["gold", "umber", "earth", "skin"]];

const NEAREST = new Map<string, string>();
/** The palette shade closest to a colour from outside it. */
function onPalette(c: string): string {
  let hit = NEAREST.get(c);
  if (!hit) {
    hit = nearestColor(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), loadPalette());
    NEAREST.set(c, hit);
  }
  return hit;
}
/** The ramp a colour belongs to; a shade from outside the palette counts as its nearest ramp. */
const rampNear = (c: string): RampName => RAMP_OF.get(c) ?? RAMP_OF.get(onPalette(c)) ?? "ink";

/** Repaint a monster's main colour. Claws, eyes, horns and straps in other colours stay. */
export function tintFoe(sprite: Sprite, ramp: RampName, evolved = false): Sprite {
  const count = new Map<number, number>();
  for (const row of sprite.grid) for (const c of row) {
    if (!c || c === OUTLINE) continue;
    const kin = KIN.findIndex((k) => k.includes(rampNear(c)));
    // Greys and browns are usually stone, bone or straps: they only win when nothing brighter does.
    count.set(kin, (count.get(kin) ?? 0) + (kin === 2 || kin === 4 ? 0.6 : 1));
  }
  // A few of the game's later stages use shades of their own; shared art may only use the palette.
  const own = { ...sprite, grid: sprite.grid.map((row) => row.map((c) => (!c || RAMP_OF.has(c) ? c : onPalette(c)))) };
  const kin = KIN[[...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0]!;
  // A first-stage monster already in its own colour is left as drawn. Later stages change colour in the game's art, so they follow.
  if (kin[0] === ramp && !evolved) return own;
  // On stone, the darkest shades are the face and the cracks.
  const floor = kin.includes("steel") ? 50 : 0;
  return tint(own, (c) => kin.includes(rampNear(c)) && (c !== "#ffffff" || floor > 0) && luma(c) >= floor, ramp);
}

function bounds(grid: Grid): { l: number; t: number; r: number; b: number } | null {
  let l = Infinity, t = Infinity, r = -1, b = -1;
  grid.forEach((row, y) => row.forEach((c, x) => { if (c) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = y; } }));
  return r < 0 ? null : { l, t, r, b };
}

const touchesAir = (g: Grid, x: number, y: number) => !g[y - 1]?.[x] || !g[y + 1]?.[x] || !g[y]![x - 1] || !g[y]![x + 1];

/** Take off a glow line drawn around the outline, so it isn't mistaken for hide and survives a resize. */
export function stripRim(sprite: Sprite): Sprite {
  const out = copy(sprite);
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    const c = sprite.grid[y]![x];
    if (c && c !== OUTLINE && touchesAir(sprite.grid, x, y)) out.grid[y]![x] = null;
  }
  return out;
}

export function addRim(sprite: Sprite, color: string): Sprite {
  const out = copy(sprite);
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    if (sprite.grid[y]![x]) continue;
    if (sprite.grid[y - 1]?.[x] || sprite.grid[y + 1]?.[x] || sprite.grid[y]![x - 1] || sprite.grid[y]![x + 1]) out.grid[y]![x] = color;
  }
  return out;
}

/**
 * Fit finished pixel art into a canvas, feet on the ground. Art that already fits is only moved. Art that must
 * shrink takes the most common colour under each new pixel, so no new shades appear, and gets a fresh outline.
 */
export function fitSprite(sprite: Sprite, W: number, H: number, pad = 0): Sprite {
  const box = bounds(sprite.grid);
  const grid: Grid = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  if (!box) return { W, H, grid };
  const bw = box.r - box.l + 1, bh = box.b - box.t + 1;
  const scale = Math.min(1, (W - pad * 2) / bw, (H - pad * 2) / bh);
  const nw = Math.max(1, Math.floor(bw * scale)), nh = Math.max(1, Math.floor(bh * scale));
  const ox = Math.floor((W - nw) / 2), oy = H - pad - nh;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    if (scale === 1) { grid[oy + y]![ox + x] = sprite.grid[box.t + y]![box.l + x]!; continue; }
    const x0 = box.l + x / nw * bw, x1 = box.l + (x + 1) / nw * bw, y0 = box.t + y / nh * bh, y1 = box.t + (y + 1) / nh * bh;
    const seen = new Map<string | null, number>();
    for (let sy = Math.floor(y0); sy < Math.min(Math.ceil(y1), sprite.H); sy++) for (let sx = Math.floor(x0); sx < Math.min(Math.ceil(x1), sprite.W); sx++) {
      const area = (Math.min(x1, sx + 1) - Math.max(x0, sx)) * (Math.min(y1, sy + 1) - Math.max(y0, sy));
      const c = sprite.grid[sy]![sx]!;
      seen.set(c, (seen.get(c) ?? 0) + area);
    }
    grid[oy + y]![ox + x] = [...seen].sort((a, b) => b[1] - a[1])[0]![0];
  }
  const fitted = { W, H, grid };
  return scale === 1 ? fitted : reline(fitted);
}

/** Close the ink line where a resize opened it. */
function reline(sprite: Sprite): Sprite {
  const out = copy(sprite);
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    const c = sprite.grid[y]![x];
    if (c && c !== OUTLINE && y < sprite.H - 1 && touchesAir(sprite.grid, x, y)) out.grid[y]![x] = OUTLINE;
  }
  return out;
}

/** Grow a row of spines out of a monster's back. Each one starts on the body, so none can float. */
export function growSpines(sprite: Sprite, every: number, tall: number, ramp: RampName): Sprite {
  const out = copy(sprite);
  const box = bounds(sprite.grid);
  if (!box) return out;
  const [, mid, light, tip] = loadPalette().ramps[ramp] ?? DEFAULT_PALETTE[ramp];
  const roof = (x: number) => { for (let y = 0; y < sprite.H; y++) if (sprite.grid[y]![x]) return y; return -1; };
  const width = box.r - box.l;
  for (let x = box.l + Math.round(width * 0.12); x <= box.r - width * 0.12; x += every) {
    const y = roof(x);
    // Only from the upper half: a spine on a foot or a tail tip looks like a mistake.
    if (y < 0 || y > box.t + (box.b - box.t) * 0.55) continue;
    const lean = x < box.l + width / 2 ? -1 : 1;
    for (let i = -1; i < tall; i++) {
      const half = i < tall * 0.5 ? 1 : 0, cx = x + (i > tall * 0.6 ? lean : 0);
      for (let dx = -half; dx <= half; dx++) {
        const py = y - i, px = cx + dx;
        if (py < 1 || px < 1 || px >= sprite.W - 1) continue;
        if (i >= 0 || out.grid[py]![px]) out.grid[py]![px] = i >= tall - 2 ? tip! : dx < 0 ? light! : mid!;
      }
    }
  }
  return outlineNew(out, sprite);
}
