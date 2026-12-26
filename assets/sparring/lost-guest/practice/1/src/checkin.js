/** Mark a guest as arrived. */
export function checkIn(guests, typed) {
  const at = guests.findIndex((g) => g.name === typed);
  return guests.map((g, i) => (i === at ? { ...g, arrived: true } : g));
}
