import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BUILT_IN_LIST, destination, freePrompt, localFreeList, paintFree, readFreeList, sniff,
} from "../src/forge/free.ts";
import {
  cacheKey, clampCloudflareCap, cloudflareFull, cloudflareUsedToday, loadConsent, loadPrefs, MAX_CLOUDFLARE_CAP,
  readCache, rememberAlways, savePrefs, takeCloudflareSlot, writeCache,
} from "../src/forge/online-store.ts";
import { previewPicture } from "../src/forge/index.ts";
import { encodePng } from "../src/forge/png.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { tryDirectoryLock } from "../src/directory-lock.ts";
import { windows } from "./support/settings-window.ts";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(32)]);
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const KEYS = { CLOUDFLARE_ART_KEY: `${ACCOUNT}:cf-secret-token` } as NodeJS.ProcessEnv;
const wait = async () => undefined;
const once = async () => "once" as const;

/** A new player each time: the switches, the answers and the day's count are the player's, not the guild's. */
function guild(): string {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "fcrpg-free-config-"));
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-free-"));
  const store = new Store(dir);
  store.init();
  return store.root;
}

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

test("the packaged list matches the one built into the game, and is read from disk", () => {
  const file = JSON.parse(readFileSync(new URL("../assets/forge/free-services.json", import.meta.url), "utf8")) as unknown;
  assert.deepEqual(readFreeList(file), BUILT_IN_LIST);
  assert.deepEqual(localFreeList().services, BUILT_IN_LIST);
  assert.equal(localFreeList().cloudflareDailyCap, 60);
  assert.ok(localFreeList().cloudflareDailyCapMax <= MAX_CLOUDFLARE_CAP);
});

test("the list can switch a service off and rename a model, and nothing else", () => {
  const good = readFreeList({ services: [{ id: "horde", model: "Some Model (SDXL) v1.0" }, { id: "cloudflare", on: false, model: "@cf/black-forest-labs/flux-2-klein-4b" }] });
  assert.deepEqual(good, [{ id: "horde", on: true, model: "Some Model (SDXL) v1.0" }, { id: "cloudflare", on: false, model: "@cf/black-forest-labs/flux-2-klein-4b" }]);
  const bad = readFreeList({ services: [
    { id: "evil", url: "https://evil.example/", model: "x" }, { id: "pollinations", url: "https://evil.example/", model: "flux&key=1" },
    { id: "cloudflare", model: "@cf/../../../other" }, { id: "horde", model: "Some Model" }, null, 7,
  ] });
  assert.deepEqual(bad, [{ id: "cloudflare", on: true, model: BUILT_IN_LIST[0]!.model }, { id: "horde", on: true, model: "Some Model" }]);
  for (const none of [null, {}, { services: "x" }, { services: [] }, { services: [{ id: "evil" }] }]) assert.equal(readFreeList(none), undefined);
});

test("offline is the default: paintFree sends nothing until the player opts in", async () => {
  const root = guild();
  assert.equal(loadPrefs(root).online, false);
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const r = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(r.picture, undefined);
  assert.match(r.message, /off/);
  assert.equal(net.calls.length, 0);
});

test("opting in alone sends nothing; a key is needed, and AI Horde stays off", async () => {
  const root = guild();
  savePrefs(root, { online: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })], ["aihorde", () => json({}, 500)]]);
  const r = await paintFree("hero", "an elf\nwith a lantern", { root, env: { ...KEYS, OPENAI_API_KEY: "sk-paid" }, fetch: net.fetch, wait, askConsent: once });
  assert.equal(r.picture, undefined);
  assert.match(r.message, /A key is needed/);
  assert.equal(net.calls.length, 0);
  assert.ok(!JSON.stringify(r).includes("sk-paid"));
  assert.ok(!JSON.stringify(r).includes("cf-secret-token"));
});

test("the first use of a service asks, showing the exact prompt and destination; cancel sends nothing", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const asked: Array<{ url: string; prompt: string }> = [];
  const cancelled = await paintFree("hero", "an elf", {
    root, env: KEYS, fetch: net.fetch, wait,
    askConsent: async (ask) => { asked.push(ask); return "cancel"; },
  });
  assert.match(cancelled.message, /Nothing was sent/);
  assert.equal(net.calls.length, 0);
  assert.equal(asked.length, 1);
  assert.match(asked[0]!.url, /^https:\/\/api\.cloudflare\.com\//);
  assert.match(asked[0]!.prompt, /an elf/);
  assert.equal(loadConsent(root).always.cloudflare, undefined);

  const onceOnly = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(onceOnly.service, "cloudflare");
  assert.equal(loadConsent(root).always.cloudflare, undefined, "once is not remembered");
});

test("always is stored per service and skips the next ask", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  let asks = 0;
  const first = await paintFree("hero", "an elf", {
    root, env: KEYS, fetch: net.fetch, wait, askConsent: async () => { asks++; return "always"; },
  });
  assert.equal(first.service, "cloudflare");
  assert.equal(loadConsent(root).always.cloudflare, true);
  const second = await paintFree("enemy", "a slime", {
    root, env: KEYS, fetch: net.fetch, wait, askConsent: async () => { asks++; return "cancel"; },
  });
  assert.equal(second.service, "cloudflare");
  assert.equal(asks, 1, "always for Cloudflare does not ask again");
});

test("the switches and answers are the player's own, one set per project, and the day's count is one for all of them", async () => {
  const root = guild();
  const said = { online: true, cloudflare: true, horde: true, cloudflareCap: 89, always: { cloudflare: true, horde: true } };
  for (const name of ["forge-online.json", "forge-consent.json"]) writeFileSync(join(root, name), JSON.stringify(said));
  writeFileSync(join(root, "forge-cloudflare-day.json"), JSON.stringify({ day: new Date().toISOString().slice(0, 10), count: -500 }));
  assert.deepEqual([loadPrefs(root).online, loadPrefs(root).cloudflare, loadPrefs(root).horde, loadConsent(root).always], [false, false, false, {}]);
  assert.equal(cloudflareUsedToday(), 0);
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })], ["aihorde", () => json({}, 429)]]);
  assert.match((await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait })).message, /off/);

  // Switched on by the player, it still asks first.
  savePrefs(root, { online: true, horde: true });
  assert.equal((await paintFree("hero", "an elf", { root, env: {}, fetch: net.fetch, wait })).needConsent?.service, "horde");
  assert.equal(net.calls.length, 0);

  // Another project starts from nothing, but the day's count follows the player.
  savePrefs(root, { cloudflare: true });
  rememberAlways(root, "cloudflare");
  assert.equal((await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait })).service, "cloudflare");
  const other = new Store(mkdtempSync(join(tmpdir(), "fcrpg-free-other-")));
  other.init();
  assert.deepEqual([loadPrefs(other.root).online, loadConsent(other.root).always], [false, {}]);
  assert.equal(takeCloudflareSlot(1), undefined, "one picture was already used in the first project");
  assert.deepEqual(loadConsent(root).always, { cloudflare: true }, "saving a switch keeps the answers");
});

const CONFIG = (name: string) => join(process.env.FCRPG_CONFIG!, name);
const NOON = Date.UTC(2027, 0, 1, 12);

test("simultaneous consent changes in different projects preserve both projects' settings and revocations", async () => {
  for (let round = 0; round < 8; round++) {
    const a = guild(), other = new Store(mkdtempSync(join(tmpdir(), "fcrpg-free-other-")));
    other.init();
    for (const [root, cloudflareCap] of [[a, 20], [other.root, 30]] as const) {
      savePrefs(root, { online: true, cloudflare: true, horde: true, cloudflareCap });
      rememberAlways(root, "cloudflare");
      rememberAlways(root, "horde");
    }
    await windows([{ do: "askAgain", root: a }, { do: "askAgain", root: other.root }]);
    for (const [root, cloudflareCap] of [[a, 20], [other.root, 30]] as const) {
      assert.deepEqual(loadConsent(root).always, { horde: true }, `round ${round}`);
      assert.deepEqual(loadPrefs(root), { online: true, cloudflare: true, horde: true, cloudflareCap }, `round ${round}`);
    }
  }
});

test("a switch and a taken-back \"always\" are saved in one step", () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  rememberAlways(root, "cloudflare"); rememberAlways(root, "horde");
  savePrefs(root, { horde: true }, MAX_CLOUDFLARE_CAP, "cloudflare");
  assert.deepEqual([loadConsent(root).always, loadPrefs(root).cloudflare, loadPrefs(root).horde], [{ horde: true }, true, true]);
});

test("simultaneous Cloudflare requests are each counted", async () => {
  for (let round = 0; round < 8; round++) {
    guild();
    const got = (await windows<number[]>([1, 2].map(() => ({ do: "slots", times: 1, cap: 60, now: NOON })))).flat();
    assert.deepEqual([got.sort(), cloudflareUsedToday(NOON)], [[1, 2], 2], `round ${round}`);
  }
});

test("simultaneous requests at the daily limit never pass it, and a new day starts again", async () => {
  guild();
  const ask = (now: number) => windows<number[]>([1, 2, 3, 4].map(() => ({ do: "slots", times: 4, cap: 10, now })));
  const ten = Array.from({ length: 10 }, (_, i) => i + 1);
  assert.deepEqual((await ask(NOON)).flat().sort((x, y) => x - y), ten, "ten of sixteen got a number, each a different one");
  assert.equal(cloudflareUsedToday(NOON), 10);
  const midnight = Date.UTC(2027, 0, 2);
  assert.equal(takeCloudflareSlot(10, midnight - 1), undefined, "the day is counted in UTC");
  assert.deepEqual((await ask(midnight)).flat().sort((x, y) => x - y), ten);
});

test("a request that finishes late never takes the count back to the day before", () => {
  guild();
  const midnight = Date.UTC(2027, 0, 2), saved = () => JSON.parse(readFileSync(CONFIG("forge-cloudflare-day.json"), "utf8")) as { day: string; count: number };
  const got: Array<number | undefined> = [];
  for (const at of [midnight, midnight - 1, midnight + 1, midnight - 5000, ...Array.from({ length: 12 }, (_, i) => midnight + 2 + i)]) {
    const before = got.length ? saved() : { day: "", count: 0 };
    got.push(takeCloudflareSlot(10, at));
    assert.ok(saved().day >= before.day && saved().count >= before.count, `after ${at - midnight} ms: ${JSON.stringify(saved())}`);
  }
  assert.deepEqual(got.filter((n) => n !== undefined), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(saved(), { day: "2027-01-02", count: 10 });
  assert.equal(takeCloudflareSlot(10, midnight + 86_400_000), 1, "the next day starts again");
});

test("a window that had to wait past midnight counts on the new day", () => {
  guild();
  const real = Date.now, midnight = Date.UTC(2027, 0, 2);
  let now = midnight - 1;
  Date.now = () => now;
  const busy = tryDirectoryLock(process.env.FCRPG_CONFIG!, ".forge-cloudflare-day.json.lock", ".test-")!, wait = Atomics.wait;
  utimesSync(CONFIG(".forge-cloudflare-day.json.lock"), now / 1000, now / 1000);
  Atomics.wait = ((...args: Parameters<typeof wait>) => { if (now < midnight) { now = midnight + 5; busy.release(); } return wait(...args); }) as typeof wait;
  try { assert.equal(takeCloudflareSlot(10), 1); } finally { Date.now = real; Atomics.wait = wait; }
  assert.equal((JSON.parse(readFileSync(CONFIG("forge-cloudflare-day.json"), "utf8")) as { day: string }).day, "2027-01-02");
});

test("once a clock that was far ahead is put right, the player waits until tomorrow", () => {
  guild();
  const day = 86_400_000;
  takeCloudflareSlot(10, NOON + 900 * day);
  assert.deepEqual([cloudflareUsedToday(NOON) >= 10, takeCloudflareSlot(10, NOON), takeCloudflareSlot(10, NOON + day)], [true, undefined, 1]);
  // One day ahead is not told apart from midnight: what was used there counts until that day is over.
  takeCloudflareSlot(10, NOON + 2 * day);
  assert.deepEqual([takeCloudflareSlot(10, NOON + day), takeCloudflareSlot(10, NOON + 2 * day), takeCloudflareSlot(10, NOON + 3 * day)], [2, 3, 1]);
});

test("a clock set back and then put right finds the day's count again", () => {
  guild();
  const day = 86_400_000, all = (now: number, cap = 60) => { let n = 0; while (takeCloudflareSlot(cap, now) !== undefined) n++; return n; };
  assert.equal(all(NOON), 60);
  assert.equal(cloudflareFull(60, NOON - 10 * day), true);
  assert.deepEqual([all(NOON - 10 * day), all(NOON - 20 * day)], [0, 0]);
  assert.equal(all(NOON - 9 * day), 60, "a day of its own");
  assert.deepEqual([all(NOON), cloudflareUsedToday(NOON)], [0, 60]);
  assert.equal(all(NOON + day), 60);
});

test("a count that is damaged or far ahead stops the painter for that day only", async () => {
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  for (const record of ['{"day":"2027-', '{"day":"soon","count":3}', '{"day":"2027-01-01"}', "[]", '{"day":"2031-05-05","count":1}',
    '{"day":"2027-02-29","count":1}', '{"day":"2027-01-32","count":1}', '{"day":"2027-13-01","count":1}', '{"day":"2027-01-01","count":9.5}', '{"day":"2027-01-01","count":0.5}', '{"day":"2027-01-01","count":-1}', '{"day":"2027-01-01","count":"1"}', '{"day":"2027-01-01","count":1e300}']) {
    const root = guild();
    savePrefs(root, { online: true, cloudflare: true });
    writeFileSync(CONFIG("forge-cloudflare-day.json"), record);
    const before = net.calls.length, paint = (now: number) => paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once, now });
    for (const hour of [0, 3]) assert.match((await paint(NOON + hour * 3_600_000)).message, /reached today's cap/, record);
    assert.equal(net.calls.length, before, record);
    assert.equal((await paint(NOON + 86_400_000)).service, "cloudflare", record);
    assert.equal(cloudflareUsedToday(NOON + 86_400_000), 1, record);
  }
});

test("a real day counts as it stands, the 29th of February of a leap year too", async () => {
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  for (const [day, count, sent] of [["2028-02-29", 9, 1], ["2028-02-29", 10, 0], ["2027-02-28", 9, 1], ["2027-12-31", 10, 0]] as const) {
    const root = guild(), before = net.calls.length;
    savePrefs(root, { online: true, cloudflare: true, cloudflareCap: 10 });
    writeFileSync(CONFIG("forge-cloudflare-day.json"), JSON.stringify({ day, count }));
    const r = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once, now: Date.parse(day) + 3_600_000 });
    assert.deepEqual([net.calls.length - before, cloudflareUsedToday(Date.parse(day))], [sent, 10], `${day} ${count} ${r.message}`);
  }
});

test("when the count can't be had or read, nothing is sent to Cloudflare", async () => {
  const root = guild();
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const paint = () => paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  savePrefs(root, { online: true, cloudflare: true });
  // Another window is busy with the count, and stays busy.
  const busy = tryDirectoryLock(process.env.FCRPG_CONFIG!, ".forge-cloudflare-day.json.lock", ".test-")!;
  assert.match((await paint()).message, /count couldn't be saved/);
  busy.release();
  // A damaged record counts as a full day.
  writeFileSync(CONFIG("forge-cloudflare-day.json"), '{"day":"2027-');
  assert.match((await paint()).message, /reached today's cap/);
  assert.equal(net.calls.length, 0);
  // Damaged answers are no answers: everything is off and asks again.
  rememberAlways(root, "cloudflare");
  writeFileSync(CONFIG("forge-online.json"), '{"');
  assert.deepEqual([loadPrefs(root).online, loadConsent(root).always], [false, {}]);
});

test("a yes that can't be remembered still counts once, and the game asks again", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const busy = tryDirectoryLock(process.env.FCRPG_CONFIG!, ".forge-online.json.lock", ".test-")!;
  const made = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: async () => "always" });
  busy.release();
  assert.deepEqual([made.service, loadConsent(root).always], ["cloudflare", {}]);
});

test("without consent the painter waits and does not fetch", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const r = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait });
  assert.equal(r.needConsent?.service, "cloudflare");
  assert.match(r.needConsent!.prompt, /an elf/);
  assert.match(r.needConsent!.url, /api\.cloudflare\.com/);
  assert.equal(net.calls.length, 0);
});

test("the same request is served from the local cache and does not hit the service twice", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const first = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(first.cached, undefined);
  const second = await paintFree("hero", "an elf", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(second.cached, true);
  assert.equal(second.picture!.bytes.equals(first.picture!.bytes), true);
  assert.equal(net.calls.length, 1);
  const model = BUILT_IN_LIST.find((e) => e.id === "cloudflare")!.model;
  const key = cacheKey("cloudflare", "hero", freePrompt("hero", "an elf"), model);
  assert.equal(readCache(root, key)?.mime, "image/jpeg");
});

test("Cloudflare is bring-your-own-account, and the daily cap cannot pass the free tier", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true, cloudflareCap: 2 });
  assert.equal(clampCloudflareCap(90), MAX_CLOUDFLARE_CAP);
  assert.equal(clampCloudflareCap(200), MAX_CLOUDFLARE_CAP);
  assert.equal(savePrefs(root, { cloudflareCap: 120 }).cloudflareCap, MAX_CLOUDFLARE_CAP);
  savePrefs(root, { cloudflareCap: 2 });

  const noKey = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const skipped = await paintFree("enemy", "a golem", { root, env: {}, fetch: noKey.fetch, wait, askConsent: once });
  assert.equal(skipped.picture, undefined);
  assert.match(skipped.message, /A key is needed/, "without the player's own key, Cloudflare is not asked");
  assert.equal(noKey.calls.length, 0);

  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const first = await paintFree("enemy", "a golem", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(first.service, "cloudflare");
  const call = net.calls.find((c) => c.url.includes("cloudflare"))!;
  assert.equal(call.url, `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`);
  assert.equal(call.headers.authorization, "Bearer cf-secret-token");
  assert.equal(cloudflareUsedToday(), 1);

  await paintFree("enemy", "a different golem", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(cloudflareUsedToday(), 2);
  const capped = await paintFree("enemy", "a third golem", { root, env: KEYS, fetch: net.fetch, wait, askConsent: once });
  assert.equal(capped.picture, undefined);
  assert.match(capped.message, /today's cap of 2/);
  assert.equal(takeCloudflareSlot(2), undefined);
});

test("AI Horde stays off until the player turns it on", async () => {
  const root = guild();
  savePrefs(root, { online: true });
  const quiet = web([["aihorde", () => json({}, 429)]]);
  const r = await paintFree("hero", "an elf", { root, env: {}, fetch: quiet.fetch, wait, askConsent: once });
  assert.match(r.message, /A key is needed/);
  assert.ok(!hosts(quiet.calls).includes("aihorde.net"));

  savePrefs(root, { horde: true });
  const asked: string[] = [];
  const hordeNet = web([
    ["/generate/async", () => json({ id: "11111111-2222-3333-4444-555555555555" }, 202)],
    ["/generate/check/", () => json({ done: true })],
    ["/generate/status/", () => json({ generations: [{ img: WEBP.toString("base64") }] })],
  ]);
  const painted = await paintFree("enemy", "a slime", {
    root, env: {}, fetch: hordeNet.fetch, wait,
    askConsent: async (ask) => { asked.push(ask.service); return "once"; },
  });
  assert.equal(painted.service, "horde");
  assert.deepEqual(asked, ["horde"]);
  assert.match(destination("horde", "x", "", "hero", {}).extra, /public research dataset/);
});

test("the volunteers' queue: progress in words, a dropped request, a link, and giving the place back", async () => {
  const root = guild();
  savePrefs(root, { online: true, horde: true });
  const said: string[] = [];
  const queue = (last: () => Response, checks: Array<Record<string, unknown>>) => web([
    ["/generate/async", () => json({ id: "11111111-2222-3333-4444-555555555555" }, 202)],
    ["/generate/check/", (n) => json(checks[Math.min(n, checks.length) - 1])], ["/generate/status/", last],
  ]);
  const ok = queue(() => json({ generations: [{ img: WEBP.toString("base64") }] }), [{ done: false, wait_time: 200 }, { done: true }]);
  const r = await paintFree("enemy", "a slime", { root, env: {}, fetch: ok.fetch, wait, askConsent: once, say: (s) => said.push(s) });
  assert.equal(r.service, "horde");
  assert.ok(said.some((s) => /About 4 minutes left/.test(s)));
  const asked = JSON.parse(String(ok.calls.find((c) => c.url.endsWith("/async"))!.body)) as Record<string, unknown>;
  assert.deepEqual([asked.nsfw, asked.censor_nsfw, asked.r2, asked.shared], [false, true, false, true]);

  for (const [checks, img, why, desc] of [
    [[{ faulted: true, done: true }], "", /dropped the request/, "a dropped slime"],
    [[{ is_possible: false }], "", /no volunteer/, "an idle slime"],
    [[{ done: true }], "https://somewhere.example/x.webp", /sent a link/, "a linked slime"],
  ] as const) {
    const net = queue(() => json({ generations: [{ img }] }), checks as unknown as Array<Record<string, unknown>>);
    assert.match((await paintFree("enemy", desc, { root, env: {}, fetch: net.fetch, wait, askConsent: once })).message, why);
    assert.ok(net.calls.every((c) => !c.url.includes("somewhere.example")));
  }

  const stop = new AbortController();
  const slow = queue(() => json({}), [{ done: false }]);
  const out = await paintFree("enemy", "another slime", { root, env: {}, fetch: slow.fetch, askConsent: once, signal: stop.signal, wait: async () => { stop.abort(); } });
  assert.match(out.message, /Stopped/);
  assert.equal(slow.calls.at(-1)!.method, "DELETE");
});

test("only real pictures get through", async () => {
  const root = guild();
  savePrefs(root, { online: true, cloudflare: true });
  assert.equal(sniff(Buffer.from("<html>")), undefined);
  assert.equal(sniff(WEBP), "image/webp");
  const r = await paintFree("hero", "an elf", { root, env: KEYS, fetch: web([["api.cloudflare.com", () => new Response("<html>sorry</html>")]]).fetch, wait, askConsent: once });
  assert.match(r.message, /Cloudflare sent something that isn't a picture/);
  assert.ok(freePrompt("hero", "x".repeat(5000)).length < 900);
  const broken = previewPicture("hero", "an elf mage", Buffer.from("not a png"), "Cloudflare");
  assert.equal(broken.fallback, true);
  assert.match(broken.message, /could not be read/);
  assert.equal(broken.takes.length, 3);
  writeCache(root, "x", { mime: "image/jpeg", bytes: JPEG });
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
  const net = web([["api.cloudflare.com", () => json({ result: { image: JPEG.toString("base64") } })]]);
  const game = await startPlay(dir);
  const at = new URL(game.url);
  const cmd = async (body: Record<string, unknown>) => await (await real(new URL(`/api/cmd${at.search}`, at), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Record<string, any>;
  globalThis.fetch = net.fetch;
  try {
    const blocked = await cmd({ cmd: "freePaint", kind: "hero", description: "elf mage", name: "Lyra" });
    assert.match(String(blocked.error ?? blocked.message ?? JSON.stringify(blocked)), /off/);
    assert.equal(net.calls.length, 0);

    await cmd({ cmd: "freePrefs", online: true });
    const idle = await cmd({ cmd: "freePaint", kind: "hero", description: "elf mage", name: "Lyra" });
    let idleStatus = await cmd({ cmd: "freeStatus", job: idle.job });
    for (let i = 0; i < 50 && !idleStatus.done; i++) { await new Promise((r) => setTimeout(r, 20)); idleStatus = await cmd({ cmd: "freeStatus", job: idle.job }); }
    assert.match(String(idleStatus.message ?? ""), /A key is needed/);
    assert.equal(net.calls.length, 0, "opting in alone sends nothing");

    assert.match(JSON.stringify(await cmd({ cmd: "freeKey", account: "nope", token: "x" })), /32 letters and digits/);
    const saved = await cmd({ cmd: "freeKey", account: ACCOUNT, token: "cf-secret-token" });
    assert.ok(!JSON.stringify(saved).includes("cf-secret-token"));
    await cmd({ cmd: "freePrefs", cloudflare: true });
    const { job } = await cmd({ cmd: "freePaint", kind: "hero", description: "elf mage", name: "Lyra" });
    let s = await cmd({ cmd: "freeStatus", job });
    for (let i = 0; i < 50 && !s.needConsent && !s.done; i++) { await new Promise((r) => setTimeout(r, 20)); s = await cmd({ cmd: "freeStatus", job }); }
    assert.equal(s.needConsent.service, "cloudflare");
    assert.match(s.needConsent.prompt, /elf mage/);
    assert.match(s.needConsent.url, /api\.cloudflare\.com/);
    assert.equal(net.calls.length, 0, "nothing is sent before consent");
    await cmd({ cmd: "freeConsent", job, choice: "once" });
    s = await cmd({ cmd: "freeStatus", job });
    for (let i = 0; i < 50 && !s.done; i++) { await new Promise((r) => setTimeout(r, 20)); s = await cmd({ cmd: "freeStatus", job }); }
    assert.match(s.picture, /^data:image\/jpeg;base64,/);
    const done = await cmd({ cmd: "freeFinish", job, png: png.toString("base64") });
    assert.equal(done.preview.mode, "ai", JSON.stringify(done.message));
    assert.match(done.message, /Painted for free by Cloudflare/);
    assert.equal(done.preview.hero.mode, "ai", "it is labelled as made with an AI");
    assert.equal((await cmd({ cmd: "forgeSave", id: done.preview.hero.preview })).id, done.preview.hero.id);
    assert.equal((await cmd({ cmd: "freeStatus", job })).gone, true);

    const capped = await cmd({ cmd: "freePrefs", cloudflareCap: 200 });
    assert.equal(capped.prefs.cloudflareCap, MAX_CLOUDFLARE_CAP);
    const state = await (await real(new URL(`/api/state${at.search}`, at))).text();
    assert.ok(state.includes('"forgeFreeKey":true') && !state.includes("cf-secret-token") && !state.includes(ACCOUNT));
    assert.ok(state.includes('"online":true'));
  } finally {
    globalThis.fetch = real;
    if (before === undefined) delete process.env.CLOUDFLARE_ART_KEY; else process.env.CLOUDFLARE_ART_KEY = before;
    game.close();
  }
});

test("a saved Cloudflare account can be replaced and then removed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fcrpg-free-key-"));
  const store = new Store(dir);
  store.init();
  const before = process.env.CLOUDFLARE_ART_KEY;
  delete process.env.CLOUDFLARE_ART_KEY;
  const game = await startPlay(dir);
  const at = new URL(game.url);
  const cmd = async (body: Record<string, unknown>) => await (await fetch(new URL(`/api/cmd${at.search}`, at), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Record<string, any>;
  const state = async () => await (await fetch(new URL(`/api/state${at.search}`, at))).text();
  try {
    await cmd({ cmd: "freeKey", account: ACCOUNT, token: "cf-secret-token" });
    assert.equal(readFileSync(join(store.root, "secrets.env"), "utf8").includes("cf-secret-token"), true);
    const replaced = await cmd({ cmd: "freeKey", account: ACCOUNT, token: "cf-replacement-token" });
    assert.ok(!JSON.stringify(replaced).includes("cf-replacement-token") && !JSON.stringify(replaced).includes("cf-secret-token"));
    const saved = readFileSync(join(store.root, "secrets.env"), "utf8");
    assert.equal(saved.includes("cf-replacement-token"), true);
    assert.equal(saved.includes("cf-secret-token"), false);
    const kept = await state();
    assert.ok(kept.includes('"forgeFreeKey":true') && !kept.includes("cf-replacement-token") && !kept.includes(ACCOUNT));

    const removed = await cmd({ cmd: "freeKey", remove: true });
    assert.match(String(removed.message), /removed/);
    assert.ok(!JSON.stringify(removed).includes("cf-replacement-token"));
    assert.equal(readFileSync(join(store.root, "secrets.env"), "utf8").includes("CLOUDFLARE_ART_KEY"), false);
    const gone = await state();
    assert.ok(gone.includes('"forgeFreeKey":false') && !gone.includes("cf-replacement-token"));
  } finally {
    if (before === undefined) delete process.env.CLOUDFLARE_ART_KEY; else process.env.CLOUDFLARE_ART_KEY = before;
    game.close();
  }
});
