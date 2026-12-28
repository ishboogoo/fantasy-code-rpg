// The referee for sparring quests. Each quest's check.mjs lists one small test per condition, and
//   node check.mjs <condition>
// run inside a hero's copy says whether that condition holds: it ends with 0 for yes and 1 for no.
// These files stay outside the copy, so a hero can't change what counts as done.

import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

/** Load a file of the hero's copy as code. */
export const load = (file) => import(pathToFileURL(resolve(file)).href);
/** Read a file of the hero's copy as text. */
export const read = (file) => readFileSync(resolve(file), "utf8");

export async function referee(conditions) {
  // The hero's code runs in here too. If it ends the program early, that is a no.
  let passed = false;
  process.on("exit", () => { process.exitCode = passed ? 0 : 1; });
  const test = conditions[process.argv[2]];
  if (!test) { console.log(`Unknown condition. Choose one of: ${Object.keys(conditions).join(", ")}`); return; }
  try { await test(); passed = true; } catch (e) { console.log(e instanceof Error ? e.message : String(e)); }
}
