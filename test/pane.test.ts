import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { AskBook } from "../src/asks.ts";
import { claudeDir, feedDir, follow, lookOf, paneDir, paneInstalled, paneState, setPane, startPaneFeed, type Live, type PaneState } from "../src/pane.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";

const hero = (id: string, name: string, more: Record<string, unknown> = {}) => ({ id, name, adapter: "anthropic-api" as const, job: "fighter" as const, tier: 1 as const, level: 2, xp: 0, totalXp: 0,
  records: {}, status: [], recruitedAt: "", adapterConfig: { baseUrl: "https://secret.example", apiKey: "sk-secret" }, ...more });

function guild(): Store {
  const store = new Store(mkdtempSync(join(tmpdir(), "sp-pane-")));
  store.init();
  const w = store.load();
  w.party.push(hero("aria", "Aria"), hero("rook", "Rook"));
  w.enemies.push({ id: "q1", name: "Login crashes", kind: "goblin", level: 1, description: "PRIVATE REQUEST", request: "PRIVATE REQUEST", status: "lurking", budget: {}, approved: false,
    criteria: [{ id: "c1", description: "PRIVATE CONDITION", met: false, check: "npm run private-check" }] });
  store.save(w);
  return store;
}
const feeds = (): string[] => existsSync(feedDir()) ? readdirSync(feedDir()) : [];

test("the pane's file says who needs the player, and holds no keys, prompts, commands or file names", () => {
  const store = guild();
  new AskBook(store.chronicleDir).create({ hero: "rook", tool: "Bash", move: "STRIKE", target: "curl https://private.example/x", need: "network", reason: "PRIVATE REASON" });
  const live: Live = { name: "Login crashes", hp: 1, max: 3, party: ["aria", "rook"], acting: ["aria"], at: 0 };
  const s = paneState(store, live);
  assert.equal(s.needsTitle, "2 things need you");
  assert.deepEqual(s.needs, ["Rook asks to use the internet", "Approve: Login crashes"]);
  assert.deepEqual(s.heroes.map((h) => [h.name, h.doing]), [["Rook", "asks you"], ["Aria", "fighting"]], "the hero who has stopped comes first");
  assert.ok(s.heroes[0].art!.paths.length > 3, "heroes bring their sprite");
  assert.doesNotMatch(JSON.stringify(s), /secret|private|npm run|anthropic/i);
});

test("the pane shows MP after a refill, the same as the game", () => {
  const store = guild();
  const w = store.load();
  w.party[0]!.mp = { current: 0, max: 10, refillHours: 1, lastRefill: new Date(Date.now() - 2 * 3_600_000).toISOString() };
  store.save(w);
  assert.deepEqual(paneState(store, null).heroes.find((h) => h.name === "Aria")!.mp, [10, 10]);
});

test("the pane speaks the player's language", () => {
  const store = guild();
  const w = store.load(); w.settings!.language = "ja"; store.save(w);
  assert.deepEqual(paneState(store, null).needs, ["承認する：Login crashes"]);
});

test("the battle is followed from the events", () => {
  const ev = (e: Record<string, unknown>) => ({ at: "2026-12-27T00:00:00Z", ...e });
  let l = follow(null, ev({ type: "turn", hero: "aria" }));
  assert.equal(l, null, "a turn whose battle isn't known shows nothing");
  l = follow(l, ev({ type: "battle_start", quest: { name: "Q", hp: 3, maxHp: 3 }, party: ["aria", "rook"] }));
  l = follow(l, ev({ type: "turn", hero: "aria" }));
  l = follow(l, ev({ type: "progress", hero: "aria", hp: 1, maxHp: 3 }));
  assert.deepEqual([l!.acting, l!.hp], [["aria"], 1]);
  assert.deepEqual(follow(l, ev({ type: "turn_end", hero: "aria" }))!.acting, []);
  assert.equal(follow(l, ev({ type: "battle_end" })), null);
});

test("adding the pane touches only its own folder, and never one the game didn't make", () => {
  rmSync(claudeDir(), { recursive: true, force: true });
  assert.throws(() => setPane(true), /hasn't been opened/);
  mkdirSync(claudeDir(), { recursive: true });
  setPane(true);
  assert.equal(paneInstalled(), true);
  assert.deepEqual(readdirSync(claudeDir()), ["skills"]);
  assert.equal(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), readFileSync(new URL("../claude-pane/hooks/register.js", import.meta.url), "utf8"));
  setPane(false);
  assert.equal(existsSync(paneDir()), false);

  mkdirSync(paneDir(), { recursive: true });
  writeFileSync(join(paneDir(), "mine.txt"), "the player's own");
  assert.throws(() => setPane(true), /didn't make/);
  setPane(false);
  assert.ok(existsSync(join(paneDir(), "mine.txt")), "someone else's folder stays");
  rmSync(paneDir(), { recursive: true });
});

test("a link in place of the pane's folder is left alone", () => {
  mkdirSync(join(claudeDir(), "skills"), { recursive: true });
  const elsewhere = mkdtempSync(join(tmpdir(), "sp-elsewhere-"));
  writeFileSync(join(elsewhere, "feed.json"), JSON.stringify({ madeBy: "fantasy-code-rpg" }));
  // A directory junction needs no special symlink privileges on Windows.
  const windows = process.platform === "win32";
  symlinkSync(elsewhere, paneDir(), windows ? "junction" : "dir");
  assert.throws(() => setPane(true), /didn't make/);
  setPane(false);
  assert.deepEqual(readdirSync(elsewhere), ["feed.json"]);
  assert.ok(existsSync(paneDir()), "the link is still there");
  if (windows) rmdirSync(paneDir());
  else rmSync(paneDir());
});

test("the game writes for the pane only when it's installed, never its key, and tidies up", async () => {
  const store = guild();
  const quiet = startPaneFeed(store, () => null);
  assert.deepEqual(feeds(), []);
  quiet.stop();

  mkdirSync(feedDir(), { recursive: true });
  const left = join(feedDir(), "1-old.json");
  writeFileSync(left, "{}"); utimesSync(left, 1, 1);
  const server = await startPlay(join(store.root, ".."), 0);
  try {
    const token = new URL(server.url).searchParams.get("t")!, base = server.url.split("?")[0];
    assert.equal(existsSync(left), false, "a file from a game that was closed abruptly goes");
    const cmd = (on: boolean, key = token) => fetch(`${base}api/cmd`, { method: "POST", headers: { "x-fcrpg-token": key }, body: JSON.stringify({ cmd: "pane", on }) });
    assert.equal((await cmd(true, "wrong")).status, 403);
    assert.equal(paneInstalled(), false);
    await cmd(true);
    assert.equal(feeds().length, 1);
    const file = join(feedDir(), feeds()[0]), text = readFileSync(file, "utf8");
    assert.equal(text.includes(token), false);
    assert.equal(text.includes(new URL(server.url).port), false, "not even where the game listens");
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o077, 0, "only the player can read it");
    await cmd(false);
    assert.deepEqual(feeds(), []);
    await cmd(true);
  } finally { server.close(); }
  assert.deepEqual(feeds(), [], "closing the game takes its file away");
  setPane(false);
});

test("a newer game brings an installed pane up to date", () => {
  setPane(true);
  writeFileSync(join(paneDir(), "hooks", "register.js"), "// an older pane");
  startPaneFeed(guild(), () => null).stop();
  assert.match(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), /export function register/);
  setPane(false);
});

test("the pane's heroes wear the same looks as in the browser", () => {
  const ui = readFileSync(new URL("../src/web/ui.js", import.meta.url), "utf8");
  const src = ui.slice(ui.indexOf("var RACES ="), ui.indexOf("G.paint = "));
  const G: { look?: (c: unknown) => unknown } = {};
  vm.runInNewContext(src, { G, Math });
  for (const c of [{ id: "aria" }, { id: "rook", look: { race: "fae" } }, { id: "z9", look: { race: "demonkin", build: "masculine" } }, { id: "カイ" }] as Array<Parameters<typeof lookOf>[0]>) {
    assert.deepEqual({ ...lookOf(c) }, { ...(G.look!(c) as object) });
  }
});

// ---------- The pane itself, with a stand-in for Claude Code ----------

type Hook = (api: unknown, e: Record<string, unknown>, next: (e: unknown) => unknown) => Promise<unknown>;
interface Node { type: string; props: Record<string, unknown>; children: unknown[] }

/** `claude plugin validate` and a real session were tried by hand; this keeps the pane's own logic honest without Claude Code. */
async function pane(files: Record<string, { text: string; age?: number }>, saved: Record<string, unknown> = {}) {
  const where = "../claude-pane/hooks/register.js";
  const mod = await import(`${where}?${Math.random()}`) as { register(on: unknown): void };
  const hooks = new Map<string, Hook>();
  const calls: string[] = [];
  let timer: (() => Promise<void>) | undefined;
  const call = <T>(name: string, fn: (...a: never[]) => T) => (...a: never[]): T => { calls.push(name); return fn(...a); };
  const api = {
    plugin: { root: "/plugin" },
    clock: { every: call("clock.every", (_ms: number, f: () => Promise<void>) => { timer = f; }), now: async () => 1_000_000 },
    fs: {
      read: async (p: string) => { if (p === "/plugin/feed.json") return JSON.stringify({ feed: "/feed" }); const f = files[p.replace("/feed/", "")]; if (!f) throw new Error("ENOENT"); return f.text; },
      list: async () => Object.entries(files).map(([name, f]) => ({ name, kind: "file", mtimeMs: 1_000_000 - (f.age ?? 0) })),
    },
    store: { get: async (k: string) => saved[k], set: async (k: string, v: unknown) => { saved[k] = v; } },
    command: { register: async () => undefined },
    ui: {
      open: call("ui.open", async () => ({ isPlaced: true })), close: call("ui.close", async () => undefined), invalidate: call("ui.invalidate", () => undefined),
      resolve: () => Object.fromEntries(["Box", "Text", "Svg"].map((type) => [type, ({ children = [], ...props }: Record<string, unknown>) => ({ type, props, children })])),
    },
  };
  mod.register((name: string, a: unknown, b?: Hook) => { hooks.set(name, b ?? a as Hook); });
  const fire = (name: string, e: Record<string, unknown> = {}) => hooks.get(name)!(api, e, async (x) => x);
  const draw = async (surface = "terminal") => await fire("ui.render", { requestId: "fcrpg-guild", surface, props: { bodyColumns: 48 } }) as Node;
  const words = (n: unknown): string => typeof n === "string" ? n : ((n as Node).children ?? []).map(words).join("\n");
  const all = (n: unknown, type: string): Node[] => typeof n === "string" ? [] : [...((n as Node).type === type ? [n as Node] : []), ...((n as Node).children ?? []).flatMap((c) => all(c, type))];
  return { fire, draw, words, all, calls, saved, tick: () => timer!() };
}
const state = (more: Partial<PaneState> = {}): string => JSON.stringify({ v: 1, lang: "en", guild: "shop", needsTitle: "Nothing needs you.", needs: [], battle: null, note: "",
  heroes: [{ name: "Aria", rank: "Lv 2 · Squire", doing: "ready", tone: "ok", mp: [3, 10], art: { w: 2, h: 1, paths: [["#112233", "M0 0h2v1h-2z"]] } }], ...more });

test("/guild opens the pane, shows the guild, and closes it again", async () => {
  const p = await pane({ "1.json": { text: state({ battle: { name: "Login crashes", hp: 1, max: 3 }, needsTitle: "1 thing needs you", needs: ["Rook asks to use the internet"] }) } });
  await p.fire("session.start", { isInteractive: true });
  assert.equal(p.calls.includes("ui.open"), false, "it never opens before the player has asked for it once");
  await p.fire("command.run");
  const seen = p.words(await p.draw());
  for (const w of ["Login crashes", "1/3", "Rook asks to use the internet", "Aria", "Lv 2 · Squire", "3/10"]) assert.ok(seen.includes(w), w);
  assert.equal(p.saved.open, true);
  await p.fire("command.run");
  assert.ok(p.calls.includes("ui.close"));
  assert.equal(p.saved.open, false);
});

test("with the game closed the pane says so, and redraws only when something changed", async () => {
  const files: Record<string, { text: string; age?: number }> = { "1.json": { text: state(), age: 60_000 } };
  const p = await pane(files);
  await p.fire("session.start", { isInteractive: true });
  await p.fire("command.run");
  assert.match(p.words(await p.draw()), /isn’t running/);
  await p.tick();
  assert.equal(p.calls.includes("ui.invalidate"), false);
  files["1.json"].age = 0;
  await p.tick();
  assert.equal(p.calls.filter((c) => c === "ui.invalidate").length, 1);
  assert.match(p.words(await p.draw()), /Aria/);
});

test("the desktop app attaches after the start; a hero's own run gets nothing at all", async () => {
  const run = await pane({}, { open: true });
  await run.fire("session.start", { isInteractive: false });
  assert.deepEqual(run.calls, []);
  await run.fire("session.attach", { surface: "desktop" });
  await run.fire("session.attach", { surface: "desktop" });
  assert.deepEqual(run.calls, ["clock.every", "ui.open"], "a pane left open comes back, once");
  await run.fire("ui.close", { origin: { kind: "person" } });
  assert.equal(run.saved.open, false, "closed with its own X stays closed");
});

test("sprites show where they can be drawn, and only numbers and colours get in", async () => {
  const bad = { w: 2, h: 1, paths: [["#112233", "M0 0h2v1h-2z"], ["#112233", "M0 0\"/><script>x</script>"], ["red\" onload=\"x", "M0 0h1"]] };
  const heroes = JSON.parse(state()).heroes as PaneState["heroes"];
  const p = await pane({ "1.json": { text: state({ heroes: [{ ...heroes[0], name: "A\u001b[31mria", art: bad as never }] }) } });
  await p.fire("session.start", { isInteractive: true });
  await p.fire("command.run");
  assert.equal(p.all(await p.draw("terminal"), "Svg").length, 0);
  const [svg] = p.all(await p.draw("desktop"), "Svg");
  assert.equal(String(svg.props.source).match(/<path/g)!.length, 1);
  assert.doesNotMatch(String(svg.props.source), /script|onload/);
  assert.doesNotMatch(p.words(await p.draw("desktop")), /\u001b/);
});
