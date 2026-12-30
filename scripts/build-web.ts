// Stage the browser files after tsc cleans dist. The source checkout remains editable.
// Only the game scripts and styles are stored compressed. Fonts and their licence travel unchanged.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

for (const folder of ["", "fonts"]) {
  const from = join("src", "web", folder), to = join("dist", "web", folder);
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(js|css|html|woff2|txt)$/.test(entry.name)) continue;
    const source = join(from, entry.name), dest = join(to, entry.name);
    if (/\.(js|css)$/.test(entry.name)) {
      const data = readFileSync(source);
      if (data.length >= 4096) {
        writeFileSync(dest + ".gz", gzipSync(data, { level: 9 }));
        continue;
      }
    }
    copyFileSync(source, dest);
  }
}
