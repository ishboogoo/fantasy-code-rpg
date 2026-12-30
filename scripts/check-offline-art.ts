// From the reviewed checkout, point at the INSTALL DIRECTORY of a trusted local tarball.
// node scripts/check-offline-art.ts ../installation ../Guild.fcrpg-art
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isArtwork, packName, paintings } from "../src/art-pack.ts";

assert.equal(process.argv.length, 4, "Provide the installation directory and local art pack.");
const root = resolve(process.argv[2], "node_modules", "fantasy-code-rpg");
const dist = join(root, "dist");
const pack = readFileSync(process.argv[3]);
assert.ok(isArtwork(pack));
assert.deepEqual(readdirSync(join(root, "src", "web")), ["fonts"]);
assert.ok(!existsSync(join(dist, "web", "art")));
for (const font of readdirSync(join("src", "web", "fonts"))) {
  const path = join("src", "web", "fonts", font);
  assert.ok(readFileSync(join(root, path)).equals(readFileSync(path)), "desktop font " + font);
}
const dir = mkdtempSync(join(tmpdir(), "check-offline-art-"));
const profile = join(dir, "profile"), saved = join(profile, packName);
process.env.FCRPG_CONFIG = profile;
process.env.FCRPG_INSTANCES = join(dir, "instances");
process.env.CLAUDE_CONFIG_DIR = join(dir, "claude");
try {
  const { Store } = await import(pathToFileURL(join(dist, "store.js")).href);
  const { startPlay } = await import(pathToFileURL(join(dist, "play.js")).href);
  new Store(dir).init();
  for (const mode of ["classic", "damaged", "installed", "classic-again"]) {
    if (mode === "damaged") {
      const altered = Buffer.from(pack);
      altered[100] ^= 1;
      writeFileSync(saved, altered);
    }
    const game = await startPlay(dir, 0);
    try {
      const url = new URL(game.url);
      const headers = { "x-fcrpg-token": url.searchParams.get("t")!, "content-type": "application/json" };
      const status = async () => (await (await fetch(new URL("/api/art-pack", url), { headers })).json()).mode;
      const post = (body: object) => fetch(new URL("/api/art-pack", url), { method: "POST", headers, body: JSON.stringify(body) });
      const get = (path: string, encoding = "identity") => fetch(new URL(path, url), { headers: { "accept-encoding": encoding } });
      const complete = mode === "installed";
      assert.equal(await status(), mode.split("-")[0]);
      assert.equal((await (await fetch(url)).text()).includes('name="fcrpg-art" content="classic"'), !complete);
      if (mode === "classic") {
        for (const name of readdirSync(join("src", "web"), { recursive: true, encoding: "utf8" })) {
          if (!/\.(css|js|woff2|txt)$/.test(name)) continue;
          const path = "/web/" + name.replaceAll("\\", "/");
          const original = readFileSync(join("src", "web", name));
          for (const encoding of ["identity", "gzip"]) {
            const r = await get(path, encoding);
            assert.equal(r.status, 200, path);
            assert.ok(original.equals(Buffer.from(await r.arrayBuffer())), path);
          }
        }
        const altered = Buffer.from(pack);
        altered[0] ^= 1;
        assert.equal((await post({ action: "install", data: altered.toString("base64") })).status, 400);
        assert.equal((await post({ action: "install", data: pack.toString("base64") + "x".repeat(200) })).status, 413);
        assert.equal(await status(), "classic");
      }
      if (complete) {
        for (const name of Object.keys(paintings)) {
          const r = await get("/web/art/" + name + ".webp");
          assert.equal(r.status, 200);
          assert.ok(readFileSync(join("src", "web", "art", name + ".webp")).equals(Buffer.from(await r.arrayBuffer())));
        }
        assert.equal((await post({ action: "remove" })).status, 200);
        assert.ok(!existsSync(saved));
        assert.equal((await get("/web/art/tavern.webp")).status, 200, "running session keeps its art");
      } else {
        assert.equal((await get("/web/art/tavern.webp")).status, 404);
        if (mode !== "classic-again") {
          assert.equal((await post({ action: "install", data: pack.toString("base64") })).status, 200);
          assert.ok(readFileSync(saved).equals(pack));
          assert.equal((await get("/web/art/tavern.webp")).status, 404, "restart required");
        }
      }
      console.log(mode + " passed");
    } finally { game.close(); }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
