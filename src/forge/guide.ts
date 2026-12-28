// The forge's link to the party: one of your own wired heroes reads the description and picks the parts.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask, pickHelper } from "../stages.ts";
import type { Store } from "../store.ts";
import type { Character, World } from "../types.ts";
import type { Guide } from "./index.ts";

/** The hero who would pick the parts, or nobody when only practice heroes are in the party. */
export function artHelper(world: World): Character | undefined {
  const practice = new Set(world.party.filter((c) => c.adapter === "mock").map((c) => c.id));
  return pickHelper(world, ["bard", "mage"], practice);
}

export function artGuide(world: World, store: Store): Guide | undefined {
  const hero = artHelper(world);
  if (!hero) return undefined;
  return async (prompt) => {
    // Picking parts needs none of your files, so the hero answers from an empty folder.
    const cwd = mkdtempSync(join(tmpdir(), "fcrpg-artist-"));
    try { return { text: (await ask(world, hero, prompt, cwd, store, 4)).text, by: hero.name }; }
    finally { rmSync(cwd, { recursive: true, force: true }); }
  };
}
