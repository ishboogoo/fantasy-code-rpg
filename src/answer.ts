// The CLI, two windows and the timeout can all try to settle the same
// question. They must not wait on the battle's own project writer.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { renameWithRetry, tryDirectoryLock } from "./directory-lock.ts";

function lockName(file: string): string { return "." + basename(file) + ".lock"; }

/** A stream of overlapping Windows readers can keep the previous file open
 * indefinitely. Give the writer a gap. A crashed writer cannot stall reads. */
export function readAnswer<T>(file: string): T {
  if (process.platform === "win32") {
    const lock = join(dirname(file), lockName(file));
    for (let delay = 1; delay <= 8 && existsSync(lock); delay *= 2) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
    }
  }
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** Return the first recorded result. Callers can tell whether they won
 * by comparing it with the object they submitted. */
export function recordAnswer<T extends { status: string }>(file: string, answer: T): T {
  const dir = dirname(file), name = lockName(file);
  for (let attempt = 0; ; attempt++) {
    const lock = tryDirectoryLock(dir, name, ".reply-");
    if (!lock) {
      if (attempt >= 20) throw new Error("Another session is answering. Check the result before trying again.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
      continue;
    }
    try {
      const current = JSON.parse(readFileSync(file, "utf8")) as T;
      if (current.status !== "waiting") return current;
      const tmp = file + ".tmp";
      writeFileSync(tmp, JSON.stringify(answer, null, 2));
      renameWithRetry(tmp, file);
      return answer;
    } finally { lock.release(); }
  }
}
