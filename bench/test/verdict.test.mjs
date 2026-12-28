import { test } from "node:test";
import assert from "node:assert/strict";
import { signTest, verdict } from "../lib/verdict.mjs";
const rows = (g, a, tie = 0) => [...Array(g).fill([true, false]), ...Array(a).fill([false, true]), ...Array(tie).fill([true, true])].map(([game, alone]) => ({ game: { worked: game }, alone: { worked: alone } }));
test("the sign test gives the textbook numbers", () => { assert.equal(signTest(6, 0), 0.03125); assert.equal(signTest(5, 0), 0.0625); assert.equal(signTest(0, 0), 1); assert.equal(signTest(3, 3), 1); assert.equal(signTest(9, 1).toFixed(4), "0.0215"); });
test("six to nothing is a win, five to nothing only leans", () => { assert.equal(verdict(rows(6, 0, 4)).name, "The game is better"); assert.equal(verdict(rows(0, 6, 4)).name, "Claude Code alone is better"); assert.equal(verdict(rows(5, 0, 5)).name, "Leaning: the game"); });
test("small gaps show nothing", () => { assert.equal(verdict(rows(2, 0, 8)).name, "No difference shown"); assert.equal(verdict(rows(0, 0, 10)).name, "No difference shown"); });
test("a task done by one side only isn't compared", () => assert.equal(verdict([{ game: { worked: true } }]).compared, 0));
