// Build with npm run art:pack -- path/to/new-file.fcrpg-art
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isArtwork, packDigest, paintings } from "../src/art-pack.ts";

const out = process.argv[2];
if (process.argv.length !== 3 || !out?.endsWith(".fcrpg-art")) {
  throw new Error("Choose a new .fcrpg-art file. Example: npm run art:pack -- Guild.fcrpg-art");
}
const data = Buffer.concat(Object.entries(paintings).map(([name, size]) => {
  const bytes = readFileSync(join("src", "web", "art", name + ".webp"));
  if (bytes.length !== size) throw new Error(`Unexpected size for ${name}.webp`);
  return bytes;
}));
if (!isArtwork(data)) throw new Error("These paintings do not match the reviewed edition.");
writeFileSync(out, data, { flag: "wx" });
console.log(`Wrote ${Object.keys(paintings).length} originals, ${data.length} bytes. SHA-256 ${packDigest}`);
