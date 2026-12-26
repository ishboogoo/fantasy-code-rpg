import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const file = (dir) => join(dir, "signups.json");

export async function load(dir) {
  try { return JSON.parse(await readFile(file(dir), "utf8")); } catch { return []; }
}

export async function save(dir, signups) {
  await writeFile(file(dir), JSON.stringify(signups, null, 2));
}
