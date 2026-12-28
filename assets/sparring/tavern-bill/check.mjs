import assert from "node:assert/strict";
import { load, referee } from "../referee.mjs";

const bill = () => load("src/bill.js");
const BILLS = [[10, 3], [100, 7], [9, 3], [2, 5], [0, 4], [1, 1], [12345, 11]];

await referee({
  exact: async () => {
    const { split } = await bill();
    for (const [coins, people] of BILLS) {
      const shares = split(coins, people);
      assert.equal(shares.length, people, `A bill of ${coins} for ${people} gives ${people} shares.`);
      assert.equal(shares.reduce((a, b) => a + b, 0), coins, `The shares of ${coins} for ${people} add up to ${coins}.`);
    }
  },
  fair: async () => {
    const { split } = await bill();
    for (const [coins, people] of BILLS) {
      const shares = split(coins, people);
      assert.equal(shares.length, people, `A bill of ${coins} for ${people} gives ${people} shares.`);
      assert.ok(shares.every(Number.isInteger), `Every share of ${coins} for ${people} is a whole coin.`);
      assert.ok(Math.max(...shares) - Math.min(...shares) <= 1, `Nobody pays more than one coin extra on ${coins} for ${people}.`);
    }
  },
  nobody: async () => {
    const { split } = await bill();
    assert.equal(typeof split, "function", "There is a split function.");
    for (const people of [0, -2, 1.5]) {
      let said;
      try { split(10, people); } catch (e) { said = e; }
      assert.ok(said instanceof Error && said.message.length > 8, `Splitting between ${people} people says what is wrong.`);
    }
  },
  total: async () => {
    const { total } = await bill();
    assert.equal(total([{ price: 4, count: 3 }, { price: 5 }]), 17);
    assert.equal(total([{ price: 4, count: 0 }, { price: 1 }]), 1);
    assert.equal(total([]), 0);
  },
});
