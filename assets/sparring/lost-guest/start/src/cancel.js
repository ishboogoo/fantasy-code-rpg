import { nameKey } from "./names.js";

/** Take a guest out of the book. */
export function cancel(guests, typed) {
  return guests.filter((g) => nameKey(g.name) !== nameKey(typed));
}
