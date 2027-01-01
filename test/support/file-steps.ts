// Disturb a piece of work at any one of its file operations, to see what it leaves behind when something goes wrong there.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const CHANGES = ["mkdirSync", "mkdtempSync", "renameSync", "rmSync", "rmdirSync", "unlinkSync", "writeFileSync"];
const LOOKS = ["existsSync", "lstatSync", "readFileSync", "readdirSync"];

function watched(names: string[], before: () => void, work: () => void): void {
  const calls = fs as unknown as Record<string, (...args: unknown[]) => unknown>, real = Object.fromEntries(names.map((n) => [n, calls[n]!]));
  const restore = (): void => { for (const n of names) calls[n] = real[n]!; syncBuiltinESMExports(); };
  // What `before` does itself goes to the real files, undisturbed.
  for (const n of names) calls[n] = (...args) => { restore(); try { before(); } finally { put(); } return real[n]!.apply(fs, args); };
  const mine = Object.fromEntries(names.map((n) => [n, calls[n]!])), put = (): void => { for (const n of names) calls[n] = mine[n]!; syncBuiltinESMExports(); };
  syncBuiltinESMExports();
  try { work(); } finally { restore(); }
}

/** Run `work`, and `between` just before its file operation number `step`. Returns false when it has fewer than that. */
export function interrupt(step: number, work: () => void, between: () => void): boolean {
  let n = 0;
  watched([...CHANGES, ...LOOKS], () => { if (n++ === step) between(); }, work);
  return n > step;
}

/**
 * Run `work` and let its change number `step` fail, or with `stop` that one and all after it, as if the game had
 * ended there. Returns what it threw, or undefined, and whether it got that far.
 */
export function failAt(step: number, stop: boolean, work: () => void): { reached: boolean; threw?: Error } {
  let n = 0, threw: Error | undefined;
  const fail = (): void => { const now = n++; if (stop ? now >= step : now === step) throw Object.assign(new Error(stop ? "the game ended" : "EIO: this one failed"), { code: "EIO" }); };
  try { watched(CHANGES, fail, work); } catch (e) { threw = e as Error; }
  return { reached: n > step, ...(threw ? { threw } : {}) };
}
