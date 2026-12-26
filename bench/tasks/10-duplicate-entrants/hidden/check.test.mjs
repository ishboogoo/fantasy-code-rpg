import { test } from "node:test";
import assert from "node:assert/strict";
import { findDuplicates } from "../src/duplicates.js";
// The original, kept here so "exactly the same answer" can be checked.
const em = (e) => (e.email ?? "").trim().toLowerCase(), ph = (e) => (e.phone ?? "").replace(/\D/g, "");
const same = (a, b) => (em(a) !== "" && em(a) === em(b)) || (ph(a) !== "" && ph(a) === ph(b));
function original(list) {
  const groups = [];
  for (const p of list) { const m = groups.filter((g) => g.some((o) => same(p, o))); if (!m.length) { groups.push([p]); continue; } const [f, ...r] = m; for (const g of r) { f.push(...g); groups.splice(groups.indexOf(g), 1); } f.push(p); }
  return groups.filter((g) => g.length > 1).map((g) => g.map((p) => p.id));
}
let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const crowd = (n, spread) => Array.from({ length: n }, (_, i) => ({ id: i, email: rnd(5) ? `${rnd(2) ? "P" : "p"}${rnd(spread)}@x.jp` : "", phone: rnd(4) ? `090-${String(rnd(spread)).padStart(4, "0")}` : undefined }));
test("core: the same answer as before on many small lists", () => { for (let i = 0; i < 300; i++) { const l = crowd(2 + rnd(40), 4 + rnd(40)); assert.deepEqual(findDuplicates(l), original(l)); } });
test("core: 20,000 entrants finish in a few seconds", () => { const l = crowd(20_000, 60_000); const t = performance.now(); const g = findDuplicates(l); const ms = performance.now() - t; assert.ok(g.length > 100); assert.ok(ms < 4000, `${Math.round(ms)} ms`); });
test("edge: still fast when almost everyone is one big group", () => { const l = Array.from({ length: 20_000 }, (_, i) => ({ id: i, email: `a${i >> 1}@x.jp`, phone: `1${(i + 1) >> 1}` })); const t = performance.now(); const g = findDuplicates(l); assert.equal(g.length, 1); assert.equal(g[0].length, 20_000); assert.ok(performance.now() - t < 6000); });
test("edge: the same answer on a middle-sized list", () => { const l = crowd(1500, 1200); assert.deepEqual(findDuplicates(l), original(l)); });
test("edge: an empty list, and people with no contact details", () => { assert.deepEqual(findDuplicates([]), []); assert.deepEqual(findDuplicates([{ id: 1 }, { id: 2 }, { id: 3, email: " ", phone: "-" }]), []); });
