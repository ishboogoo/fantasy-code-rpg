import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const buildings = [
  { id: "counter", x: 16, y: 78, w: 64, h: 44, plate: "below" }, { id: "board", x: 92, y: 88, w: 36, h: 34, plate: "below" },
  { id: "warroom", x: 140, y: 46, w: 60, h: 76, plate: "below" }, { id: "gate", x: 318, y: 72, w: 56, h: 52, plate: "below" },
  { id: "vault", x: 262, y: 168, w: 58, h: 46, plate: "above" }, { id: "library", x: 188, y: 160, w: 62, h: 54, plate: "above" },
  { id: "tavern", x: 104, y: 166, w: 66, h: 48, plate: "above" }, { id: "inn", x: 18, y: 162, w: 70, h: 52, plate: "above" },
];
const load = () => { const module = { exports: {} }; return new Function("module", "window", readFileSync(join(import.meta.dirname, "..", "src", "web", "walk.js"), "utf8") + "\nreturn module.exports;")(module, {}); };
const make = (W, x, y) => { const s = W.create({ buildings, W: 384, H: 216, partySize: 1, x, y }); s.ignoreDoor = 0; return s; };
function walk(W, s, dt, n = 1500) { let i = 0; for (; i < n && s.path && !s.enter; i++) W.tick(s, dt, {}); return i; }
for (const dt of [0.016, 0.033, 0.05]) test(`core: a click far away arrives and stops (${dt}s a frame)`, () => {
  const W = load(), s = make(W, 192, 140); W.walkTo(s, 100, 140, false); walk(W, s, dt);
  assert.ok(!s.path, "still walking"); assert.ok(Math.hypot(s.x - 100, s.y - 140) < 3, `stopped at ${s.x},${s.y}`);
});
test("core: clicking a building enters that building, whichever it is", () => {
  const W = load();
  for (const d of W.doorsOf(buildings)) {
    const s = make(W, 192, 140); W.walkTo(s, d.x, d.y + (d.side === "south" ? 4 : -4), d.id);
    let got = null; for (let i = 0; i < 1500 && !got; i++) { W.tick(s, 0.05, {}); got = s.enter; }
    assert.equal(got, d.id, `clicked ${d.id}, entered ${got}`);
  }
});
test("edge: clicking open ground never enters a building on the way", () => {
  const W = load();
  for (const [x, y] of [[40, 140], [340, 140], [300, 130], [80, 150]]) { const s = make(W, 192, 140); W.walkTo(s, x, y, false); for (let i = 0; i < 600; i++) { W.tick(s, 0.05, {}); assert.ok(!s.enter, `entered ${s.enter} walking to ${x},${y}`); } }
});
test("edge: arrow keys can still walk into a door", () => {
  const W = load(), d = W.doorsOf(buildings).find((q) => q.id === "vault"), s = make(W, d.x, d.y + (d.side === "south" ? 14 : -14));
  if (W.blocked(s.map, s.x, s.y)) return;
  let got = null; for (let i = 0; i < 200 && !got; i++) { W.tick(s, 0.05, d.side === "south" ? { up: true } : { down: true }); got = s.enter; }
  assert.equal(got, "vault");
});
