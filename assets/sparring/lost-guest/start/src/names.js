/** The form in which two names are compared: no capitals, single spaces, and short enough for the old card index. */
export function nameKey(name) {
  return name.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 8);
}
