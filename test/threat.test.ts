import { test } from "node:test";
import assert from "node:assert/strict";
import { enemyStage } from "../src/enemies.ts";
import { baseXp } from "../src/rules.ts";
import { enemyHp, enemyMaxHp, enrageEnemy, evolveEnemy, healEnemy, reinforceEnemy, scaleEnemy } from "../src/threat.ts";
import type { Enemy, World } from "../src/types.ts";

function quest(over: Partial<Enemy> = {}): Enemy {
  return {
    id: "q1", name: "Login crashes", kind: "slime", questType: "fix", level: 1, description: "Login crashes",
    status: "lurking", budget: {}, criteria: [{ id: "fix", description: "it works", met: false }], ...over,
  };
}

test("task size scales species, stage, ATK and fleet", () => {
  const small = scaleEnemy(quest());
  assert.equal(small.kind, "slime");
  assert.ok((small.fleet?.length ?? 0) >= 1);
  const big = scaleEnemy(quest({
    level: 6, description: "Rewrite the billing pipeline, migrate every invoice, and keep the old API working for a long time.",
    criteria: [
      { id: "a", description: "a", met: false }, { id: "b", description: "b", met: false },
      { id: "c", description: "c", met: false }, { id: "d", description: "d", met: false },
    ],
    parts: [{ id: "p1", name: "API", criteria: ["a"] }, { id: "p2", name: "DB", criteria: ["b"] }],
    battlefield: ["src/**", "test/**"],
    budget: { gold: 4, maxTurns: 24 },
  }));
  assert.ok((big.might ?? 0) > (small.might ?? 0));
  assert.ok((big.atk ?? 0) >= (small.atk ?? 0));
  assert.ok((big.fleet?.length ?? 0) >= (small.fleet?.length ?? 0));
});

test("reinforcements, evolution, heal and enrage change the live enemy", () => {
  const enemy = quest();
  scaleEnemy(enemy, { keepKind: true });
  const before = enemy.fleet?.length ?? 1;
  reinforceEnemy(enemy);
  assert.ok((enemy.fleet?.length ?? 0) > before);

  const form = evolveEnemy(enemy);
  assert.equal(form.to, Math.min(2, form.from + 1));
  assert.equal(enemy.stage, form.to);
  assert.equal(enemy.fleet?.find((m) => m.role === "boss")?.stage, form.to);

  enemy.criteria[0]!.met = true;
  const heal = healEnemy(enemy);
  assert.ok(heal.healed >= 1);
  assert.equal(enemyHp(enemy), heal.hp);
  assert.equal(enemyMaxHp(enemy), heal.maxHp);

  const buff = enrageEnemy(enemy);
  assert.equal(enemy.rage, true);
  assert.ok(buff.atk >= 3);
  assert.ok(buff.def >= 3);
});

test("a stored next-form stage raises the board evolution stage", () => {
  const enemy = quest({ stage: 2 });
  const world: World = { version: 1, party: [], enemies: [enemy], treasury: { gold: 1, spent: 0 }, battles: [] };
  assert.equal(enemyStage(world, "q1"), 2);
});

test("scaling, phases and retries never raise the XP a quest pays", () => {
  const enemy = quest({ budget: { gold: 1, maxTurns: 12 } });
  const asked = baseXp(enemy);
  scaleEnemy(enemy, { keepKind: true });
  const level = enemy.level, might = enemy.might;
  for (let i = 0; i < 8; i++) scaleEnemy(enemy, { keepKind: true });
  assert.equal(enemy.level, level, "fighting again does not raise the level");
  assert.equal(enemy.might, might);
  for (let i = 0; i < 8; i++) { evolveEnemy(enemy); reinforceEnemy(enemy); enrageEnemy(enemy); }
  assert.ok(enemy.level <= level + 1, "phases add one level at most, however often they fire");
  assert.equal(enemy.baseLevel, 1);
  assert.equal(baseXp(enemy), asked, "XP stays on the level the quest was given");
});

test("a quest saved before baseLevel existed keeps paying for its own level", () => {
  const old = quest({ level: 3 });
  assert.equal(old.baseLevel, undefined);
  const before = baseXp(old);
  scaleEnemy(old, { keepKind: true });
  assert.equal(old.baseLevel, 3);
  assert.equal(baseXp(old), before);
});
