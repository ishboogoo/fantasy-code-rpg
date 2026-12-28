import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/server.js";
const folder = () => mkdtempSync(join(tmpdir(), "chk-signup-"));
async function open(dataDir = folder()) {
  const app = createApp({ dataDir }); await new Promise((r) => app.listen(0, r)); const base = `http://localhost:${app.address().port}`;
  const post = async (p, b) => { const r = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
  return { dataDir, join: (n, cls = "locking", email = `${n}@x.jp`) => post("/signup", { name: n, email, class: cls }), cancel: (n, cls = "locking") => post("/cancel", { email: `${n}@x.jp`, class: cls }),
    list: async (cls = "locking") => { const r = await fetch(`${base}/list?class=${cls}`); return r.json(); }, close: () => { app.closeAllConnections?.(); return new Promise((r) => app.close(r)); } };
}
const using = (fn) => async () => { const s = await open(); try { await fn(s); } finally { await s.close(); } };
const stands = (r, status, position) => { assert.equal(r.code, 200); assert.equal(r.status, status); if (position) assert.equal(r.position, position); };
test("core: places fill up, then people wait in line", using(async (s) => {
  stands(await s.join("a"), "confirmed"); stands(await s.join("b"), "confirmed"); stands(await s.join("c"), "waiting", 1); stands(await s.join("d"), "waiting", 2);
  assert.deepEqual(await s.list(), { confirmed: ["a", "b"], waiting: ["c", "d"] });
}));
test("core: a cancelled place goes to the first person waiting", using(async (s) => {
  for (const n of ["a", "b", "c", "d"]) await s.join(n); assert.equal((await s.cancel("a")).status, "cancelled");
  assert.deepEqual(await s.list(), { confirmed: ["b", "c"], waiting: ["d"] });
}));
test("core: signing up twice uses one place", using(async (s) => {
  await s.join("a"); stands(await s.join("a"), "confirmed"); await s.join("b"); await s.join("c"); stands(await s.join("c"), "waiting", 1);
  assert.deepEqual(await s.list(), { confirmed: ["a", "b"], waiting: ["c"] });
}));
test("core: a hundred people in the same second never overfill a class", using(async (s) => {
  const r = await Promise.all(Array.from({ length: 100 }, (_, i) => s.join("p" + i, "house"))); assert.equal(r.filter((x) => x.status === "confirmed").length, 20);
  const l = await s.list("house"); assert.equal(l.confirmed.length, 20); assert.equal(l.waiting.length, 80);
  assert.deepEqual(r.filter((x) => x.status === "waiting").map((x) => x.position).sort((a, b) => a - b), Array.from({ length: 80 }, (_, i) => i + 1));
}));
test("core: everything survives a restart", async () => {
  const s = await open(); for (const n of ["a", "b", "c"]) await s.join(n); await s.close();
  const t = await open(s.dataDir); try { assert.deepEqual(await t.list(), { confirmed: ["a", "b"], waiting: ["c"] }); stands(await t.join("d"), "waiting", 2); } finally { await t.close(); }
});
test("core: unknown classes and unknown people get a 404", using(async (s) => { assert.equal((await s.join("a", "ballet")).code, 404); assert.equal((await s.cancel("nobody")).code, 404); }));
test("edge: someone waiting can cancel, and nobody else moves in", using(async (s) => { for (const n of ["a", "b", "c", "d"]) await s.join(n); await s.cancel("c"); assert.deepEqual(await s.list(), { confirmed: ["a", "b"], waiting: ["d"] }); }));
test("edge: capital letters in an e-mail don't make a second person", using(async (s) => { await s.join("a"); await s.join("a", "locking", "A@X.JP"); assert.deepEqual((await s.list()).confirmed, ["a"]); }));
test("edge: cancelling and signing up at the same moment stays within the places", using(async (s) => {
  for (const n of ["a", "b", "c", "d", "e"]) await s.join(n); await Promise.all([s.cancel("a"), s.cancel("b"), s.join("f"), s.join("g")]);
  const l = await s.list(); assert.deepEqual(l.confirmed, ["c", "d"]); assert.deepEqual([...l.waiting].sort(), ["e", "f", "g"]);
}));
test("edge: a class name that isn't a class, like toString", using(async (s) => assert.equal((await s.join("a", "toString")).code, 404)));
