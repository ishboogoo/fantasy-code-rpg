import assert from "node:assert/strict";
import { load, referee } from "../referee.mjs";

const book = () => ["Alexandra", "Alexandria", "Bo Lindqvist", "Bo Lindberg", "Mei"].map((name) => ({ name, arrived: false }));
const arrived = (guests) => guests.filter((g) => g.arrived).map((g) => g.name);
const names = (guests) => guests.map((g) => g.name);

await referee({
  checkin: async () => {
    const { checkIn } = await load("src/checkin.js");
    for (const { name } of book()) assert.deepEqual(arrived(checkIn(book(), name)), [name], `Checking in ${name} marks ${name} and nobody else.`);
    assert.deepEqual(arrived(checkIn(book(), "Nobody Here")), [], "An unknown name marks nobody.");
    const before = book(); checkIn(before, "Mei");
    assert.deepEqual(arrived(before), [], "The old list is left alone.");
  },
  cancel: async () => {
    const { cancel } = await load("src/cancel.js");
    for (const { name } of book()) assert.deepEqual(names(cancel(book(), name)), names(book()).filter((n) => n !== name), `Cancelling ${name} takes out ${name} and nobody else.`);
  },
  typing: async () => {
    const { checkIn } = await load("src/checkin.js"), { cancel } = await load("src/cancel.js");
    assert.deepEqual(arrived(checkIn(book(), "  ALEXANDRIA ")), ["Alexandria"]);
    assert.deepEqual(arrived(checkIn(book(), "bo   lindberg")), ["Bo Lindberg"]);
    assert.deepEqual(names(cancel(book(), " mei ")), ["Alexandra", "Alexandria", "Bo Lindqvist", "Bo Lindberg"]);
  },
});
