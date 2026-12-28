import { nameKey } from "./names.js";

/** Mark a guest as arrived. */
export function checkIn(guests, typed) {
  const at = guests.findIndex((g) => nameKey(g.name) === nameKey(typed));
  return guests.map((g, i) => (i === at ? { ...g, arrived: true } : g));
}
