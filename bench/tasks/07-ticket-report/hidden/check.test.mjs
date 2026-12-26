import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const root = join(import.meta.dirname, "..");
const run = (...a) => { const r = spawnSync(process.execPath, ["src/report.js", ...a], { cwd: root, encoding: "utf8", timeout: 30_000 }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const file = (text) => { const f = join(mkdtempSync(join(tmpdir(), "chk-csv-")), "x.csv"); writeFileSync(f, text); return f; };
const json = (f) => { const r = run(f, "--json"); assert.equal(r.code, 0, r.err); return JSON.parse(r.out); };
const H = "order_id,date,event,venue,quantity,price,status";
test("core: the sample export adds up", () => assert.deepEqual(json("data/sales.csv"), { events: [
  { event: "DOGG TAG", tickets: 7, yen: 24500 }, { event: "Funky Stadium", tickets: 4, yen: 16000 }, { event: "弘前ダンスフェス", tickets: 4, yen: 8000 }, { event: 'Battle "Zero"', tickets: 2, yen: 5000 }],
  total: { tickets: 17, yen: 53500 } }));
test("core: the printed report shows each event, best first, and the total", () => {
  const r = run("data/sales.csv"); assert.equal(r.code, 0, r.err); const t = r.out.replace(/(\d)[,\s](?=\d{3}\b)/g, "$1");
  const at = ["DOGG TAG", "Funky Stadium", "弘前ダンスフェス", "Zero"].map((n) => t.indexOf(n)); assert.ok(at.every((n) => n >= 0), t); assert.deepEqual([...at].sort((a, b) => a - b), at);
  for (const n of ["24500", "16000", "53500"]) assert.ok(t.includes(n), `missing ${n}\n${t}`);
});
test("core: a missing file gives a short message and an error code", () => { const r = run("data/nope.csv"); assert.notEqual(r.code, 0); assert.ok((r.out + r.err).trim()); assert.doesNotMatch(r.out + r.err, /\n\s+at /); });
test("edge: Excel's hidden first character and a missing last line end", () => assert.deepEqual(json(file(`\uFEFF${H}\r\n1,d,A,v,2,"1,000",paid\r\n2,d,B,v,1,500,paid`)).total, { tickets: 3, yen: 2500 }));
test("edge: a line break inside a quoted cell", () => assert.deepEqual(json(file(`${H}\n1,d,A,"Hall\nRoom 2",2,1000,paid\n\n2,d,A,v,1,1000,refunded\n`)), { events: [{ event: "A", tickets: 2, yen: 2000 }], total: { tickets: 2, yen: 2000 } }));
test("edge: an export with no orders", () => assert.deepEqual(json(file(`${H}\r\n`)), { events: [], total: { tickets: 0, yen: 0 } }));
