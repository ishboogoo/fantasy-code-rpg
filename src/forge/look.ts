// The look, as pictures: the pieces the maintainer picked (docs/ART_FORGE.md), on one small sheet for faces and one for
// monsters. They go along with the description to every image AI that takes examples, so different AIs aim at one style.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ForgeKind } from "./ai.ts";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "look");

/** One PNG, smaller than 512 by 512 because some services refuse larger examples. Undefined if the file isn't there. */
export function lookSheet(kind: ForgeKind): Buffer | undefined {
  const file = join(DIR, kind === "hero" ? "heroes.png" : "monsters.png");
  return existsSync(file) ? readFileSync(file) : undefined;
}

export const LOOK_WORDS = "The attached sheet shows finished art from this game. Match its pixel size, outlines, shading and colours, but draw a new character: never copy one from the sheet, and draw only one.";
