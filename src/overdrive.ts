// Party Rally gauge (saved as "overdrive") (0–100). Charges on clean wins, high-REL turns, and successful combos.
// Spending it on a boss / high-level quest unlocks 3-API Council Pincer.

import type { Character, Enemy, World } from "./types.ts";
import { recordFor, reliability } from "./rules.ts";
import { vendor } from "./party.ts";

export const OVERDRIVE_MAX = 100;
export const OVERDRIVE_SPEND = 100;

export function overdriveOf(world: World): number {
  const n = Number(world.overdrive ?? 0);
  return Math.max(0, Math.min(OVERDRIVE_MAX, Number.isFinite(n) ? n : 0));
}

export function chargeOverdrive(world: World, amount: number): number {
  world.overdrive = Math.max(0, Math.min(OVERDRIVE_MAX, overdriveOf(world) + amount));
  return world.overdrive;
}

export function chargeForTurn(world: World, hero: Character, comboOk: boolean, checksGained: boolean): number {
  let add = 0;
  if (checksGained) add += 6;
  if (reliability(recordFor(hero)) >= 0.7) add += 4;
  if (comboOk) add += 12;
  return add ? chargeOverdrive(world, add) : overdriveOf(world);
}

export function chargeForWin(world: World, clean: boolean): number {
  return chargeOverdrive(world, clean ? 18 : 8);
}

export function canSpendOverdrive(world: World, enemy: Enemy): boolean {
  if (overdriveOf(world) < OVERDRIVE_SPEND) return false;
  return enemy.kind === "dragon" || enemy.level >= 8 || !!enemy.phases?.length;
}

export function spendOverdrive(world: World): boolean {
  if (overdriveOf(world) < OVERDRIVE_SPEND) return false;
  world.overdrive = 0;
  return true;
}

/** Up to three fighters from distinct providers, then fill from whoever remains. */
export function councilPincerParty(party: Character[], max = 3): Character[] {
  const picked: Character[] = [];
  const seen = new Set<string>();
  for (const c of party) {
    const v = vendor(c);
    if (v === "unknown") continue;
    if (seen.has(v)) continue;
    picked.push(c); seen.add(v);
    if (picked.length >= max) return picked;
  }
  for (const c of party) {
    if (picked.includes(c)) continue;
    picked.push(c);
    if (picked.length >= max) break;
  }
  return picked;
}

export function overdriveBar(value: number, width = 10): string {
  const n = Math.round((Math.max(0, Math.min(OVERDRIVE_MAX, value)) / OVERDRIVE_MAX) * width);
  return "█".repeat(n) + "░".repeat(width - n);
}
