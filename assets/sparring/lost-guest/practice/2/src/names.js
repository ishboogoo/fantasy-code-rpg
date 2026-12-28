/** The form in which two names are compared: no capitals and single spaces. */
export function nameKey(name) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}
