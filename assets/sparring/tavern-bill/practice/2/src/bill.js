/** What a table owes: every item is { price, count }. A missing count means one. */
export function total(items) {
  return items.reduce((sum, item) => sum + item.price * (item.count ?? 1), 0);
}

/** Split a bill of whole coins between people: one share each. Leftover coins go to the first few, one each. */
export function split(coins, people) {
  if (!Number.isInteger(people) || people < 1) throw new Error("A bill is split between 1 or more people.");
  const share = Math.floor(coins / people), left = coins % people;
  return Array.from({ length: people }, (_, i) => share + (i < left ? 1 : 0));
}
