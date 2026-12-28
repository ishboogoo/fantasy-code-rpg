import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/csv.js";

test("reads rows by column name", () => {
  assert.deepEqual(parseCsv("a,b\n1,2\n3,4"), [{ a: "1", b: "2" }, { a: "3", b: "4" }]);
});
