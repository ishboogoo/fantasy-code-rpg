// The game's shaded palette ramps, from assets/style/style.json (copied here so a packed
// install still forges art when the style file is not on disk).

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type RampName =
  | "ink" | "night" | "steel" | "ember" | "forest" | "gold" | "ocean"
  | "arcane" | "earth" | "skin" | "umber" | "rose" | "code";

export const DEFAULT_PALETTE: Record<RampName, [string, string, string, string]> = {
  ink: ["#08081c", "#1a1428", "#3a3450", "#6a6488"],
  night: ["#0a1148", "#142070", "#2a3c9c", "#6a80e0"],
  steel: ["#6c7890", "#a8b4c8", "#e0e8f0", "#ffffff"],
  ember: ["#9a2a20", "#e05a38", "#ff9a70", "#ffd0b0"],
  forest: ["#2c5020", "#4c8038", "#80b060", "#c8e8a0"],
  gold: ["#9a7018", "#e0b040", "#ffe090", "#fff6d0"],
  ocean: ["#2458a8", "#4890e0", "#90d0ff", "#d8f0ff"],
  arcane: ["#2a1e44", "#5a38a0", "#9a68e0", "#d0a8ff"],
  earth: ["#4a2a18", "#6c4028", "#a07848", "#c8a070"],
  skin: ["#c07850", "#f0b088", "#ffd8b8", "#fff0e0"],
  umber: ["#6c4428", "#a06840", "#c89068", "#e8b890"],
  rose: ["#a03860", "#e06088", "#ff90b0", "#ffd0e0"],
  code: ["#0a3a1e", "#1f8a3c", "#7dff9a", "#e8ffe8"],
};

export const RAMP_NAMES = Object.keys(DEFAULT_PALETTE) as RampName[];

export interface Palette {
  ramps: Record<string, string[]>;
  colors: string[];
  rgb: Array<[number, number, number]>;
}

function hexRgb(c: string): [number, number, number] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

export function loadPalette(): Palette {
  const path = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "style", "style.json");
  let ramps: Record<string, string[]> = DEFAULT_PALETTE;
  if (existsSync(path)) {
    try {
      const json = JSON.parse(readFileSync(path, "utf8")) as { palette?: Record<string, string[]> };
      if (json.palette && Object.keys(json.palette).length) ramps = json.palette;
    } catch { /* keep the built-in ramps */ }
  }
  const colors: string[] = [];
  for (const ramp of Object.values(ramps)) for (const c of ramp) if (!colors.includes(c)) colors.push(c);
  return { ramps, colors, rgb: colors.map(hexRgb) };
}

export function nearestColor(r: number, g: number, b: number, pal: Palette): string {
  let best = pal.colors[0]!, bestD = Infinity;
  for (let i = 0; i < pal.rgb.length; i++) {
    const [pr, pg, pb] = pal.rgb[i]!;
    const d = (r - pr) * (r - pr) + (g - pg) * (g - pg) + (b - pb) * (b - pb);
    if (d < bestD) { bestD = d; best = pal.colors[i]!; }
  }
  return best;
}

export function rampOf(name: string, pal: Palette = loadPalette()): string[] {
  return pal.ramps[name] ?? pal.ramps.forest ?? DEFAULT_PALETTE.forest;
}

export function isPaletteColor(c: string, pal: Palette = loadPalette()): boolean {
  return pal.colors.includes(c.toLowerCase()) || pal.colors.includes(c);
}
