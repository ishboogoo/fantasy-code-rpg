// Enemy states, read from the battle ledger and the Treasure Vault.
// The stored status is a cache of this reading, so it cannot drift from what
// actually happened: a fight, a review, a keep, an undo, a retry, or a drop.

import type { BattleReport, Enemy, EnemyStatus, World } from "./types.ts";

/** After this many settled failures, the enemy leaves. Same cap as the stop-hook pushes. */
export const MAX_FAILED_ATTEMPTS = 3;

export const ENEMY_STATES: EnemyStatus[] = ["lurking", "engaged", "review", "defeated", "enraged", "escaped"];

/**
 * Typical moves while a quest is live. `syncEnemy` does not consult this table:
 * the status is a reading of the ledger and the latest close, so a reload, a
 * crash, or a later close-as-done can rewrite it without stepping through here.
 */
export const ENEMY_TRANSITIONS: Record<EnemyStatus, EnemyStatus[]> = {
  lurking: ["engaged", "defeated", "escaped"],
  engaged: ["review", "defeated", "enraged", "escaped"],
  review: ["defeated", "enraged", "escaped"],
  enraged: ["engaged", "defeated", "escaped"],
  defeated: [],
  escaped: ["defeated"],
};

export function isEnemyStatus(value: string): boolean {
  return (ENEMY_STATES as string[]).includes(value) || value === "fled";
}

/** A quest still on the board: not finished, and not gone. */
export function isOpenEnemy(status: string): boolean {
  return status !== "defeated" && status !== "escaped" && status !== "fled";
}

export function battlesFor(world: World, enemyId: string): BattleReport[] {
  return world.battles.filter((b) => b.enemyId === enemyId);
}

export function pendingReview(world: World, enemyId: string): BattleReport | undefined {
  return battlesFor(world, enemyId).find((b) => b.review === "pending");
}

/**
 * A victory that actually stuck. An undone victory is a loss. A victory still
 * waiting at the Treasure Vault is not done yet. Conditions only you can prove
 * count once you Keep.
 */
export function keptVictory(b: BattleReport): boolean {
  if (b.handoff?.needsVerification || b.vault?.partial) return false;
  if (b.vault && b.awaitingYou?.some(id => !b.vault?.answers.some(a => a.id === id && a.answer === "yes"))) return false;
  if (b.review === "undone" || b.review === "pending") return false;
  if (b.verdict.outcome !== "victory") return false;
  if (b.awaitingYou?.length && b.review !== "kept") return false;
  return true;
}

/** Settled battles that did not end as a kept victory. A result still at the Vault is not counted yet. */
export function failedAttempts(world: World, enemyId: string): number {
  return battlesFor(world, enemyId).filter((b) => b.review !== "pending" && !keptVictory(b)).length;
}

/**
 * How far the enemy has evolved. Read from the same settled failures as the state machine:
 * stage 0 before any loss, stage 1 after one, stage 2 after two. A result still at the Vault
 * does not advance the stage. Three losses make the enemy escape, so stage 2 is the last form on the board.
 */
export function enemyStage(world: World, enemyId: string): 0 | 1 | 2 {
  const failed = failedAttempts(world, enemyId);
  const enemy = world.enemies.find((e) => e.id === enemyId);
  const fromSize = enemy?.might != null ? (enemy.might >= 12 ? 2 : enemy.might >= 7 ? 1 : 0) : 0;
  const fromLoss = failed >= 2 ? 2 : failed >= 1 ? 1 : 0;
  const stored = enemy?.stage ?? 0;
  return Math.max(fromLoss, fromSize, stored) as 0 | 1 | 2;
}

/** Old guilds stored fled / defeated without a close record. Recover that player action once. */
export function migrateEnemyCloses(world: World): void {
  for (const enemy of world.enemies) {
    if (enemy.closed) continue;
    if (enemy.status === "fled" || enemy.status === "escaped") {
      enemy.closed = "dropped";
      continue;
    }
    if (enemy.status !== "defeated") continue;
    const battles = battlesFor(world, enemy.id);
    if (battles.some(keptVictory) || battles.some((b) => b.review === "pending")) continue;
    enemy.closed = "done";
  }
}

/**
 * The enemy's state from real outcomes:
 * - review while a battle waits at the Treasure Vault
 * - defeated after a kept victory, or after you close it as done
 * - escaped after you drop it, or after three settled failures
 * - enraged after a settled failure that can still be retried
 * - lurking when nobody has fought it yet
 *
 * Pass `live` while a battle is running so engaged is kept until the fight ends.
 */
export function enemyState(world: World, enemy: Enemy, live = false): EnemyStatus {
  if (live && enemy.status === "engaged") return "engaged";
  if (pendingReview(world, enemy.id)) return "review";
  // An explicit close is the player's latest word. A cached escaped flag from an
  // earlier drop must not override a later close-as-done.
  if (enemy.closed === "done") return "defeated";
  if (enemy.closed === "dropped" || enemy.status === "fled") return "escaped";
  const battles = battlesFor(world, enemy.id);
  if (enemy.status === "escaped" && !battles.length) return "escaped";
  if (enemy.status === "defeated" && !battles.length) return "defeated";
  if (battles.some(keptVictory)) return "defeated";
  const failed = failedAttempts(world, enemy.id);
  if (failed >= MAX_FAILED_ATTEMPTS) return "escaped";
  if (failed > 0) return "enraged";
  return "lurking";
}

export function canTransition(from: EnemyStatus, to: EnemyStatus): boolean {
  return from === to || ENEMY_TRANSITIONS[from].includes(to);
}

/**
 * Write the derived state onto the enemy. Call after every battle, keep, undo, or close.
 * This does not call `canTransition`: the cache is rewritten from the ledger and
 * the close record, which can correct a stale flag or honour a later close-as-done
 * without walking the live-battle path.
 */
export function syncEnemy(world: World, enemy: Enemy, live = false): EnemyStatus {
  const next = enemyState(world, enemy, live);
  enemy.status = next;
  return next;
}

export function syncEnemyStates(world: World, liveEnemyId?: string): void {
  migrateEnemyCloses(world);
  for (const enemy of world.enemies) syncEnemy(world, enemy, liveEnemyId === enemy.id);
}

/** Why a battle cannot start, or null when it can. */
export function battleBlocked(world: World, enemy: Enemy): string | null {
  const state = enemyState(world, enemy);
  if (state === "defeated") return `${enemy.name} is already defeated.`;
  if (state === "escaped") {
    return enemy.closed === "dropped" || enemy.status === "fled"
      ? `${enemy.name} was dropped. Spawn or request it again if you still want it done.`
      : `${enemy.name} escaped after ${MAX_FAILED_ATTEMPTS} failed attempts. Spawn or request it again if you still want it done.`;
  }
  if (state === "review") {
    const pending = pendingReview(world, enemy.id);
    return `${enemy.name} is waiting at the Treasure Vault. Keep or undo battle ${pending?.id ?? ""} first.`.replace("  ", " ");
  }
  if (state === "engaged") return `${enemy.name} is already in battle.`;
  return null;
}
