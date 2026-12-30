import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exited, lockOwner, renameWithRetry, tryDirectoryLock } from "./directory-lock.ts";

const LOCK = ".world.lock";
const writers = new Map<string, string>();

/** Only the process that owns the quest writer may publish a checkpoint. */
export function ownsBattle(root: string, quest: string): boolean {
  return writers.has(root) && activeBattle(root) === quest;
}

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
      writers.set(root, lock.stage);
      return () => {
        writers.delete(root);
        // Stop new readers before moving the directory on Windows.
        try { unlinkSync(file); } catch { /* release also cleans the stage */ }
        lock.release();
      };
    }
    return lock.release;
  } catch (e) { lock.release(); throw e; }
}

function activeStage(root: string): string | null {
  const dir = join(root, LOCK);
  try {
    const owner = lockOwner(dir);
    if (!owner || exited(owner.pid)) return null;
    const holder = join(dir, owner.name), stage = join(holder, "files"), path = join(stage, "quest");
    if (!lstatSync(holder).isDirectory() || !lstatSync(stage).isDirectory() || !lstatSync(path, { throwIfNoEntry: false })?.isFile()) return null;
    return stage;
  } catch { return null; } // A short edit or a battle that just ended.
}

export function activeBattle(root: string): string | null {
  const stage = activeStage(root);
  try { return stage && readFileSync(join(stage, "quest"), "utf8"); } catch { return null; }
}

/** Publish the public team projection only for the lifetime of this writer.
 * A local observer going away must never interrupt a turn. */
export function publishParty(root: string, status: unknown): void {
  const stage = writers.get(root);
  if (!stage) return;
  const path = join(stage, "party.json");
  try {
    writeFileSync(path + ".tmp", JSON.stringify(status), { mode: 0o600 });
    renameWithRetry(path + ".tmp", path);
  } catch { try { unlinkSync(path); } catch { /* final save is authoritative */ } }
}

export function liveParty(root: string, quest: string): unknown {
  const stage = activeStage(root);
  if (!stage || activeBattle(root) !== quest) return;
  try {
    const file = join(stage, "party.json");
    if (lstatSync(file).isFile()) return JSON.parse(readFileSync(file, "utf8"));
  } catch { /* the first turn is starting, or the writer is finishing */ }
  return { quest, review: "active" };
}

export async function editProject<T>(root: string, edit: () => Promise<T>, quest?: string): Promise<T> {
  const release = claimProject(root, quest);
  try { return await edit(); } finally { release(); }
}
