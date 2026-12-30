// The Tavern's paperwork: making a new hero.

import { ADAPTERS } from "./adapters/index.ts";
import { JOB_TITLES } from "./rules.ts";
import type { AdapterKind, Character, JobLine, Specialty, World } from "./types.ts";

// Optional, named volunteers. They never take a slot in the starter party.
export const PRACTICE_SPECIALISTS = [
  { id: "sable", name: "Sable", specialty: "cartographer", job: "mage", race: "corvid", build: "feminine" },
  { id: "bront", name: "Bront", specialty: "mason", job: "fighter", race: "stonekin", build: "masculine" },
  { id: "nix", name: "Nix", specialty: "tracker", job: "thief", race: "kitsune", build: "feminine" },
  { id: "sol", name: "Sol", specialty: "sentinel", job: "cleric", race: "sunborn", build: "masculine" },
  { id: "pollen", name: "Pollen", specialty: "herald", job: "bard", race: "sylvan", build: "feminine" },
  { id: "tide", name: "Tide", specialty: "navigator", job: "mage", race: "merfolk", build: "masculine" },
] as const satisfies readonly {
  id: string; name: string; specialty: Specialty; job: JobLine; race: string; build: "feminine" | "masculine";
}[];

/** Learning a tactic must not change the automatic workers in a connected project.
 * A demo guild only assigns mock heroes, even in an older mixed save. */
export function automaticRoster(world: World): Character[] {
  if (world.practice) return world.party.filter(c => c.adapter === "mock");
  if (world.party.some(c => c.adapter !== "mock"))
    return world.party.filter(c => c.adapter !== "mock" || !c.specialty);
  return world.party;
}

/** Accept only a catalog id. No caller-provided hero fields, tools, or connections. */
export function recruitPracticeSpecialist(world: World, id: unknown): Character {
  const p = PRACTICE_SPECIALISTS.find(h => h.id === id);
  if (!p) throw new Error("No such hero.");
  return recruit(world, p.name, "mock", p.job, {
    specialty: p.specialty, look: { race: p.race, build: p.build },
  });
}

export function newCharacter(name: string, adapter: AdapterKind, job: JobLine, extra: Partial<Character> = {}): Character {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "hero", name, adapter, job,
    tier: 0, level: 1, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: new Date().toISOString(), ...extra,
  };
}

/** Add a hero to the guild, with the checks every way of recruiting shares. */
export function recruit(world: World, name: string, adapter: AdapterKind, job: JobLine, extra: Partial<Character> = {}): Character {
  if (!name.trim() || name.length > 24) throw new Error("A hero needs a name of 1 to 24 characters.");
  if (!Object.hasOwn(ADAPTERS, adapter)) throw new Error(`Unknown AI connection ${adapter}. Choose one of: ${Object.keys(ADAPTERS).join(", ")}.`);
  if (!JOB_TITLES[job]) throw new Error(`Unknown job ${job}. Choose one of: ${Object.keys(JOB_TITLES).join(", ")}.`);
  const c = newCharacter(name.trim(), adapter, job, extra);
  if (world.party.some((x) => x.id === c.id)) throw new Error(`${c.name} is already in the guild.`);
  world.party.push(c);
  return c;
}
