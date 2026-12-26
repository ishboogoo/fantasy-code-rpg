import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILT_IN_LIST, forgetFreeList, freeList, freePrompt, LIST_URL, paintFree, readFreeList, sniff } from "../src/forge/free.ts";
import { previewPicture } from "../src/forge/index.ts";
import { encodePng } from "../src/forge/png.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(32)]);
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const KEYS = { CLOUDFLARE_ART_KEY: `${ACCOUNT}:cf-secret-token` } as NodeJS.ProcessEnv;
const wait = async () => undefined;

interface Call { url: string; method: string; headers: Record<string, string>; body: unknown }
/** A pretend internet: each rule answers the addresses that contain its text. Everything else is unreachable. */
function web(rules: Array<[string, (n: number) => Response]>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [], hits = new Map<string, number>();
  const fn = (async (url: unknown, init: RequestInit = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body });
    const rule = rules.find(([part]) => String(url).includes(part));
    if (!rule) throw new TypeError("fetch failed");
    const n = (hits.get(rule[0]) ?? 0) + 1;
    hits.set(rule[0], n);
    return rule[1](n);
  }) as unknown as typeof fetch;
  return { fetch: fn, calls };
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const hosts = (calls: Call[]) => [...new Set(calls.map((c) => new URL(c.url).host))];

beforeEach(() => forgetFreeList());

test("the list in the repository matches the one built into the game", () => {
  const file = JSON.parse(readFileSync(new URL("../assets/forge/free-services.json", import.meta.url), "utf8")) as unknown;
  assert.deepEqual(readFreeList(file), BUILT_IN_LIST);
});

test("the online list can reorder, switch off and rename, and nothing else", async () => {
  const good = readFreeList({ services: [{ id: "horde", model: "Some Model (SDXL) v1.0" }, { id: "cloudflare", on: false, model: "@cf/black-forest-labs/flux-2-klein-4b" }] });
  assert.deepEqual(good, [{ id: "horde", on: true, model: "Some Model (SDXL) v1.0" }, { id: "cloudflare", on: false, model: "@cf/black-forest-labs/flux-2-klein-4b" }]);
  const bad = readFreeList({ services: [
    { id: "evil", url: "https://evil.example/", model: "x" }, { id: "pollinations", url: "https://evil.example/", model: "flux&key=1" },
    { id: "cloudflare", model: "@cf/../../../other" }, { id: "pollinations", model: "again" }, null, 7,
  ] });
  assert.deepEqual(bad, [{ id: "pollinations", on: true, model: "" }, { id: "cloudflare", on: true, model: BUILT_IN_LIST[0]!.model }]);
  for (const none of [null, {}, { services: "x" }, { services: [] }, { services: [{ id: "evil" }] }]) assert.equal(readFreeList(none), undefined);

  const net = web([["raw.githubusercontent.com", () => json({ services: [{ id: "horde" }] })]]);
  assert.deepEqual((await freeList(net.fetch, 1000)).map((e) => e.id), ["horde"]);
  await freeList(net.fetch, 2000);
  assert.equal(net.calls.length, 1, "it is read once, then kept");
  assert.equal(net.calls[0]!.url, LIST_URL);
  forgetFreeList();
  assert.equal(await freeList(web([]).fetch), BUILT_IN_LIST, "no connection, no problem");
  forgetFreeList();
  assert.equal(await freeList(web([["raw", () => new Response("x".repeat(9000))]]).fetch), BUILT_IN_LIST);
});

test("with no account it asks Pollinations: privately, filtered, and with nothing but the description", async () => {
  const net = web([["pollinations", () => new Response(JPEG)]]);
  const r = await paintFree("hero", "an elf\nwith a lantern", { env: { OPENAI_API_KEY: "sk-paid", CLOUDFLARE_ACCOUNT_ID: ACCOUNT, CLOUDFLARE_API_TOKEN: "for-other-work" } as NodeJS.ProcessEnv, fetch: net.fetch, wait });
  assert.equal(r.service, "pollinations", "a Cloudflare key kept for other work is left alone");
  assert.equal(r.picture!.mime, "image/jpeg");
  assert.equal(r.message, "Painted for free by Pollinations.");
  assert.deepEqual(hosts(net.calls), ["raw.githubusercontent.com", "image.pollinations.ai"]);
  const url = new URL(net.calls[1]!.url);
  assert.equal(url.searchParams.get("private"), "true");
  assert.equal(url.searchParams.get("safe"), "true");
  assert.match(decodeURIComponent(url.pathname), /an elf with a lantern/);
  assert.ok(!JSON.stringify(net.calls).includes("sk-paid"));
});

test("your own Cloudflare account goes first, and its key goes nowhere else", async () => {
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const r = await paintFree("enemy", "a golem", { env: KEYS, fetch: net.fetch, wait });
  assert.equal(r.service, "cloudflare");
  const call = net.calls.find((c) => c.url.includes("cloudflare"))!;
  assert.equal(call.url, `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`);
  assert.equal(call.headers.authorization, "Bearer cf-secret-token");
  assert.ok(net.calls.filter((c) => c !== call).every((c) => !JSON.stringify(c).includes("cf-secret-token")));

  // The FLUX.2 models want a form instead of JSON.
  forgetFreeList();
  const form = web([["raw", () => json({ services: [{ id: "cloudflare", model: "@cf/black-forest-labs/flux-2-klein-4b" }] })], ["api.cloudflare.com", () => json({ result: { image: WEBP.toString("base64") } })]]);
  assert.equal((await paintFree("enemy", "a golem", { env: KEYS, fetch: form.fetch, wait })).picture!.mime, "image/webp");
  const body = form.calls[1]!.body as FormData;
  assert.ok(body instanceof FormData);
  // It is the one free service that takes examples, so the monsters' sheet goes along.
  assert.equal((body.get("input_image_0") as File).size, readFileSync(new URL("../assets/look/monsters.png", import.meta.url)).length);
  assert.match(String(body.get("prompt")), /never copy one from the sheet/);
  forgetFreeList();
  const plain = web([["raw", () => json({ services: [{ id: "cloudflare", model: "@cf/black-forest-labs/flux-1-schnell" }] })], ["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  await paintFree("enemy", "a golem", { env: KEYS, fetch: plain.fetch, wait });
  assert.doesNotMatch(String(plain.calls[1]!.body), /sheet/, "a model without examples isn't told about a sheet it can't see");
});

test("one service after another, each miss in plain words, and never a paid one", async () => {
  const leak = "error: key cf-secret-token is bad";
  const net = web([["api.cloudflare.com", () => json({ errors: [leak] }, 401)], ["pollinations", () => new Response("busy", { status: 503 })], ["aihorde", () => json({}, 429)]]);
  const env = { ...KEYS, OPENAI_API_KEY: "sk-paid", GEMINI_API_KEY: "g-paid" } as NodeJS.ProcessEnv;
  const r = await paintFree("hero", "an elf", { env, fetch: net.fetch, wait, horde: true });
  assert.equal(r.picture, undefined);
  assert.equal(r.message, "Cloudflare didn't accept the key. Pollinations isn't answering (503). AI Horde is out of free pictures for now.");
  assert.deepEqual(hosts(net.calls), ["raw.githubusercontent.com", "api.cloudflare.com", "image.pollinations.ai", "aihorde.net"]);
  assert.equal((await paintFree("hero", "an elf", { env: {}, fetch: web([]).fetch, wait, horde: true })).message, "Pollinations couldn't be reached. AI Horde couldn't be reached.");
  // AI Horde publishes what it gets, so without the player's word it is never asked.
  const quiet = web([["pollinations", () => new Response("busy", { status: 503 })]]);
  assert.equal((await paintFree("hero", "an elf", { env: {}, fetch: quiet.fetch, wait })).message, "Pollinations isn't answering (503).");
  assert.ok(!hosts(quiet.calls).includes("aihorde.net"));
});

test("the volunteers' queue: progress in words, a dropped request, a link, and giving the place back", async () => {
  const said: string[] = [];
  const queue = (last: () => Response, checks: Array<Record<string, unknown>>) => web([
    ["raw", () => json({ services: [{ id: "horde" }] })], ["/generate/async", () => json({ id: "11111111-2222-3333-4444-555555555555" }, 202)],
    ["/generate/check/", (n) => json(checks[Math.min(n, checks.length) - 1])], ["/generate/status/", last],
  ]);
  const ok = queue(() => json({ generations: [{ img: WEBP.toString("base64") }] }), [{ done: false, wait_time: 200 }, { done: true }]);
  const r = await paintFree("enemy", "a slime", { env: {}, fetch: ok.fetch, wait, horde: true, say: (s) => said.push(s) });
  assert.equal(r.service, "horde");
  assert.ok(said.some((s) => /About 4 minutes left/.test(s)));
  const asked = JSON.parse(String(ok.calls.find((c) => c.url.endsWith("/async"))!.body)) as Record<string, unknown>;
  assert.deepEqual([asked.nsfw, asked.censor_nsfw, asked.r2, asked.shared], [false, true, false, true]);

  for (const [checks, img, why] of [
    [[{ faulted: true, done: true }], "", /dropped the request/], [[{ is_possible: false }], "", /no volunteer/],
    [[{ done: true }], "https://somewhere.example/x.webp", /sent a link/],
  ] as const) {
    forgetFreeList();
    const net = queue(() => json({ generations: [{ img }] }), checks as unknown as Array<Record<string, unknown>>);
    assert.match((await paintFree("enemy", "a slime", { env: {}, fetch: net.fetch, wait, horde: true })).message, why);
    assert.ok(net.calls.every((c) => !c.url.includes("somewhere.example")));
  }

  forgetFreeList();
  const stop = new AbortController();
  const slow = queue(() => json({}), [{ done: false }]);
  const out = await paintFree("enemy", "a slime", { env: {}, fetch: slow.fetch, horde: true, signal: stop.signal, wait: async () => { stop.abort(); } });
  assert.match(out.message, /Stopped/);
  assert.equal(slow.calls.at(-1)!.method, "DELETE");
});

test("only real pictures get through", async () => {
  assert.equal(sniff(Buffer.from("<html>")), undefined);
  assert.equal(sniff(WEBP), "image/webp");
  const r = await paintFree("hero", "an elf", { env: {}, fetch: web([["pollinations", () => new Response("<html>sorry</html>")]]).fetch, wait });
  assert.match(r.message, /Pollinations sent something that isn't a picture/);
  assert.ok(freePrompt("hero", "x".repeat(5000)).length < 900);
  const broken = previewPicture("hero", "an elf mage", Buffer.from("not a png"), "Pollinations");
  assert.equal(broken.fallback, true);
  assert.match(broken.message, /could not be read/);
  assert.equal(broken.takes.length, 3);
});

test("the browser game paints for free from start to finish, and keeps the keys to itself", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-free-"));
  const store = new Store(dir);
  store.init();
  const real = globalThis.fetch, before = process.env.CLOUDFLARE_ART_KEY;
  delete process.env.CLOUDFLARE_ART_KEY;
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size - 0.5, v = y / size, head = u * u + (v - 0.3) ** 2 < 0.03, body = v > 0.42 && v < 0.95 && Math.abs(u) < 0.12 + (v - 0.42) * 0.45;
    const k = u < -0.05 ? 1.25 : u > 0.12 ? 0.45 : 0.9;
    data.set([...(head ? [225, 170, 130] : body ? [70, 120, 200] : [255, 0, 255]).map((c) => (head || body ? Math.min(255, c * k) : c)), 255], (y * size + x) * 4);
  }
  const png = encodePng({ w: size, h: size, data });
  const net = web([["pollinations", () => new Response(JPEG)]]);
  const game = await startPlay(dir);
  const at = new URL(game.url);
  const cmd = async (body: Record<string, unknown>) => await (await real(new URL(`/api/cmd${at.search}`, at), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Record<string, any>;
  globalThis.fetch = net.fetch;
  try {
    const { job } = await cmd({ cmd: "freePaint", kind: "hero", description: "elf mage", name: "Lyra" });
    let s = await cmd({ cmd: "freeStatus", job });
    for (let i = 0; i < 50 && !s.done; i++) { await new Promise((r) => setTimeout(r, 20)); s = await cmd({ cmd: "freeStatus", job }); }
    assert.match(s.picture, /^data:image\/jpeg;base64,/);
    const done = await cmd({ cmd: "freeFinish", job, png: png.toString("base64") });
    assert.equal(done.preview.mode, "ai", JSON.stringify(done.message));
    assert.match(done.message, /Painted for free by Pollinations/);
    assert.equal(done.preview.hero.mode, "ai", "it is labelled as made with an AI");
    assert.equal((await cmd({ cmd: "forgeSave", id: done.preview.hero.id })).id, done.preview.hero.id);
    assert.equal((await cmd({ cmd: "freeStatus", job })).gone, true);

    assert.match(JSON.stringify(await cmd({ cmd: "freeKey", account: "nope", token: "x" })), /32 letters and digits/);
    const saved = await cmd({ cmd: "freeKey", account: ACCOUNT, token: "cf-secret-token" });
    assert.ok(!JSON.stringify(saved).includes("cf-secret-token"));
    const state = await (await real(new URL(`/api/state${at.search}`, at))).text();
    assert.ok(state.includes('"forgeFreeKey":true') && !state.includes("cf-secret-token") && !state.includes(ACCOUNT));
  } finally {
    globalThis.fetch = real;
    if (before === undefined) delete process.env.CLOUDFLARE_ART_KEY; else process.env.CLOUDFLARE_ART_KEY = before;
    game.close();
  }
});
