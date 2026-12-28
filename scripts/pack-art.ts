// Packs the finished pixel art inside assets/generators/*.cjs so the game downloads and starts faster.
// A picture pasted in as { W, H, grid } becomes { W, H, colors, pixels }: one letter per pixel, "." for see-through.
// Nothing is lost, and pictures already packed stay as they are.
//
//   node scripts/pack-art.ts
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

interface Loose { W: number; H: number; grid: Array<Array<string | null>> }
interface Packed { W: number; H: number; colors: string[]; pixels: string }

// 90 letters that need no escaping inside a quoted string.
const LETTERS = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => !`"'\\.`.includes(c)).join("");

export function pack(art: Loose | Packed): Loose | Packed {
  if (!("grid" in art)) return art;
  const colors: string[] = [];
  let pixels = "";
  for (const row of art.grid) for (let x = 0; x < art.W; x++) {
    const c = row[x] ?? null;
    if (c === null) { pixels += "."; continue; }
    let i = colors.indexOf(c);
    if (i < 0) i = colors.push(c) - 1;
    if (i >= LETTERS.length) return art; // too many colors for one letter each: leave it as it is
    pixels += LETTERS[i];
  }
  return { W: art.W, H: art.H, colors, pixels };
}

/** Every line that starts "var BAKED_NAME = {" and holds pictures, packed. */
export function packFile(source: string): string {
  return source.split("\n").map((line) => {
    const m = /^var BAKED_[A-Z]+ = (\{"[\s\S]*\});$/.exec(line);
    if (!m) return line;
    const art = JSON.parse(m[1]!) as Record<string, Loose | Packed>;
    return line.slice(0, line.indexOf("{")) + JSON.stringify(Object.fromEntries(Object.entries(art).map(([k, v]) => [k, pack(v)]))) + ";";
  }).join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const name of ["portrait", "hero", "foe"]) {
    const file = join(import.meta.dirname, "..", "assets", "generators", `${name}.cjs`);
    const before = readFileSync(file, "utf8"), after = packFile(before);
    if (after !== before) writeFileSync(file, after);
    console.log(`${name}: ${Math.round(before.length / 1024)} KB → ${Math.round(after.length / 1024)} KB`);
  }
}
