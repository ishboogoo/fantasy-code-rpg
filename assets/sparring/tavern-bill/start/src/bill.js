/** What a table owes: every item is { price, count }. A missing count means one. */
export function total(items) {
  return items.reduce((sum, item) => sum + item.price * (item.count ?? 1), 0);
}
