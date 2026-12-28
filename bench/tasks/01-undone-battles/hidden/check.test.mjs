import { test } from "node:test";
import assert from "node:assert/strict";
import { scanScreen } from "../src/render.ts";
const hero = (id) => ({ id, name: id, adapter: "mock", job: "fighter", tier: 1, level: 3, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
const b = (id, outcome, review, who = "aria") => ({ id, enemyId: id, party: [{ characterId: who, share: 1 }], costGold: 0, costMp: 0, turns: 1, review,
  verdict: { outcome, correctness: 1, quality: 1, notes: "", judgedBy: "tests" }, xpAwarded: {}, promotions: [], curses: [], at: "" });
const scan = (...battles) => scanScreen({ version: 1, party: [hero("aria"), hero("rook")], enemies: [], treasury: { gold: 5, spent: 0 }, battles }, "aria").replace(/\s+/g, " ");
const has = (out, won, retreat, defeats, critical) => {
  assert.match(out, new RegExp(`\\b${won} won\\b`)); assert.match(out, new RegExp(`\\b${retreat} retreat`));
  assert.match(out, new RegExp(`\\b${defeats} defeats?\\b`)); assert.match(out, new RegExp(`\\b${critical} critical\\b`));
};
test("core: an undone win counts as a defeat", () => has(scan(b("a", "victory", "undone")), 0, 0, 1, 0));
test("core: a kept win is still a win", () => has(scan(b("a", "victory", "kept"), b("c", "victory", "pending")), 2, 0, 0, 0));
test("core: an undone critical failure stays critical", () => has(scan(b("a", "critical", "undone")), 0, 0, 0, 1));
test("edge: an undone retreat counts as a defeat", () => has(scan(b("a", "retreat", "undone")), 0, 0, 1, 0));
test("edge: a mix adds up, and other heroes' battles are left out", () => {
  const out = scan(b("a", "victory", "undone"), b("c", "victory", "kept"), b("d", "critical", "undone"), b("e", "retreat", "kept"), b("f", "defeat", "nothing"), b("g", "victory", "undone", "rook"));
  has(out, 1, 1, 2, 1); assert.match(out, /\b5 battles\b/);
});
