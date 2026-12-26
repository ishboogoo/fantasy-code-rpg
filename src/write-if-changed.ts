import { readFileSync, writeFileSync } from "node:fs";

/** Write a file only when its text is new. Screens re-read the guild often, and most readings change nothing. */
export function writeIfChanged(file: string, text: string): boolean {
  try { if (readFileSync(file, "utf8") === text) return false; } catch { /* not there yet */ }
  writeFileSync(file, text);
  return true;
}
