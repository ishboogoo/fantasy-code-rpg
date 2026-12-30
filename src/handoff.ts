// Reviewed exports are separate from game saves. Only the player chooses to
// create one. No caller supplies a destination path or arbitrary file content.
import { createHash, randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { invalid, portableFiles, requestLines, selection } from "./portable.ts";
import { activeBattle, editProject } from "./project.ts";
import { playLanguage } from "./stages.ts";
import type { Store } from "./store.ts";
import { configDir, guildNotYours } from "./trust.ts";

const stale = "The handoff changed or is unavailable. Review it again.";
const unavailable = "Only the player can share a handoff from their own idle guild.";
const failed = "Could not create a new handoff folder. Review again and check the game profile.";
const stamp = /^[a-f0-9]{48}$/;

export function checkHandoff(store: Store) {
  const cwd = dirname(store.root);
  if (process.env.FCRPG_CHARACTER || !store.exists() || guildNotYours(cwd) || store.isPaused() || activeBattle(store.root))
    throw new Error(unavailable);
}

function location(nonce: string) {
  const base = resolve(configDir(), "handoffs");
  return { base, folder: join(base, "Chronicle-" + nonce) };
}

function build(store: Store, id: string, input: unknown, nonce: string, language?: "en" | "ja") {
  checkHandoff(store);
  const world = store.load();
  if (!world.id || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(id)) throw new Error(invalid);
  const files = portableFiles(world, id, selection(input), language ?? playLanguage(world));
  const { folder } = location(nonce);
  // Bind confirmation to the exact reviewed bytes, destination and guild.
  // A second preview can be saved independently, never over a previous one.
  const hash = createHash("sha256").update(JSON.stringify([realpathSync.native(store.root), world.id, folder, files])).digest("hex");
  return { files, folder, token: nonce + hash.slice(0, 32) };
}

export function previewHandoff(store: Store, id: string, input?: unknown) {
  return build(store, id, input, randomBytes(8).toString("hex"));
}

export function handoffLines(store: Store, id: string) {
  checkHandoff(store);
  const q = store.load().enemies.find(e => e.id === id);
  if (!q) throw new Error(invalid);
  return requestLines(q);
}

export async function saveHandoff(store: Store, id: string, input: unknown, token: unknown) {
  if (typeof token !== "string" || !stamp.test(token)) throw new Error(stale);
  checkHandoff(store);
  return editProject(store.root, async () => {
    const nonce = token.slice(0, 16);
    const { files, folder, token: expected } = build(store, id, input, nonce);
    if (expected !== token) throw new Error(stale);
    const { base } = location(nonce);
    const written: string[] = [];
    let created = false;
    try {
      mkdirSync(base, { recursive: true, mode: 0o700 });
      if (!lstatSync(base).isDirectory()) throw new Error();
      mkdirSync(folder, { mode: 0o700 });
      created = true;
      for (const [name, content] of Object.entries(files)) {
        const file = join(folder, name);
        writeFileSync(file, content, { flag: "wx", mode: 0o600 });
        written.push(file);
      }
    } catch {
      // Never clean up a directory that was already there or recurse into it.
      for (const file of written) try { unlinkSync(file); } catch { /* best effort */ }
      if (created) try { rmdirSync(folder); } catch { /* leave unknown contents alone */ }
      throw new Error(failed);
    }
    return { folder, token, command: "fcrpg chronicle " + id + " --handoff " + token };
  });
}

// No imports. Even a manually edited file cannot supply an agent with new
// context. Rebuild the reviewed bytes from the guild and verify every file.
// The reply code identifies the exact reviewed copy without revealing its MCP token.
export function replyCode(token: string) {
  return token.slice(0, 16) + createHash("sha256").update("reply/" + token).digest("hex").slice(0, 32);
}

function verified(store: Store, id: string, token: string, reply: boolean) {
  try {
    checkHandoff(store);
    if (!stamp.test(token)) throw new Error();
    const nonce = token.slice(0, 16);
    const { base, folder } = location(nonce);
    if (!lstatSync(base).isDirectory() || !lstatSync(folder).isDirectory()) throw new Error();
    function read(name: string) {
      const file = join(folder, name);
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.size > 200_000) throw new Error();
      return readFileSync(file, "utf8");
    }
    const data = JSON.parse(read("Handoff.json"));
    if (data?.lang !== "en" && data?.lang !== "ja") throw new Error();
    const current = build(store, id, data.share, nonce, data.lang);
    if ((reply ? replyCode(current.token) : current.token) !== token) throw new Error();
    for (const [name, content] of Object.entries(current.files)) if (read(name) !== content) throw new Error();
    return current.files;
  } catch { throw new Error(stale); }
}

export function readHandoff(store: Store, id: string, token: string) {
  return verified(store, id, token, false)["Handoff.md"];
}

export function checkReplySource(store: Store, id: string, code: string) {
  verified(store, id, code, true);
}
