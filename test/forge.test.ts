import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convertImage, evolveEnemy, fingerprint, NATIVE, solidCount, spriteFromGrid, type Sprite } from "../src/forge/convert.ts";
import { loadPalette } from "../src/forge/palette.ts";
import { lookSheet } from "../src/forge/look.ts";
import { decodePng, encodePng, type RgbaImage } from "../src/forge/png.ts";
import { parseEnemyRemix, parseHeroRemix, remixEnemy, remixHero } from "../src/forge/remix.ts";
import { GEMINI_IMAGE_MODEL, generateAiArt, hasImageKey, OPENAI_IMAGE_MODEL, stylePrompt } from "../src/forge/ai.ts";
import { loadCatalog, loadEnemyArt, loadHeroArt, saveHeroArt } from "../src/forge/persist.ts";
import { answer } from "../src/stages.ts";
import { applyCustomArt, exportArt, forgeAndSave, importArt, previewForge } from "../src/forge/index.ts";
import { decodeShareCode, encodeShareCode, HERO_PREFIX, MAX_SHARE_BYTES, validateArtFile, toArtFile } from "../src/forge/share.ts";
import { Store } from "../src/store.ts";

function blobPng(w: number, h: number, bg: [number, number, number], fill: [number, number, number]): Buffer {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    const inside = x > 4 && y > 4 && x < w - 5 && y < h - 5;
    const [r, g, b] = inside ? fill : bg;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
  }
  return encodePng({ w, h, data });
}

/** A plain figure on magenta: a head on a body, lit from the top left, the way a usable AI picture looks. */
function figurePng(size = 256, dim = 1): Buffer {
  const data = new Uint8Array(size * size * 4);
  const put = (x: number, y: number, c: number[]) => data.set([...c, 255], (y * size + x) * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size - 0.5, v = y / size;
    const head = (u * u + (v - 0.3) ** 2) < 0.03, body = v > 0.42 && v < 0.95 && Math.abs(u) < 0.12 + (v - 0.42) * 0.45;
    if (!head && !body) { put(x, y, [255, 0, 255]); continue; }
    const light = (u < -0.05 ? 1.25 : u > 0.12 ? 0.45 : 0.9) * dim;
    put(x, y, (head ? [225, 170, 130] : [70, 120, 200]).map((k) => Math.min(255, k * light)));
  }
  return encodePng({ w: size, h: size, data });
}

function assertNative(sprite: Sprite, kind: "hero" | "portrait" | "enemy"): void {
  const size = NATIVE[kind];
  assert.equal(sprite.W, size.w);
  assert.equal(sprite.H, size.h);
  assert.equal(sprite.grid.length, size.h);
  const pal = loadPalette();
  const allowed = new Set(pal.colors);
  let solid = 0, outline = 0;
  for (const row of sprite.grid) {
    assert.equal(row.length, size.w);
    for (const c of row) {
      if (!c) continue;
      solid++;
      assert.ok(allowed.has(c), `colour ${c} is on the palette`);
    }
  }
  assert.ok(solid > 20, "sprite has a readable body");
  for (let y = 0; y < sprite.H; y++) for (let x = 0; x < sprite.W; x++) {
    if (sprite.grid[y]![x]) continue;
    const n = (y > 0 && sprite.grid[y - 1]![x]) || (y < sprite.H - 1 && sprite.grid[y + 1]![x])
      || (x > 0 && sprite.grid[y]![x - 1]) || (x < sprite.W - 1 && sprite.grid[y]![x + 1]);
    if (n) outline++;
  }
  assert.ok(outline > 4, "sprite has a 1px outline");
}

test("PNG round-trip keeps pixels", () => {
  const img: RgbaImage = { w: 2, h: 2, data: Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]) };
  const back = decodePng(encodePng(img));
  assert.equal(back.w, 2);
  assert.deepEqual([...back.data], [...img.data]);
});

test("converter removes a solid background, snaps size, quantizes and outlines", () => {
  const png = blobPng(40, 50, [255, 0, 255], [200, 80, 40]);
  const hero = convertImage(png, "hero");
  assertNative(hero, "hero");
  assert.equal(hero.grid[0]![0], null, "corners stay transparent");
  const portrait = convertImage(png, "portrait");
  assertNative(portrait, "portrait");
  const enemy = convertImage(png, "enemy");
  assertNative(enemy, "enemy");
});

test("palette quantization maps every solid pixel onto style.json ramps", () => {
  const pal = loadPalette();
  assert.ok(pal.colors.includes("#1a1428"));
  const png = blobPng(32, 32, [0, 0, 0], [12, 200, 90]);
  const spr = convertImage(png, "enemy");
  for (const row of spr.grid) for (const c of row) if (c) assert.ok(pal.colors.includes(c));
});

test("enemy conversion builds 3 unmistakable evolution stages", () => {
  const png = blobPng(48, 48, [255, 0, 255], [60, 140, 50]);
  const base = convertImage(png, "enemy");
  const stages = evolveEnemy(base);
  assert.equal(stages.length, 3);
  stages.forEach((s) => assertNative(s, "enemy"));
  assert.notEqual(fingerprint(stages[0]!), fingerprint(stages[1]!));
  assert.notEqual(fingerprint(stages[1]!), fingerprint(stages[2]!));
  assert.notEqual(fingerprint(stages[0]!), fingerprint(stages[2]!));
  assert.ok(solidCount(stages[2]!) >= solidCount(stages[0]!));
});

test("offline remix forges a hero and a 3-stage enemy with no API key", () => {
  const hero = remixHero(parseHeroRemix("elf mage with gold cloak", "Lyra", "seed-a"));
  assertNative(hero.sprite, "hero");
  assertNative(hero.portrait, "portrait");
  assert.equal(hero.spec.race, "elf");
  assert.equal(hero.spec.job, "mage");
  const foe = remixEnemy(parseEnemyRemix("ember goblin of small bugs", "Nix", "seed-b"));
  foe.stages.forEach((s) => assertNative(s, "enemy"));
  assert.notEqual(fingerprint(foe.stages[0]!), fingerprint(foe.stages[2]!));
});

test("AI forge falls back with a clear message when no image key is set", async () => {
  assert.equal(hasImageKey({}), false);
  const miss = await generateAiArt("hero", "a dwarf cleric", { env: {}, keys: {} });
  assert.equal(miss.ok, false);
  assert.match(miss.message, /OPENAI_API_KEY|GEMINI_API_KEY|Offline Remix/);
  const preview = await previewForge("hero", "a dwarf cleric", { mode: "ai", env: {}, name: "Dora" });
  assert.equal(preview.fallback, true);
  assert.ok(preview.hero);
  assert.match(stylePrompt("hero", "elf"), /Top-left key light/);
  assert.match(stylePrompt("enemy", "a crystal golem"), /facing right toward the heroes/);
  assert.doesNotMatch(stylePrompt("enemy", "a crystal golem"), /facing left/);
});

test("mocked OpenAI image generation is converted into native pixel art", async () => {
  const png = figurePng();
  const fetchFn: typeof fetch = async (url) => {
    assert.match(String(url), /openai\.com/);
    return {
      ok: true,
      json: async () => ({ data: [{ b64_json: png.toString("base64") }] }),
    } as Response;
  };
  const out = await generateAiArt("enemy", "a crystal golem", { keys: { openai: "sk-test" }, fetch: fetchFn });
  assert.equal(out.ok, true);
  assert.equal(out.provider, "openai");
  assert.ok(out.stages);
  out.stages!.forEach((s) => assertNative(s, "enemy"));
});

test("custom art persists under .fcrpg/custom-art and loads into the world", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-forge-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  const hero = await forgeAndSave(store.root, "hero", "beastkin thief with a dagger", { mode: "remix", name: "Ryn", world });
  const enemy = await forgeAndSave(store.root, "enemy", "lich of flaky tests", { mode: "remix", name: "Vesper", world });
  store.save(world);
  assert.ok(hero.hero);
  assert.ok(existsSync(join(store.root, "custom-art", "heroes", hero.hero!.id, "sprite.png")));
  assert.ok(existsSync(join(store.root, "custom-art", "enemies", enemy.enemy!.id, "stage2.png")));
  assert.ok(existsSync(join(store.root, "custom-art", "unlocks.json")));
  const loaded = loadHeroArt(store.root, hero.hero!.id);
  assert.equal(loaded?.sprite.W, 42);
  const foe = loadEnemyArt(store.root, enemy.enemy!.id);
  assert.equal(foe?.stages.length, 3);
  const again = store.load();
  assert.ok(again.party.some((c) => c.id === hero.hero!.id));
  assert.ok(again.enemies.some((e) => e.id === enemy.enemy!.id && e.custom === enemy.enemy!.id));
  const unlocks = JSON.parse(readFileSync(join(store.root, "custom-art", "unlocks.json"), "utf8")) as { unlocks: Array<{ territory: string }> };
  assert.ok(unlocks.unlocks[0]?.territory);
  applyCustomArt(again, store.root);
  assert.equal(loadCatalog(store.root).heroes.length, 1);
});

test("share codes round-trip, reject bad palettes, and import into custom-art", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-share-"));
  const store = new Store(dir);
  store.init();
  const world = store.load();
  const made = await forgeAndSave(store.root, "hero", "fae bard", { mode: "remix", name: "Mira", world });
  store.save(world);
  const art = made.hero!;
  const code = encodeShareCode(art);
  assert.match(code, /^FCRPG-HERO-/);
  const back = decodeShareCode(code);
  assert.equal(back.kind, "hero");
  assert.equal(back.name, "Mira");
  if (back.kind === "hero") {
    assert.equal(fingerprint(back.sprite), fingerprint(art.sprite));
    assert.equal(back.portrait.W, 64);
  }
  const foeMade = await forgeAndSave(store.root, "enemy", "wyvern", { mode: "remix", name: "Gale", world });
  const foeCode = encodeShareCode(foeMade.enemy!);
  assert.match(foeCode, /^FCRPG-FOE-/);
  const foeBack = decodeShareCode(foeCode);
  assert.equal(foeBack.kind, "enemy");
  if (foeBack.kind === "enemy") assert.equal(foeBack.stages.length, 3);

  const bad = toArtFile(art);
  if (bad.sprite) bad.sprite = spriteFromGrid(bad.sprite.grid.map((row) => row.map((c) => (c ? "#123456" : null))));
  assert.throws(() => validateArtFile(bad), /palette|colour/);
  const wrong = toArtFile(art);
  if (wrong.sprite) wrong.sprite = { W: 10, H: 10, grid: Array.from({ length: 10 }, () => Array(10).fill("#1a1428")) };
  assert.throws(() => validateArtFile(wrong), /42/);

  const other = mkdtempSync(join(tmpdir(), "fcrpg-share-b-"));
  const storeB = new Store(other);
  storeB.init();
  const worldB = storeB.load();
  const imported = importArt(storeB.root, code, worldB);
  storeB.save(worldB);
  assert.equal(imported.id, art.id);
  assert.ok(existsSync(join(storeB.root, "custom-art", "heroes", art.id, "meta.json")));
  const exported = exportArt(storeB.root, art.id, join(other, "mira.fcrpg-art.json"));
  assert.equal(exported.code.startsWith("FCRPG-HERO-"), true);
  const fromFile = importArt(storeB.root, join(other, "mira.fcrpg-art.json"));
  assert.equal(fromFile.name, "Mira");
  assert.ok(storeB.load().party.some((c) => c.name === "Mira"));
});

test("a share code can't write outside custom-art, whatever id it carries", async () => {
  const box = mkdtempSync(join(tmpdir(), "fcrpg-share-id-"));
  mkdirSync(join(box, "project"));
  const store = new Store(join(box, "project"));
  store.init();
  const hero = (await previewForge("hero", "elf mage", { mode: "remix", name: "Eve" })).hero!;
  const enemy = (await previewForge("enemy", "small goblin", { mode: "remix", name: "Nix" })).enemy!;
  const badIds = ["../../../../outside", "..", "h-../../x", "h-a/b", "h-a\\b", "/tmp/outside", "C:\\outside", "h-", "H-Upper-0001", "h-" + "a".repeat(200), "e-nix-0001"];
  for (const id of badIds) {
    assert.throws(() => importArt(store.root, encodeShareCode({ ...hero, id })), /id the game doesn't allow/, id);
    assert.throws(() => importArt(store.root, JSON.stringify(toArtFile({ ...hero, id }))), /id the game doesn't allow/, id);
    assert.throws(() => saveHeroArt(store.root, { ...hero, id }), /id the game doesn't allow/, id);
    assert.equal(loadHeroArt(store.root, id), undefined);
  }
  assert.throws(() => importArt(store.root, encodeShareCode({ ...enemy, id: "../../../../outside" })), /id the game doesn't allow/);
  assert.deepEqual(readdirSync(box), ["project"], "nothing was written beside the project");
  assert.equal(existsSync(join(store.root, "custom-art")), false, "nothing was saved at all");
});

test("a shared hero or enemy keeps only values the game knows", async () => {
  const hero = (await previewForge("hero", "elf mage", { mode: "remix", name: "Eve" })).hero!;
  const h = validateArtFile({ ...toArtFile(hero), name: "Eve\u001b[2J\nX", remix: { race: "../x", job: "root", build: 7, extra: "y" }, description: "a\n".repeat(900) });
  assert.equal(h.name, "Eve [2J X");
  assert.ok(h.description.length <= 300 && !h.description.includes("\n"));
  assert.deepEqual(h.remix, { race: "human", job: "fighter", build: "feminine" });
  const enemy = (await previewForge("enemy", "small goblin", { mode: "remix", name: "Nix" })).enemy!;
  const e = validateArtFile({ ...toArtFile(enemy), chassis: "constructor", unlock: { level: 9999, territory: "x".repeat(500) } });
  assert.ok(e.kind === "enemy");
  if (e.kind === "enemy") {
    assert.equal(e.chassis, "goblin");
    assert.equal(e.unlock.level, 10, "a stranger's enemy can't carry a level that pays huge XP");
    assert.equal(e.unlock.territory.length, 60);
  }
});

test("a share code that unpacks to far too much is refused", () => {
  const bomb = HERO_PREFIX + deflateSync(Buffer.alloc(MAX_SHARE_BYTES + 1, 32)).toString("base64url");
  assert.throws(() => decodeShareCode(bomb), /damaged or incomplete/);
});

test("AI mode asks each provider for a PNG from a current image model", async () => {
  const png = figurePng().toString("base64");
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, any> }> = [];
  const reply = (json: unknown): typeof fetch => async (url, init) => {
    calls.push({ url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) });
    return { ok: true, json: async () => json } as Response;
  };
  const a = await generateAiArt("hero", "elf", { keys: { openai: "sk-test" }, fetch: reply({ data: [{ b64_json: png }] }) });
  const b = await generateAiArt("hero", "elf", { keys: { gemini: "g-test" }, fetch: reply({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png } }] } }] }) });
  assert.ok(a.ok && b.ok);
  assert.ok(a.portrait && !a.sprite, "a picture gives a hero a face; the battle body stays the game's own");
  assert.equal(calls[0]!.body.model, OPENAI_IMAGE_MODEL);
  assert.equal(calls[0]!.body.output_format, "png");
  assert.ok(calls[1]!.url.endsWith(`/${GEMINI_IMAGE_MODEL}:generateContent`), "the key is not in the address");
  assert.equal(calls[1]!.headers["x-goog-api-key"], "g-test");
  assert.equal(calls[1]!.body.generationConfig.responseFormat.image.mimeType, "IMAGE_PNG");
  // Both get the same example sheet, and are told not to copy from it.
  const sheet = readFileSync(new URL("../assets/look/heroes.png", import.meta.url));
  assert.equal(calls[0]!.url, "https://api.openai.com/v1/images/edits");
  assert.equal(calls[0]!.body.images[0].image_url, `data:image/png;base64,${sheet.toString("base64")}`);
  assert.equal(calls[1]!.body.contents[0].parts[1].inline_data.data, sheet.toString("base64"));
  for (const words of [calls[0]!.body.prompt, calls[1]!.body.contents[0].parts[0].text]) assert.match(words, /never copy one from the sheet/);
  for (const kind of ["hero", "enemy"] as const) {
    const look = decodePng(lookSheet(kind)!);
    assert.ok(look.w < 512 && look.h < 512, "some services refuse examples of 512 pixels or more");
  }
  const retired = ["gpt-image-1", "dall-e-3", "gemini-2.0-flash-preview-image-generation"];
  assert.ok(!retired.includes(OPENAI_IMAGE_MODEL) && !retired.includes(GEMINI_IMAGE_MODEL));
});

test("a shared monster arrives as a picture with no approved quest, and none of the sharer's words", async () => {
  const from = new Store(mkdtempSync(join(tmpdir(), "fcrpg-foe-a-"))); from.init();
  const mine = from.load();
  const made = (await forgeAndSave(from.root, "enemy", "a rusty drawbridge that will not open", { mode: "remix", name: "Rust Gate", seed: "gate" })).enemy!;
  applyCustomArt(mine, from.root);
  assert.equal(mine.enemies.find((e) => e.id === made.id)!.approved, true, "a monster you forged is still ready to fight");

  const to = new Store(mkdtempSync(join(tmpdir(), "fcrpg-foe-b-"))); to.init();
  const w = to.load();
  importArt(to.root, encodeShareCode({ ...made, description: "sharer text one", folklore: "sharer text two" }), w);
  to.save(w);
  const quest = to.load().enemies.find((e) => e.id === made.id)!;
  assert.equal(quest.name, "Rust Gate");
  assert.equal(quest.approved, false);
  assert.equal(quest.questions?.length, 1, "it asks the player what it stands for");
  assert.doesNotMatch(JSON.stringify(quest), /sharer text/);
  answer(quest, "Make the gate open on phones");
  assert.match(quest.description, /open on phones/);
  assert.equal(quest.approved, false, "and still waits for the player's approval");
});
