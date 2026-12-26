// Task-scaled enemy strength and live fleet reinforcements.
// Bigger quests grow into tougher species, higher level, later evolution, and extra bodies.

import type { Enemy, EnemyKind } from "./types.ts";

export type FleetRole = "vanguard" | "flanker" | "boss";
export interface FleetMember {
  id: string;
  name: string;
  kind: EnemyKind;
  stage: 0 | 1 | 2;
  role: FleetRole;
}

const LADDER: EnemyKind[] = ["slime", "goblin", "orc", "wyvern", "golem", "lich", "dragon"];

export function taskScore(enemy: Pick<Enemy, "level" | "baseLevel" | "criteria" | "parts" | "battlefield" | "budget" | "request" | "description" | "name" | "risk">): number {
  const text = `${enemy.request ?? ""} ${enemy.description ?? ""} ${enemy.name ?? ""}`;
  let score = Math.max(1, enemy.baseLevel ?? (enemy.level || 1));
  score += Math.max(0, (enemy.criteria?.length ?? 1) - 1) * 1.4;
  score += (enemy.parts?.length ?? 0) * 2.2;
  score += Math.min(5, enemy.battlefield?.length ?? 0);
  score += Math.min(4, Math.floor(text.length / 90));
  score += Math.min(4, enemy.budget?.gold ?? 0);
  score += Math.min(3, Math.floor((enemy.budget?.maxTurns ?? 0) / 8));
  if (enemy.risk?.risky) score += 2;
  return Math.round(score * 10) / 10;
}

export function kindForScore(score: number): EnemyKind {
  if (score >= 16) return "dragon";
  if (score >= 13) return "lich";
  if (score >= 10) return "golem";
  if (score >= 8) return "wyvern";
  if (score >= 6) return "orc";
  if (score >= 3.2) return "goblin";
  return "slime";
}

export function stageForScore(score: number): 0 | 1 | 2 {
  if (score >= 12) return 2;
  if (score >= 7) return 1;
  return 0;
}

export function strongerKind(a: EnemyKind, b: EnemyKind): EnemyKind {
  return LADDER.indexOf(b) > LADDER.indexOf(a) ? b : a;
}

export function seedFleet(enemy: Enemy): FleetMember[] {
  if (enemy.fleet?.length) return enemy.fleet;
  const score = enemy.might ?? taskScore(enemy);
  const stage = Math.max(stageForScore(score), enemy.stage ?? 0) as 0 | 1 | 2;
  const fleet: FleetMember[] = [];
  if (score >= 6) fleet.push({ id: `${enemy.id}-van`, name: "Vanguard", kind: score >= 10 ? "orc" : "goblin", stage: 0, role: "vanguard" });
  if (score >= 11) fleet.push({ id: `${enemy.id}-flank`, name: "Flanker", kind: "wyvern", stage: 1, role: "flanker" });
  fleet.push({ id: enemy.id, name: enemy.name, kind: enemy.kind, stage, role: "boss" });
  enemy.fleet = fleet;
  return fleet;
}

/**
 * Raise kind, level, ATK and fleet to match the task. Explicit spawn kinds stay unless the task outranks them.
 * The score always starts from the level the quest was given, so scaling again (every battle does) changes nothing.
 */
export function scaleEnemy(enemy: Enemy, opts: { keepKind?: boolean } = {}): Enemy {
  enemy.baseLevel ??= Math.max(1, enemy.level || 1);
  const score = taskScore(enemy);
  enemy.might = score;
  enemy.atk = 1 + Math.floor(score / 4);
  enemy.level = Math.max(enemy.baseLevel, Math.min(10, Math.round(score)));
  if (!opts.keepKind) enemy.kind = strongerKind(enemy.kind, kindForScore(score));
  seedFleet(enemy);
  const stage = Math.max(stageForScore(score), enemy.stage ?? 0) as 0 | 1 | 2;
  for (const member of enemy.fleet ?? []) {
    if (member.role === "boss") {
      member.kind = enemy.kind;
      member.name = enemy.name;
      member.stage = Math.max(member.stage, stage) as 0 | 1 | 2;
    }
  }
  return enemy;
}

export function enemyHp(enemy: Enemy): number {
  return enemy.criteria.filter((k) => !k.met).length + (enemy.bonusHp ?? 0);
}

export function enemyMaxHp(enemy: Enemy): number {
  return enemy.criteria.length + (enemy.bonusHp ?? 0);
}

export function reinforceEnemy(enemy: Enemy): FleetMember[] {
  scaleEnemy(enemy, { keepKind: true });
  const n = enemy.fleet?.length ?? 1;
  const extra: FleetMember = {
    id: `${enemy.id}-r${n}`,
    name: n >= 4 ? "Orc Guard" : "Goblin Scout",
    kind: n >= 4 ? "orc" : "goblin",
    stage: 0,
    role: "vanguard",
  };
  enemy.fleet = [extra, ...(enemy.fleet ?? [])];
  enemy.might = (enemy.might ?? taskScore(enemy)) + 2;
  enemy.atk = (enemy.atk ?? 1) + 1;
  enemy.level = Math.min(10, (enemy.level || 1) + 1);
  return enemy.fleet;
}

/** Next Form: raise the boss one evolution stage, swap the fleet sprite, and boost stats. */
export function evolveEnemy(enemy: Enemy): { from: 0 | 1 | 2; to: 0 | 1 | 2 } {
  scaleEnemy(enemy, { keepKind: true });
  const from = (Math.max(enemy.stage ?? 0, ...(enemy.fleet ?? []).filter((m) => m.role === "boss").map((m) => m.stage), 0) as 0 | 1 | 2);
  const to = Math.min(2, from + 1) as 0 | 1 | 2;
  enemy.stage = to;
  enemy.might = (enemy.might ?? taskScore(enemy)) + 3;
  enemy.atk = (enemy.atk ?? 1) + 1;
  enemy.def = (enemy.def ?? 1) + 1;
  enemy.level = Math.min(10, (enemy.level || 1) + 1);
  for (const member of enemy.fleet ?? []) {
    if (member.role === "boss") member.stage = to;
  }
  return { from, to };
}

/** Cura / Regen: refill HP, including a little overheal when the enemy is already full. */
export function healEnemy(enemy: Enemy, amount?: number): { hp: number; maxHp: number; healed: number } {
  const before = enemyHp(enemy);
  const max = Math.max(1, enemy.criteria.length);
  const missing = Math.max(0, max - before);
  const healed = amount ?? (missing > 0 ? Math.max(1, Math.ceil(missing / 2) || 1) : 1);
  enemy.bonusHp = (enemy.bonusHp ?? 0) + healed;
  return { hp: enemyHp(enemy), maxHp: enemyMaxHp(enemy), healed };
}

/** Copy mid-battle phase changes written by a demo trigger onto the live fight. */
export function absorbPhase(live: Enemy, stored: Enemy): void {
  if (stored.stage != null) live.stage = Math.max(live.stage ?? 0, stored.stage) as 0 | 1 | 2;
  if (stored.fleet?.length) live.fleet = stored.fleet;
  if (stored.bonusHp != null) live.bonusHp = Math.max(live.bonusHp ?? 0, stored.bonusHp);
  if (stored.rage) live.rage = true;
  if (stored.atk != null) live.atk = Math.max(live.atk ?? 1, stored.atk);
  if (stored.def != null) live.def = Math.max(live.def ?? 1, stored.def);
  if (stored.might != null) live.might = Math.max(live.might ?? 0, stored.might);
  if (stored.level != null) live.level = Math.max(live.level ?? 1, stored.level);
}

/** Power-Up / Enrage: glowing aura plus ATK and DEF. */
export function enrageEnemy(enemy: Enemy): { atk: number; def: number } {
  scaleEnemy(enemy, { keepKind: true });
  enemy.rage = true;
  enemy.atk = (enemy.atk ?? 1) + 2;
  enemy.def = (enemy.def ?? 1) + 2;
  enemy.might = (enemy.might ?? taskScore(enemy)) + 2;
  return { atk: enemy.atk, def: enemy.def };
}
