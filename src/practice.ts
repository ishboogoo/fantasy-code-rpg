// The practice guild (`fcrpg play --demo`) may stage things for show: call in reinforcements, reveal a
// boss's next form, heal it, enrage it, or open new land. In a real guild, danger and progress come only
// from real work: a boss changes by itself when its task grows or a check fails, and land opens by playing.

import type { World } from "./types.ts";

export function isPractice(world: World): boolean { return world.practice === true; }

export function practiceOnly(world: World): void {
  if (!isPractice(world)) throw new Error("That only works in the practice guild (fcrpg play --demo). In a real guild, bosses and new lands come from real work.");
}
