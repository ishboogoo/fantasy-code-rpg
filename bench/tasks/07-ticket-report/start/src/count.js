import { readFileSync } from "node:fs";
import { parseCsv } from "./csv.js";

const rows = parseCsv(readFileSync(process.argv[2], "utf8"));
console.log(`${rows.filter((r) => r.order_id).length} orders`);
