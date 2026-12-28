import { readFileSync } from "node:fs";
import { parseCsv } from "./csv.js";
const args = process.argv.slice(2), json = args.includes("--json"), file = args.find((a) => !a.startsWith("--"));
let text;
try { if (!file) throw new Error("no file"); text = readFileSync(file, "utf8"); }
catch { console.error(file ? `Can't read ${file}. Check the file name.` : "Usage: node src/report.js <export.csv> [--json]"); process.exit(1); }
const num = (s) => Number(String(s).replace(/[^\d.-]/g, "")) || 0;
const by = new Map();
for (const r of parseCsv(text)) {
  if (r.status.trim().toLowerCase() === "refunded") continue;
  const e = by.get(r.event) ?? { event: r.event, tickets: 0, yen: 0 };
  e.tickets += num(r.quantity); e.yen += num(r.quantity) * num(r.price); by.set(r.event, e);
}
const events = [...by.values()].sort((a, b) => b.yen - a.yen);
const total = events.reduce((t, e) => ({ tickets: t.tickets + e.tickets, yen: t.yen + e.yen }), { tickets: 0, yen: 0 });
if (json) console.log(JSON.stringify({ events, total }));
else { for (const e of events) console.log(`${e.event}: ${e.tickets} tickets, ¥${e.yen.toLocaleString("en-US")}`); console.log(`Total: ${total.tickets} tickets, ¥${total.yen.toLocaleString("en-US")}`); }
