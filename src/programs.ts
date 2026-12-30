// Which installed program a name stands for. The game starts the ones installed on your computer,
// not files that happen to sit in the project folder.

import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";

function real(p: string): string { try { return realpathSync.native(p); } catch { return resolve(p); } }
function within(p: string, root: string): boolean {
  const rel = relative(root, p);
  return rel === "" || (!/^\.\.([\\/]|$)/.test(rel) && !isAbsolute(rel));
}

/** The program folders (PATH) without relative ones and without the project's own. */
export function programFolders(path: string, projectDir: string, home = homedir(), sep = process.platform === "win32" ? ";" : ":"): string {
  const root = real(projectDir);
  // A guild kept in the home folder: everything the player installed is "inside" it, so keep it all.
  const all = within(real(home), root);
  return path.split(sep).filter((d) => { const dir = d.replace(/^"|"$/g, ""); return isAbsolute(dir) && (all || !within(real(dir), root)); }).join(sep);
}

/** Set up the environment for a project the player hasn't trusted, for the game and everything it starts. */
export function useInstalledPrograms(projectDir: string, env: NodeJS.ProcessEnv = process.env): void {
  if (env.PATH !== undefined) env.PATH = programFolders(env.PATH, projectDir);
  // Windows looks in the current folder first unless this is set.
  if (process.platform === "win32") env.NoDefaultCurrentDirectoryInExePath = "1";
}
