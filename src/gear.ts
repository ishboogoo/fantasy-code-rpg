// Equipment and relics: swappable guardrails. Weapon = verification gate,
// Armor = hard boundary, Accessory = prompt checklist. Relics drop from tough wins.

import type { Character, Enemy, World } from "./types.ts";

export type GearSlot = "weapon" | "armor" | "accessory";

export interface GearItem {
  id: string;
  slot: GearSlot;
  name: string;
  plain: string;
  tech: string;
  /** Weapon: shell command that must exit 0 after a turn. */
  check?: string;
  /** Armor: max diff LOC and/or max files. */
  maxLoc?: number;
  maxFiles?: number;
  /** Accessory: checklist injected into the hero prompt. */
  checklist?: string[];
  relic?: boolean;
}

export const STARTER_GEAR: GearItem[] = [
  { id: "weapon-typecheck", slot: "weapon", name: "Typecheck Blade", plain: "After the turn, a type check looks for names and shapes that do not fit.", tech: "Runs tsc --noEmit when tsconfig.json exists.", check: "node -e \"const fs=require('fs');const {spawnSync}=require('child_process');if(!fs.existsSync('tsconfig.json'))process.exit(0);const r=spawnSync('npx',['--no-install','tsc','--noEmit'],{stdio:'inherit'});process.exit(r.status??1);\"" },
  { id: "weapon-tests", slot: "weapon", name: "Trial Edge", plain: "After the turn, the project's tests are run as a proof.", tech: "Runs npm test when package.json defines a test script.", check: "node -e \"const fs=require('fs');const {spawnSync}=require('child_process');if(!fs.existsSync('package.json'))process.exit(0);const p=JSON.parse(fs.readFileSync('package.json','utf8'));if(!p.scripts||!p.scripts.test)process.exit(0);const r=spawnSync('npm',['test'],{stdio:'inherit',shell:true});process.exit(r.status??1);\"" },
  { id: "armor-tight", slot: "armor", name: "Tight Mail", plain: "Keeps the change small so a later hero can still understand it.", tech: "Max 80 diff LOC.", maxLoc: 80 },
  { id: "armor-scope", slot: "armor", name: "Scope Shield", plain: "Limits how many files one turn may touch.", tech: "Max 6 files per turn.", maxFiles: 6 },
  { id: "acc-test-first", slot: "accessory", name: "Red-Green Charm", plain: "Reminds the hero to write a failing test before the fix.", tech: "Prompt checklist: failing test first.", checklist: ["Write or identify a failing test before changing production code.", "Leave the test in place as proof."] },
  { id: "acc-small-diff", slot: "accessory", name: "Focus Ring", plain: "Reminds the hero to change only what the quest asks.", tech: "Prompt checklist: smallest diff that meets the criteria.", checklist: ["Touch the fewest files that can meet the victory conditions.", "Do not refactor unrelated code."] },
  { id: "acc-types", slot: "accessory", name: "Sigil of Shapes", plain: "Reminds the hero to match existing types.", tech: "Prompt checklist: reuse existing types; no invented APIs.", checklist: ["Reuse existing types and function names.", "Do not invent APIs that are not in the codebase."] },
];

export function gearCatalog(world: World): GearItem[] {
  const relics = (world.relics ?? []).map((r) => r.item);
  const seen = new Set<string>();
  const out: GearItem[] = [];
  for (const g of [...STARTER_GEAR, ...relics]) {
    if (seen.has(g.id)) continue;
    seen.add(g.id); out.push(g);
  }
  return out;
}

export function findGear(world: World, id: string): GearItem | undefined {
  return gearCatalog(world).find((g) => g.id === id);
}

export function ensureInventory(world: World): void {
  world.inventory ??= STARTER_GEAR.map((g) => g.id);
  world.relics ??= [];
  world.overdrive ??= 0;
  for (const id of STARTER_GEAR.map((g) => g.id)) if (!world.inventory.includes(id)) world.inventory.push(id);
}

export function equipped(c: Character, slot: GearSlot): string | undefined {
  return c.gear?.[slot];
}

export function equip(world: World, hero: Character, itemId: string): GearItem {
  ensureInventory(world);
  const item = findGear(world, itemId);
  if (!item) throw new Error(`No gear named ${itemId}.`);
  if (!world.inventory!.includes(item.id) && !item.relic) throw new Error(`${item.name} is not in the inventory.`);
  if (item.relic && !(world.relics ?? []).some((r) => r.item.id === item.id) && !world.inventory!.includes(item.id)) {
    throw new Error(`${item.name} has not been earned yet.`);
  }
  hero.gear = { ...(hero.gear ?? {}), [item.slot]: item.id };
  return item;
}

export function unequip(hero: Character, slot: GearSlot): void {
  if (!hero.gear) return;
  delete hero.gear[slot];
}

export function accessoryPrompt(world: World, hero: Character): string {
  const id = hero.gear?.accessory;
  if (!id) return "";
  const item = findGear(world, id);
  if (!item?.checklist?.length) return "";
  return ["", `## Accessory: ${item.name}`, ...item.checklist.map((l) => `- ${l}`)].join("\n");
}

export function armorLimits(world: World, hero: Character): { maxLoc?: number; maxFiles?: number } {
  const id = hero.gear?.armor;
  const item = id ? findGear(world, id) : undefined;
  return { maxLoc: item?.maxLoc, maxFiles: item?.maxFiles };
}

export function weaponCheck(world: World, hero: Character): string | undefined {
  const id = hero.gear?.weapon;
  return id ? findGear(world, id)?.check : undefined;
}

export interface RelicDrop {
  id: string;
  earnedAt: string;
  quest: string;
  item: GearItem;
}

/** Tough quests drop a reusable relic the whole guild can equip later. */
export function maybeDropRelic(world: World, enemy: Enemy, victory: boolean): RelicDrop | null {
  if (!victory) return null;
  if (enemy.level < 6 && enemy.kind !== "dragon" && enemy.kind !== "lich" && enemy.kind !== "golem") return null;
  ensureInventory(world);
  const drop: RelicDrop = {
    id: `relic-${enemy.id}-${Date.now().toString(36)}`,
    earnedAt: new Date().toISOString(),
    quest: enemy.id,
    item: {
      id: `relic-${enemy.kind}-checklist`,
      slot: "accessory",
      name: `${enemy.name} Relic`,
      plain: `A proven checklist from beating ${enemy.name}.`,
      tech: `Relic from ${enemy.id}: keep the winning constraints.`,
      checklist: [
        `Quest pattern from ${enemy.name}: prove every victory condition.`,
        enemy.guard ? `Keep the guard passing: ${enemy.guard}` : "Run the project's tests before claiming done.",
        enemy.battlefield ? `Stay on the battlefield: ${enemy.battlefield.join(", ")}` : "Do not wander into unrelated files.",
      ],
      relic: true,
    },
  };
  if ((world.relics ?? []).some((r) => r.item.id === drop.item.id)) return null;
  world.relics!.push(drop);
  if (!world.inventory!.includes(drop.item.id)) world.inventory!.push(drop.item.id);
  return drop;
}
