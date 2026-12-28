import { test } from "node:test";
import assert from "node:assert/strict";
import { findDuplicates } from "../src/duplicates.js";

test("same e-mail or same phone means the same person", () => {
  const list = [
    { id: 1, email: "Mika@example.com", phone: "090-1111-2222" },
    { id: 2, email: "ken@example.com", phone: "080 3333 4444" },
    { id: 3, email: "mika@example.com", phone: "" },
    { id: 4, email: "ken2@example.com", phone: "08033334444" },
    { id: 5, email: "solo@example.com", phone: "070-5555-6666" },
  ];
  assert.deepEqual(findDuplicates(list), [[1, 3], [2, 4]]);
});
