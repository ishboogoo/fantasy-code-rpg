// One exact, reviewed edition. No filenames, scripts, manifests or paths come from the player.
// Fixed slices preserve the original WebP bytes and let a running server keep its current edition.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const paintings = {
  arena: 249616, companions: 647182, council: 198908, den: 739002,
  forge: 188318, grove: 886320, guild: 300320, hammer: 125160,
  keep: 830784, library: 209728, pathfinders: 567948, raid: 289966,
  ruins: 738922, starters: 679530, strategy: 240876, tavern: 205458,
  terrace: 304316, vault: 274392, warden: 47674, wayfarers: 630946,
};
export const packBytes = Object.values(paintings).reduce((a, b) => a + b, 0);
export const packDigest = "757e6d8162d86be9f705473277fcb01c6177ad35c0ddd02c93c3c3c423e45b95";
export const packName = `paintings-${packDigest}.fcrpg-art`;

export function isArtwork(data: Buffer): boolean {
  return data.length === packBytes && createHash("sha256").update(data).digest("hex") === packDigest;
}

type Mode = "built-in" | "installed" | "classic" | "damaged";
type Edition = { mode: Mode; data?: Buffer };

export function artwork(web: string, profile: string) {
  const path = join(profile, packName);
  const source = existsSync(join(web, "art"));
  function load(): Edition {
    if (source) return { mode: "built-in" };
    try {
      const info = lstatSync(path, { throwIfNoEntry: false });
      if (!info) return { mode: "classic" };
      if (info.isFile() && info.size === packBytes) {
        const data = readFileSync(path);
        if (isArtwork(data)) return { mode: "installed", data };
      }
    } catch { /* Unreadable optional files never prevent play. */ }
    return { mode: "damaged" };
  }

  const active = load();
  const images = new Map<string, Buffer>();
  if (active.data) {
    let start = 0;
    for (const [name, length] of Object.entries(paintings)) {
      images.set(`/web/art/${name}.webp`, active.data.subarray(start, start + length));
      start += length;
    }
  }

  function change(input: unknown): boolean {
    if (source || !input || typeof input !== "object") return false;
    const { action, data } = input as { action?: unknown; data?: unknown };
    if (action === "remove" && Object.keys(input).length === 1) {
      if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return false;
      unlinkSync(path);
      return true;
    }
    if (action !== "install" || Object.keys(input).length !== 2 ||
        typeof data !== "string" || data.length !== Math.ceil(packBytes / 3) * 4) return false;
    const bytes = Buffer.from(data, "base64");
    if (!isArtwork(bytes) || bytes.toString("base64") !== data) return false;
    mkdirSync(profile, { recursive: true });
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (info && !info.isFile()) return false;
    const temp = join(profile, `.${randomUUID()}.tmp`);
    try {
      writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
      renameSync(temp, path);
      return true;
    } finally {
      try { unlinkSync(temp); } catch { /* Already renamed or could not create. */ }
    }
  }

  return {
    enabled: source || !!active.data,
    image: (url: string) => images.get(url),
    status: () => ({ mode: load().mode, bytes: packBytes }),
    change,
  };
}
