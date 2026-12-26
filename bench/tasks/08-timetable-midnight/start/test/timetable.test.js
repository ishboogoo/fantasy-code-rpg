import { test } from "node:test";
import assert from "node:assert/strict";
import { findClashes, runningOrder, toMinutes, totalMinutes } from "../src/timetable.js";

const day = [
  { stage: "Main", title: "Opening", start: "10:00", end: "10:30" },
  { stage: "Main", title: "Kids battle", start: "10:20", end: "11:00" },
  { stage: "Side", title: "Workshop", start: "10:00", end: "11:00" },
];

test("clashes are found on the same stage only", () => assert.deepEqual(findClashes(day), [["Opening", "Kids battle"]]));
test("running order follows the clock", () => assert.deepEqual(runningOrder([day[1], day[0]]), ["Opening", "Kids battle"]));
test("minutes", () => { assert.equal(toMinutes("10:30"), 630); assert.equal(totalMinutes(day), 130); });
