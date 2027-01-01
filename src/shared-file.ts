// Small settings files in the player's config folder, shared by every game window on this computer.
// A change reads the file, decides and writes as one step. Other windows wait for a moment, and nobody
// ever reads half a file. When the turn can't be had, nothing changes and the caller hears about it.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { renameWithRetry, tryDirectoryLock } from "./directory-lock.ts";

/** A change takes a few thousandths of a second, so these are long. The game never waits longer than WAIT_MS. */
const WAIT_MS = 1500, ABANDONED_MS = 60_000;

const pause = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

/** The saved value, or undefined when there is no file yet. A damaged file throws a SyntaxError. */
export function readShared(file: string): unknown {
  for (let attempt = 0; ; attempt++) {
    try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? "";
      if (code === "ENOENT") return undefined;
      // Windows can refuse a file for a moment while another window replaces it.
      if (process.platform !== "win32" || attempt >= 10 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw e;
      pause(attempt + 1);
    }
  }
}

const busy = (): Error => new Error("Another game window is using the same settings. Nothing was changed. Try again.");

interface Turn {
  /** Write a new text for `to` and keep it back. The returned function puts it in place whole. */
  prepare(text: string | Buffer, to?: string, mode?: number): () => void;
  /** Take a file away. */
  remove(path: string): void;
}

/**
 * Run `work` while no other window changes `file`, and hand on what it returns. What is prepared waits inside the lock,
 * so a window that was paused until its turn ran out can't put anything in place, or take it away, later.
 */
export function takeTurn<T>(file: string, work: (turn: Turn) => T): T {
  const dir = dirname(file), name = `.${basename(file)}.lock`, until = Date.now() + WAIT_MS;
  mkdirSync(dir, { recursive: true });
  let lock: ReturnType<typeof tryDirectoryLock>;
  for (;;) {
    let why: unknown = busy();
    // Windows can also say "busy" or "no access" for a moment while another window lets go.
    try { lock = tryDirectoryLock(dir, name, ".change-", ABANDONED_MS); } catch (e) {
      if (!["EPERM", "EBUSY", "EACCES"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
      why = e;
    }
    if (lock) break;
    if (Date.now() >= until) throw why;
    pause(2 + Math.random() * 8);
  }
  const { stage } = lock;
  let n = 0;
  const held = (step: () => void): void => { try { step(); } catch (e) { throw (e as NodeJS.ErrnoException).code === "ENOENT" ? busy() : e; } };
  const place = (): string => { if (!n) mkdirSync(stage); return join(stage, String(n++)); };
  try {
    return work({
      prepare(text, to = file, mode = 0o600) {
        let next = "";
        held(() => { next = place(); writeFileSync(next, text, { mode }); });
        return () => held(() => renameWithRetry(next, to));
      },
      remove(path) { held(() => renameWithRetry(path, place())); },
    });
  } finally { lock.release(); }
}

/** What a shared file holds while it's this window's turn, and `damaged` instead when it can't be understood. */
export function readInTurn(file: string, damaged: unknown): unknown {
  try { return readShared(file); } catch (e) { if (!(e instanceof SyntaxError)) throw e; return damaged; }
}

export const asJson = (value: unknown): string => JSON.stringify(value, null, 2) + "\n";

/**
 * Change one shared file. `change` gets what is saved now and returns what to save, or undefined to leave it.
 * It gets `damaged` instead when the file can't be understood. A file that can't be read at all is never replaced.
 */
export function changeShared(file: string, damaged: unknown, change: (saved: unknown) => unknown): void {
  takeTurn(file, (turn) => {
    const next = change(readInTurn(file, damaged));
    if (next !== undefined) turn.prepare(asJson(next))();
  });
}
