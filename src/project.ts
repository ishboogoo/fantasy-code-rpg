import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exited, lockOwner, tryDirectoryLock } from "./directory-lock.ts";

const LOCK = ".world.lock";

/** Acquire before loading the world. In a browser the command can return
 * immediately, but the writer belongs to the job until its final save. */
export function claimProject(root: string, quest?: string): () => void {
  const lock = tryDirectoryLock(root, LOCK, ".world-");
  if (!lock) throw new Error("Another session is updating this guild. Wait for it to finish, then try again.");
  try {
    if (quest) {
      mkdirSync(lock.stage);
      const file = join(lock.stage, "quest");
      writeFileSync(file + ".tmp", quest, { mode: 0o600 });
      renameSync(file + ".tmp", file);
      return () => {
        // Stop new readers before moving the directory on Windows.
        try { unlinkSync(file); } catch { /* release also cleans the stage */ }
        lock.release();
      };
    }
    return lock.release;
  } catch (e) { lock.release(); throw e; }
}

/** Only the quest id is needed to watch a battle from another game. */
export function activeBattle(root: string): string | null {
  const dir = join(root, LOCK);
  try {
    const owner = lockOwner(dir);
    if (!owner || exited(owner.pid)) return null;
    const holder = join(dir, owner.name), stage = join(holder, "files"), path = join(stage, "quest");
    if (!lstatSync(holder).isDirectory() || !lstatSync(stage).isDirectory() || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) return null;
    return readFileSync(path, "utf8");
  } catch { return null; } // A short edit or a battle that just ended.
}

export async function editProject<T>(root: string, edit: () => Promise<T>, quest?: string): Promise<T> {
  const release = claimProject(root, quest);
  try { return await edit(); } finally { release(); }
}
