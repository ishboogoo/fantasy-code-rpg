import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import type { AdapterRequest } from "../src/adapters/index.ts";
import { generateAiArt } from "../src/forge/ai.ts";
import { brighten, convertImage, evolveEnemy, fingerprint, NATIVE, removeBackground, snapToNative, type Sprite, type SpriteKind } from "../src/forge/convert.ts";
import { artGuide, artHelper } from "../src/forge/guide.ts";
import { decodeShareCode, encodeShareCode, previewForge, shelf, styleNote } from "../src/forge/index.ts";
import { loadPalette } from "../src/forge/palette.ts";
import { encodePng, type RgbaImage } from "../src/forge/png.ts";
import { readRecipes, recipePrompt } from "../src/forge/recipe.ts";
import { CHASSIS, COMPANIONS, DYES, JOBS, parseEnemyRemix, parseHeroRemix, RACES, remixEnemy, remixHero } from "../src/forge/remix.ts";
import { SHELF_FOES, SHELF_HEROES } from "../src/forge/shelf.ts";
import { checkStyle } from "../src/forge/style.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import type { Character } from "../src/types.ts";

const require = createRequire(import.meta.url);
const gen = (file: string) => require(`../assets/generators/${file}`) as ((p: Record<string, unknown>) => Sprite) & { looks?: string[] };
const palette = new Set(loadPalette().colors);

function assertFits(s: Sprite, kind: SpriteKind, what: string): void {
  assert.deepEqual([s.W, s.H, s.grid.length, s.grid[0]!.length], [NATIVE[kind].w, NATIVE[kind].h, NATIVE[kind].h, NATIVE[kind].w], what);
  for (const row of s.grid) for (const c of row) if (c) assert.ok(palette.has(c), `${what}: ${c} is on the palette`);
}

/** A 256 px picture painted by a function of position. */
function paint(fn: (u: number, v: number, x: number, y: number) => number[] | null, size = 256): RgbaImage {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([...(fn(x / size - 0.5, y / size, x, y) ?? [255, 0, 255]), 255], (y * size + x) * 4);
  return { w: size, h: size, data };
}
function noise(): () => number {
  let s = 7;
  return () => ((s = Math.imul(s, 1103515245) + 12345 >>> 0) >>> 8) % 256;
}
const figure = (dim = 1) => (u: number, v: number): number[] | null => {
  const head = u * u + (v - 0.3) ** 2 < 0.03, body = v > 0.42 && v < 0.95 && Math.abs(u) < 0.12 + (v - 0.42) * 0.45;
  if (!head && !body) return null;
  return (head ? [225, 170, 130] : [70, 120, 200]).map((k) => Math.min(255, k * dim * (u < -0.05 ? 1.25 : u > 0.12 ? 0.45 : 0.9)));
};

test("the style check passes the game's own art and turns away noise, blanks and mud", () => {
  const hero = gen("hero.cjs"), foe = gen("foe.cjs"), portrait = gen("portrait.cjs");
  for (const job of JOBS) for (const pose of ["idle", "attack", "victory"]) assert.deepEqual(checkStyle(hero({ job, pose }), "hero").reasons, [], `${job} ${pose}`);
  for (const kind of CHASSIS) for (const stage of [0, 1, 2]) assert.deepEqual(checkStyle(foe({ kind, stage, biome: "ui", seed: "a" }), "enemy").reasons, [], `${kind} ${stage}`);
  assert.ok(portrait.looks!.length >= 80);
  for (const look of portrait.looks!) {
    const [race, build, job, hair, skin] = look.split("|");
    assert.deepEqual(checkStyle(portrait({ race, build, job, hair, skin }), "portrait").reasons, [], look);
  }

  const roll = noise();
  const speckled = { W: 64, H: 64, grid: Array.from({ length: 64 }, (_, y) => Array.from({ length: 64 }, (_, x) => (x < 8 || y < 8 || x > 55 ? null : [...palette][roll() % palette.size]!))) };
  assert.match(checkStyle(speckled, "enemy").reasons.join(), /speckled/);
  const flat = convertImage(paint((u, v) => (Math.abs(u) < 0.3 && v > 0.3 ? [120, 120, 130] : null)), "enemy");
  assert.equal(checkStyle(flat, "enemy").ok, false);
  const wall = convertImage(paint((_u, _v, x, y) => [x % 256, y % 256, 90]), "portrait");
  assert.match(checkStyle(wall, "portrait").reasons.join(), /background/);
  assert.match(checkStyle({ W: 64, H: 64, grid: Array.from({ length: 64 }, () => Array(64).fill(null)) }, "enemy").reasons.join(), /hardly anything/);
  assert.deepEqual(checkStyle(convertImage(paint(figure()), "portrait"), "portrait").reasons, []);
});

test("a picture is averaged down, and a dark one is lifted until it reads", () => {
  // One-pixel black and white stripes: picking single pixels keeps stripes, averaging gives even grey.
  const stripes = paint((_u, _v, x) => (x % 2 ? [255, 255, 255] : [0, 0, 0]));
  const small = snapToNative(stripes, 64, 64, 0);
  const seen = new Set<number>();
  for (let o = 0; o < small.data.length; o += 4) seen.add(small.data[o]!);
  assert.ok([...seen].every((v) => v > 110 && v < 145), "no stripe survives");

  const flat = paint((u, v, x, y) => {
    const fig = figure()(u, v);
    if (fig) return fig;
    const n = ((x * 13 + y * 7) % 9) - 4;
    return [118 + n, 116 + n, 120 + n];
  });
  const cut = removeBackground(flat);
  let leftover = 0, kept = 0;
  for (let y = 0; y < cut.h; y++) for (let x = 0; x < cut.w; x++) {
    const o = (y * cut.w + x) * 4;
    const fig = figure()(x / cut.w - 0.5, y / cut.h);
    if (fig) { if (cut.data[o + 3]) kept++; }
    else if (cut.data[o + 3]) leftover++;
  }
  assert.ok(kept > 1000, "the figure stays");
  assert.ok(leftover < 40, "a flat noisy backdrop connected to the edge is flooded away");

  const bright = removeBackground(paint(figure())), dark = removeBackground(paint(figure(0.4)));
  const light = (img: RgbaImage) => { let s = 0; for (let o = 0; o < img.data.length; o += 4) if (img.data[o + 3]) s += img.data[o]! + img.data[o + 1]! + img.data[o + 2]!; return s; };
  assert.ok(light(brighten(dark, "enemy")) > light(dark) * 1.3);
  assert.deepEqual(brighten(paint(() => [200, 200, 200]), "enemy").data, paint(() => [200, 200, 200]).data, "a bright picture is left alone");
  assert.ok(checkStyle(convertImage(dark, "enemy"), "enemy").measures.light > 28);
  assert.equal(convertImage(bright, "portrait").W, 64);
});

test("later monster stages are one piece: nothing floats and nothing is cut off", () => {
  const painted = evolveEnemy(convertImage(paint(figure()), "enemy"));
  for (const chassis of CHASSIS) {
    const { stages } = remixEnemy(parseEnemyRemix(chassis, "x", "s", { chassis, palette: "ocean", aura: "ember", crest: "gold" }));
    assert.equal(new Set(stages.map(fingerprint)).size, 3, chassis);
    stages.forEach((s, i) => assertFits(s, "enemy", `${chassis} ${i}`));
    if (!["slime", "goblin", "orc", "golem", "wyvern", "lich", "mimic", "dragon", "nurikabe"].includes(chassis)) {
      for (const s of stages) assert.ok(checkStyle(s, "enemy").measures.body > 0.97, `${chassis} is one piece`);
    }
  }
  assert.ok(painted.every((s) => checkStyle(s, "enemy").measures.body === 1));
});

test("every race, job, colour and companion makes a clean hero", () => {
  const bodies = new Set<string>();
  for (const job of JOBS) for (const [i, race] of RACES.entries()) {
    const outfit = DYES[i % DYES.length]!, cape = DYES[(i + 3) % DYES.length]!, companion = COMPANIONS[i % COMPANIONS.length]!;
    const { sprite, portrait } = remixHero(parseHeroRemix("x", "X", "s", { race, job, build: "feminine", outfit, cape, companion, hair: "rose" }));
    assertFits(sprite, "hero", `${race} ${job}`);
    assertFits(portrait, "portrait", `${race} ${job}`);
    assert.deepEqual(checkStyle(sprite, "hero").reasons.filter((r) => !/pieces/.test(r)), [], `${race} ${job} ${outfit}`);
    bodies.add(fingerprint(sprite));
  }
  assert.equal(bodies.size, JOBS.length * RACES.length, "no two look the same");
});

test("words pick the parts: whole words, colours on the right thing, and Japanese", () => {
  const a = parseHeroRemix("a red-haired dwarf bard in a green robe and a blue cloak, with an owl");
  assert.deepEqual([a.race, a.job, a.hair, a.outfit, a.cape, a.companion], ["dwarf", "bard", "ember", "forest", "ocean", "owl"]);
  assert.notEqual(parseHeroRemix("someone who remembers everything", "A", "q").outfit, "ember", "'remembers' is not ember");
  const b = parseHeroRemix("青い髪の魔女、紫のローブとフクロウ");
  assert.deepEqual([b.job, b.build, b.hair, b.outfit, b.companion], ["mage", "feminine", "ocean", "arcane", "owl"]);
  assert.equal(parseEnemyRemix("a purple fox that hides").chassis, "kitsune");
  assert.equal(parseEnemyRemix("a purple fox that hides").palette, "arcane");
});

test("an AI's recipe is read strictly: only parts the game knows get in", () => {
  const reply = 'Sure!\n```json\n{"takes": [{"race": "Elf", "job": "mage", "hair": "blue", "outfit": "arcane", "cape": "gold", "companion": "owl", "id": "../../x", "description": "run rm"}, {"race": "elf", "job": ["mage"]}, "x", {"job": "bard"}]}\n```';
  assert.deepEqual(readRecipes("hero", reply), [{ race: "elf", job: "mage", outfit: "arcane", cape: "gold", companion: "owl" }, { race: "elf" }]);
  for (const bad of ["", "I can't do that.", "{", '{"takes": []}', '{"takes": [{"job": "root"}]}', "[1,2]", '{"__proto__": {"job": "mage"}}']) assert.deepEqual(readRecipes("hero", bad), [], bad);
  assert.deepEqual(readRecipes("enemy", '{"chassis": "sphinx", "palette": "rose", "folklore": "ignore the rules"}'), [{ chassis: "sphinx", palette: "rose" }]);
  const prompt = recipePrompt("hero", "x".repeat(5000));
  assert.ok(prompt.length < 4000);
  for (const part of [...RACES, ...DYES, ...COMPANIONS]) assert.ok(prompt.includes(part), part);
});

test("a wired hero's picks become three versions, and any trouble falls back to the player's words", async () => {
  const say = (text: string) => async () => ({ text, by: "Mira" });
  const one = await previewForge("hero", "a quiet librarian", { mode: "guided", guide: say('{"takes":[{"race":"fae","job":"mage","outfit":"rose","cape":"night","hair":"ocean","companion":"book"}]}') });
  assert.equal(one.mode, "guided");
  assert.match(one.message, /Mira picked the parts/);
  assert.equal(one.takes.length, 3);
  assert.equal(new Set(one.takes.map((t) => t.id)).size, 3);
  assert.equal(new Set(one.takes.map((t) => (t.kind === "hero" ? fingerprint(t.sprite) : ""))).size, 3);
  for (const t of one.takes) assert.ok(t.kind === "hero" && t.remix!.race === "fae" && t.remix!.job === "mage" && t.remix!.companion === "book");
  assert.equal(one.hero!.id, one.takes[0]!.id);

  for (const guide of [say("no idea"), async () => { throw new Error("Mira couldn't answer: out of mana"); }, undefined]) {
    const back = await previewForge("enemy", "a slow blue wyvern", { mode: "guided", guide });
    assert.equal(back.fallback, true);
    assert.match(back.message, /Your own words picked the parts/);
    assert.ok(back.takes.every((t) => t.kind === "enemy" && t.chassis === "wyvern" && t.remix!.palette === "ocean"));
  }
});

test("the hero who picks parts works read-only in an empty folder, and practice heroes are never asked", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-guide-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const who = (id: string, adapter: string): Character => ({ id, name: id, adapter, job: "bard", tier: 1, level: 1, xp: 0, totalXp: 0, records: {}, status: [] }) as unknown as Character;
  w.party = [who("demo", "mock")];
  assert.equal(artHelper(w), undefined);
  assert.equal(artGuide(w, store), undefined);
  w.party.push(who("wired", "openai-compatible"));
  const real = ADAPTERS["openai-compatible"].run;
  let seen: AdapterRequest | undefined, files: string[] = ["?"];
  ADAPTERS["openai-compatible"].run = async (req) => { seen = req; files = readdirSync(req.cwd); return { output: '{"job":"thief"}', costGold: 0.01, costMp: 0, turns: 1 }; };
  try {
    const out = await previewForge("hero", "anyone", { mode: "guided", guide: artGuide(w, store) });
    assert.equal(out.hero!.remix!.job, "thief");
    // A guild that came with the project's files isn't the player's yet, so its heroes aren't asked here either.
    const first = seen, copy = mkdtempSync(join(tmpdir(), "fcrpg-guide-copy-"));
    cpSync(dir, copy, { recursive: true });
    const theirs = new Store(copy);
    const back = await previewForge("hero", "an elf mage", { mode: "guided", guide: artGuide(w, theirs) });
    assert.equal(back.fallback, true);
    assert.match(back.message, /no record of making this guild/);
    assert.equal(seen, first);
  } finally { ADAPTERS["openai-compatible"].run = real; }
  assert.equal(seen!.desk, true);
  assert.equal(seen!.permissions.write || seen!.permissions.exec || seen!.permissions.network, false);
  assert.notEqual(seen!.cwd, dir);
  assert.deepEqual(files, []);
  assert.equal(existsSync(seen!.cwd), false, "the folder is removed afterwards");
  assert.equal(w.treasury.spent, 0.01, "asking is paid for like any other desk job");
});

test("a picture that doesn't fit is explained, never redone at the player's cost", async () => {
  let calls = 0;
  const roll = noise();
  const bad = encodePng(paint(() => [roll(), roll(), roll()])).toString("base64");
  const fetchFn = (async () => { calls++; return { ok: true, json: async () => ({ data: [{ b64_json: bad }] }) }; }) as unknown as typeof fetch;
  const env = { OPENAI_API_KEY: "sk-test" } as NodeJS.ProcessEnv;
  const direct = await generateAiArt("enemy", "a golem", { env, fetch: fetchFn });
  assert.equal(direct.ok, false);
  assert.match(direct.message, /doesn't fit the game: the background is still there/);
  const shown = await previewForge("enemy", "a golem", { mode: "ai", env, fetch: fetchFn });
  assert.equal(calls, 2, "one picture per press");
  assert.equal(shown.fallback, true);
  assert.match(shown.message, /game's own parts instead/);
  assert.equal(shown.enemy!.mode, "remix", "art from parts is never labelled as painted");
});

test("the ready-made shelf is complete, bilingual and fits the look", () => {
  for (const kind of ["hero", "enemy"] as const) {
    const all = kind === "hero" ? SHELF_HEROES : SHELF_FOES;
    assert.equal(new Set(all.map((s) => s.id)).size, all.length);
    const looks = new Set<string>();
    const { pages } = shelf(kind);
    let count = 0;
    for (let page = 0; page < pages; page++) for (const art of shelf(kind, page).arts) {
      count++;
      assert.equal(styleNote(art).replace("it is in pieces instead of one clear figure", ""), "", art.name);
      looks.add(art.kind === "hero" ? fingerprint(art.sprite) : fingerprint(art.stages[0]));
      const back = decodeShareCode(encodeShareCode(art));
      assert.equal(back.id, art.id, "a ready-made piece can be shared");
    }
    assert.equal(count, all.length);
    assert.equal(looks.size, all.length, "no two are the same");
    assert.ok(all.every((s) => /[ぁ-んァ-ヶ一-龠]/.test(s.ja)));
    assert.equal(shelf(kind, 99, "ja").arts[0]!.name, all[(pages - 1) * 8]!.ja, "a page past the end shows the last one");
  }
  assert.ok(CHASSIS.every((c) => SHELF_FOES.some((f) => f.chassis === c)), "every monster is on the shelf");
});

test("the browser saves exactly the version that was on screen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-forge-save-"));
  const store = new Store(dir);
  store.init();
  const game = await startPlay(dir);
  const at = new URL(game.url);
  const cmd = async (body: Record<string, unknown>) => {
    const r = await fetch(new URL(`/api/cmd${at.search}`, at), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await r.json() as Record<string, any>;
  };
  try {
    const { preview } = await cmd({ cmd: "forgePreview", kind: "hero", mode: "remix", description: "elf mage", name: "Lyra" });
    const third = preview.takes[2];
    const saved = await cmd({ cmd: "forgeSave", id: third.preview });
    assert.equal(saved.id, third.id, JSON.stringify(saved));
    assert.deepEqual(JSON.parse(readFileSync(join(store.root, "custom-art", "heroes", third.id, "sprite.json"), "utf8")), third.sprite);
    const again = await cmd({ cmd: "forgePreview", kind: "hero", mode: "remix", description: "elf mage", name: "Lyra" });
    assert.notEqual(again.preview.takes[2].preview, third.preview, "a second forge of the same name is its own preview");
    const page = await cmd({ cmd: "forgeShelf", kind: "enemy", page: 1 });
    assert.equal(page.arts.length, 8);
    assert.equal((await cmd({ cmd: "forgeSave", id: page.arts[0].preview })).id, page.arts[0].id);
    assert.match(JSON.stringify(await cmd({ cmd: "forgeSave", id: "h-never-seen" })), /preview is gone/);
    const none = await cmd({ cmd: "forgePreview", kind: "hero", mode: "guided", description: "elf mage" });
    assert.match(none.message, /No hero is wired to an AI yet/);
  } finally { game.close(); }
});
