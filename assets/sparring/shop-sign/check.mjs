import assert from "node:assert/strict";
import { load, referee } from "../referee.mjs";

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat"];
const sign = () => load("src/sign.js");

await referee({
  opens: async () => {
    const { isOpen, signText } = await sign();
    for (const day of WEEK) {
      assert.equal(isOpen(9, day), true, `At 9 on ${day} the shop is open.`);
      assert.equal(isOpen(8, day), false, `At 8 on ${day} the shop isn't open yet.`);
      assert.equal(isOpen(12, day), true, `At 12 on ${day} the shop is open.`);
    }
    assert.equal(signText(9, "mon"), "Open");
  },
  closes: async () => {
    const { isOpen, signText } = await sign();
    for (const day of WEEK) {
      assert.equal(isOpen(16, day), true, `At 16 on ${day} the shop is still open.`);
      for (const hour of [17, 18, 23]) assert.equal(isOpen(hour, day), false, `At ${hour} on ${day} the shop is closed.`);
    }
    assert.equal(signText(17, "sat"), "Closed");
  },
  sunday: async () => {
    const { isOpen, signText } = await sign();
    for (let hour = 0; hour < 24; hour++) assert.equal(isOpen(hour, "sun"), false, `On Sunday at ${hour} the shop is closed.`);
    assert.equal(signText(10, "sun"), "Closed");
  },
});
