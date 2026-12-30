import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { artwork, isArtwork, packBytes, packName, paintings } from "../src/art-pack.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";

const originals = join(import.meta.dirname, "..", "src", "web", "art");
const names = Object.keys(paintings);
const original = (name: string) => readFileSync(join(originals, name + ".webp"));
const edition = Buffer.concat(names.map(original));
const install = { action: "install", data: edition.toString("base64") };

function fixture(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "fcrpg-art-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const profile = join(folder, "profile");
  const open = (dir = profile) => artwork(join(folder, "web"), dir);
  return { folder, profile, open, file: join(profile, packName) };
}

test("the optional pack reproduces every original byte, with no extra files or new image names", (t) => {
  const { profile, open } = fixture(t);
  assert.deepEqual(readdirSync(originals).filter(f => f.endsWith(".webp")).sort(), names.map(n => n + ".webp"));
  assert.equal(edition.length, packBytes);
  assert.equal(isArtwork(edition), true);
  const first = open();
  assert.deepEqual(first.status(), { mode: "classic", bytes: packBytes });
  assert.equal(first.enabled, false);
  assert.equal(existsSync(profile), false);
  assert.equal(first.change(install), true);
  assert.equal(first.status().mode, "installed");
  assert.equal(first.image("/web/art/grove.webp"), undefined, "no mid-battle swap");
  assert.deepEqual(readdirSync(profile), [packName]);
  const second = open();
  for (const name of names) assert.deepEqual(second.image("/web/art/" + name + ".webp"), original(name));
  assert.equal(second.image("/web/art/unknown.webp"), undefined);
  assert.equal(second.image("/web/art/grove.webp.gz"), undefined);
});

test("corruption, truncation, extra data and unknown actions cannot displace a good pack", (t) => {
  const { file, open } = fixture(t);
  const game = open();
  assert.equal(game.change(install), true);
  const corrupt = Buffer.from(edition);
  corrupt[corrupt.length - 1] ^= 1;
  for (const bad of [null, [], {}, { action: "unknown" }, { action: "remove", data: "" },
    { ...install, path: "other" }, { ...install, data: install.data.slice(1) },
    { ...install, data: install.data + "AA" }, { ...install, data: corrupt.toString("base64") }]) {
    assert.equal(game.change(bad), false);
  }
  assert.deepEqual(readFileSync(file), edition);
  for (const contents of [corrupt, Buffer.from("not an image")]) {
    writeFileSync(file, contents);
    const damaged = open();
    assert.equal(damaged.enabled, false);
    assert.equal(damaged.status().mode, "damaged");
    assert.equal(damaged.image("/web/art/forge.webp"), undefined);
    assert.equal(damaged.change(install), true);
    assert.equal(open().enabled, true);
  }
});

test("two sessions share one profile without mixing art and removal leaves saves and other profiles alone", (t) => {
  const { folder, profile, open } = fixture(t);
  const other = join(folder, "other");
  const a = open(), b = open();
  assert.equal(a.change(install), true);
  assert.equal(open(other).enabled, false);
  assert.equal(b.change(install), true);
  assert.equal(open(other).change(install), true);
  const playing = open();
  writeFileSync(join(profile, "settings.json"), "keep");
  assert.equal(a.change({ action: "remove" }), true);
  assert.equal(b.change({ action: "remove" }), false);
  assert.equal(open().enabled, false);
  assert.equal(open(other).enabled, true);
  assert.deepEqual(playing.image("/web/art/tavern.webp"), original("tavern"));
  assert.deepEqual(readdirSync(profile), ["settings.json"]);
  assert.equal(readFileSync(join(profile, "settings.json"), "utf8"), "keep");
});

test("an unexpected directory at the pack destination stays untouched", (t) => {
  const { file, open } = fixture(t);
  mkdirSync(file, { recursive: true });
  const blocked = open();
  assert.equal(blocked.status().mode, "damaged");
  assert.equal(blocked.change(install), false);
  assert.equal(blocked.change({ action: "remove" }), false);
  assert.deepEqual(readdirSync(file), []);
});

test("only the keyed player can manage artwork and source artwork cannot be removed", async (t) => {
  const { folder } = fixture(t);
  new Store(folder).init();
  const game = await startPlay(folder, 0);
  try {
    const url = new URL(game.url), endpoint = new URL("/api/art-pack", url);
    const headers = { "x-fcrpg-token": url.searchParams.get("t")!, "content-type": "application/json" };
    const remove = { method: "POST", body: JSON.stringify({ action: "remove" }) };
    assert.equal((await fetch(endpoint)).status, 403);
    assert.equal((await fetch(endpoint, remove)).status, 403);
    assert.equal((await fetch(endpoint + url.search, remove)).status, 403);
    const r = await fetch(endpoint, { headers });
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(await r.json(), { mode: "built-in", bytes: packBytes });
    assert.equal((await fetch(endpoint, { ...remove, headers })).status, 400);
    assert.equal((await fetch(endpoint, { headers, method: "PUT" })).status, 405);
    assert.equal((await fetch(endpoint, { headers, method: "POST", body: "{" })).status, 400);
    assert.equal((await fetch(new URL("/web/art/forge.webp", url))).status, 200);
  } finally { game.close(); }
});
