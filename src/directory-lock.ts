// A local writer lock. The parent directory determines which
// resource is shared. The guild pane and a project's world are independent.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";

interface DirectoryLock { stage: string; release(): void }
const OWNER = "fantasy-code-rpg";

/** Signal zero only checks existence. A permissions error is not evidence of an exit. */
export function exited(pid: number): boolean {
  try { process.kill(pid, 0); return false; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "ESRCH"; }
}

/** Inspect the name first. On Windows, opening files inside a live lock can
 * momentarily prevent its owner from renaming the directory on release. */
export function lockOwner(dir: string): { name: string; pid: number; nonce: string } | undefined {
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
  const owners = readdirSync(dir);
  const owner = owners.length === 1 && /^fcrpg-([1-9]\d*)-([a-zA-Z0-9]{6})$/.exec(owners[0]);
  if (!owner) return;
  return { name: owner[0], pid: Number(owner[1]), nonce: owner[2] };
}

// A Windows reader can briefly prevent an atomic rename of an open file
// or directory. Never fall back to writing over a live record in place.
export function renameWithRetry(source: string, destination: string): void {
  for (let attempt = 0; ; attempt++) {
    try { renameSync(source, destination); return; }
    catch (e) {
      if (process.platform !== "win32" || attempt >= 10 ||
        !["EPERM", "EBUSY", "EACCES"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt + 1);
    }
  }
}

// A nonempty directory can be published atomically but cannot be replaced by
// another game. Its only entry names the process and holds that game's staging area.
// With `abandonedMs`, a lock that old, or that far in the future, counts as left behind even if a program now has that process number.
// Only for changes that take a moment and keep what they write in `stage`, which goes away with the lock.
// Such a lock is given up in two steps, and an empty one is free: removing it can't touch a lock that is in use.
export function tryDirectoryLock(parent: string, name: string, prefix: string, abandonedMs = Infinity): DirectoryLock | undefined {
  const lock = join(parent, name), timed = abandonedMs < Infinity;
  const clearEmpty = (): void => { try { rmdirSync(lock); } catch { /* in use, or gone */ } };
  if (timed) clearEmpty();
  if (existsSync(lock)) {
    try {
      const owner = lockOwner(lock);
      if (!owner || !exited(owner.pid) && Math.abs(Date.now() - lstatSync(lock).mtimeMs) < abandonedMs) return;
      // Claim this exact owner in place. If the recovering game also stops,
      // the next waiter must find a marked owner, never an empty lock.
      const abandoned = join(lock, owner.name);
      if (!lstatSync(abandoned).isDirectory() || readFileSync(join(abandoned, "owner"), "utf8") !== OWNER) return;
      const retired = join(parent, "." + owner.name);
      if (existsSync(retired)) return;
      const claimed = join(lock, `fcrpg-${process.pid}-${owner.nonce}`);
      renameSync(abandoned, claimed);
      try { renameWithRetry(lock, retired); }
      catch (e) {
        // A transient rename failure must not leave this live process as owner.
        renameSync(claimed, abandoned);
        throw e;
      }
      void rm(retired, { recursive: true, force: true }).catch(() => {});
    } catch { return; } // another game got there first
  }
  const pending = mkdtempSync(join(parent, prefix));
  const owner = `fcrpg-${process.pid}-${pending.slice(-6)}`;
  const marker = join(pending, owner, "owner");
  function discard(): void {
    if (existsSync(marker)) unlinkSync(marker);
    if (existsSync(join(pending, owner))) rmdirSync(join(pending, owner));
    rmdirSync(pending);
  }
  try {
    mkdirSync(join(pending, owner));
    writeFileSync(marker, OWNER);
    renameSync(pending, lock);
  } catch (e) {
    discard();
    if (["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes((e as NodeJS.ErrnoException).code ?? "")) return;
    throw e;
  }
  return {
    stage: join(lock, owner, "files"),
    release() {
      if (timed) {
        // Take out only what carries this owner's name. Another game may have cleared this lock away as left behind
        // at any moment before this, and then the one there now is not ours to move.
        // If Windows won't let go of it, the lock runs out by itself. What was saved is saved, so that is no error.
        try { renameWithRetry(join(lock, owner), pending); } catch { return; }
        clearEmpty();
        try { rmSync(pending, { recursive: true, force: true }); } catch { /* an unused folder stays */ }
        return;
      }
      // Move the lock away before emptying it. POSIX permits replacing an empty directory.
      renameWithRetry(lock, pending);
      if (existsSync(join(pending, owner, "files"))) {
        void rm(pending, { recursive: true, force: true }).catch(() => {});
      } else discard();
    },
  };
}
