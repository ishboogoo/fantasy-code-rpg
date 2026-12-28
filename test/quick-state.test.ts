import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recentScan } from "../src/affinities.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";

function guild(quests: number): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), "sp-quick-"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "a.ts"), "export const a = 1;\n");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (let i = 0; i < quests; i++) w.enemies.push({ id: `q${i}`, name: `Quest ${i}`, kind: "goblin", level: 1, description: "x", status: "lurking", budget: {}, criteria: [{ id: "works", description: "works", met: false }] });
  store.save(w);
  return { dir, store };
}

test("the project is read once for a screen, and again half a minute later", () => {
  const { dir } = guild(0);
  assert.equal(recentScan(dir, 1000).files, 1);
  writeFileSync(join(dir, "src", "b.ts"), "export const b = 2;\n");
  assert.equal(recentScan(dir, 20_000).files, 1, "the same reading");
  assert.equal(recentScan(dir, 31_001).files, 2, "a fresh one");
});

test("the game's files are kept by the browser until they change, and nothing about the guild is", async () => {
  const { dir, store } = guild(3);
  const server = await startPlay(dir, 0);
  try {
    const url = new URL(server.url), headers = { "x-fcrpg-token": url.searchParams.get("t")! };
    for (const path of ["/web/ui.js", "/gen/portrait.js", "/scenes/town-map.webp"]) {
      const first = await fetch(new URL(path, url));
      await first.arrayBuffer();
      const tag = first.headers.get("etag")!;
      assert.equal(first.headers.get("cache-control"), "no-cache", "the browser asks every time");
      const again = await fetch(new URL(path, url), { headers: { "if-none-match": tag } });
      assert.equal(again.status, 304, path);
      assert.equal((await fetch(new URL(path, url), { headers: { "if-none-match": '"older"' } }).then(async (r) => { await r.arrayBuffer(); return r; })).status, 200, "a changed file is sent whole");
    }
    const state = await fetch(new URL("/api/state", url), { headers });
    assert.equal(((await state.json()) as { quests: unknown[] }).quests.length, 3);
    assert.equal(state.headers.get("cache-control"), "no-store");
    assert.equal(state.headers.get("etag"), null);

    // Looking at a screen writes nothing when nothing changed.
    const files = ["achievements.json", "world-map.json"].map((f) => join(store.root, f));
    for (const f of files) utimesSync(f, 1000, 1000);
    await (await fetch(new URL("/api/state", url), { headers })).arrayBuffer();
    for (const f of files) assert.equal(statSync(f).mtimeMs, 1_000_000, f);
  } finally { server.close(); }
});
