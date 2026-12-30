import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { AskBook } from "../src/asks.ts";
import { claudeDir, feedDir, follow, lookOf, paneDir, paneInstalled, paneState, setPane, startPaneFeed, type Live, type PaneState } from "../src/pane.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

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

test("adding the pane touches only its own folder, and never one the game didn't make", async (t) => {
  testEnv(t, "CLAUDE_CONFIG_DIR", join(mkdtempSync(join(tmpdir(), "sp-first-")), "claude"));
  await assert.rejects(setPane(true), /hasn't been opened/);
  mkdirSync(claudeDir(), { recursive: true });
  await setPane(true);
  assert.equal(paneInstalled(), true);
  assert.deepEqual(readdirSync(claudeDir()), ["skills"]);
  assert.equal(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), readFileSync(new URL("../claude-pane/hooks/register.js", import.meta.url), "utf8"));
  await setPane(false);
  assert.equal(existsSync(paneDir()), false);

  mkdirSync(paneDir(), { recursive: true });
  writeFileSync(join(paneDir(), "mine.txt"), "the player's own");
  await assert.rejects(setPane(true), /didn't make/);
  await setPane(false);
  assert.ok(existsSync(join(paneDir(), "mine.txt")), "someone else's folder stays");
  await rm(paneDir(), { recursive: true });
});

test("a quick remove and add leaves the guild pane installed", async (t) => {
  testEnv(t, "CLAUDE_CONFIG_DIR", mkdtempSync(join(tmpdir(), "sp-pane-order-")));
  await setPane(true);
  await Promise.all([setPane(false), setPane(true)]);
  assert.equal(paneInstalled(), true);
  assert.equal(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), readFileSync(new URL("../claude-pane/hooks/register.js", import.meta.url), "utf8"));
  await setPane(false);
  assert.equal(existsSync(paneDir()), false);
});

/** Separate game processes, joined through the same settings command used by Guild Setup. */
async function openGuild(t: TestContext, project: string, config = process.env.FCRPG_CONFIG) {
  const child = fork(new URL("./support/pane-game.ts", import.meta.url), [project], {
    execArgv: [], windowsHide: true, env: { ...process.env, FCRPG_CONFIG: config },
  });
  const exited = once(child, "exit");
  const close = async () => {
    if (child.connected) child.disconnect();
    await exited;
  };
  t.after(close);
  const url = await Promise.race([
    once(child, "message").then(([address]) => new URL(address)),
    exited.then(() => { throw new Error("The test game closed before it was ready."); }),
  ]);
  const change = async (on: boolean) => {
    const response = await fetch(new URL("/api/cmd", url), {
      method: "POST", headers: { "x-fcrpg-token": url.searchParams.get("t")! }, body: JSON.stringify({ cmd: "pane", on }),
    });
    const result = await response.json() as { ok: boolean; message: string };
    assert.ok(result.ok, result.message);
  };
  const interrupt = async () => { child.kill("SIGKILL"); await exited; };
  return { pid: child.pid!, change, close, interrupt };
}

test("separate games share the pane, restore a missing feed and close independently", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "shared guild 夢-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  mkdirSync(claudeDir());
  const [a, b] = await Promise.all([openGuild(t, join(root, "Avalon")), openGuild(t, join(root, "Briar"))]);
  assert.notEqual(a.pid, b.pid);
  const guilds = () => feeds().filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(feedDir(), f), "utf8")).guild).sort();
  for (let round = 0; round < 3; round++) {
    await Promise.all([a.change(true), b.change(true)]);
    assert.deepEqual(guilds(), ["Avalon", "Briar"]);
    await Promise.all([a.change(false), b.change(false)]);
    assert.equal(existsSync(paneDir()), false);
    assert.deepEqual(guilds(), []);
  }
  await Promise.all([a.change(true), b.change(true)]);
  const old = join(feedDir(), feeds().find((f) => f.startsWith(a.pid + "-"))!);
  unlinkSync(old); // another game cleaned up this stale file while Avalon was asleep
  for (let i = 0; i < 100 && !existsSync(old); i++) await delay(100);
  assert.deepEqual(guilds(), ["Avalon", "Briar"]);
  await a.close();
  assert.deepEqual(guilds(), ["Briar"]);
  assert.ok(paneInstalled());
  const c = await openGuild(t, join(root, "Cedar"));
  assert.deepEqual(guilds(), ["Briar", "Cedar"]);
  await c.interrupt();
  await waitFor(async () => feeds().length === 1, 12000, "the stopped game's feed to disappear");
  assert.deepEqual(guilds(), ["Briar"]);
  await b.change(false);
  assert.deepEqual(guilds(), []);
  assert.deepEqual(readdirSync(claudeDir()), ["skills"]);
});

test("one installed pane shows games with separate configuration folders, even after the latest game closes", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "guild's profiles 夢-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "settings A"));
  mkdirSync(claudeDir());
  // A single guild shows its heroes without a project heading.
  const store = new Store(join(root, "Avalon"));
  store.init();
  const world = store.load();
  world.party.push(hero("aria", "Aria", { adapter: "mock", adapterConfig: {} }));
  store.save(world);
  const a = await openGuild(t, join(root, "Avalon"));
  await a.change(true);
  const p = await pane(null);
  await p.fire("command.run");
  const visible = async () => {
    await p.tick();
    const text = p.words(await p.draw());
    return ["Aria", "Briar"].filter((name) => text.includes(name));
  };
  assert.deepEqual(await visible(), ["Aria"]);
  const b = await openGuild(t, join(root, "Briar"), join(root, "設定 B"));
  assert.deepEqual(await visible(), ["Aria", "Briar"], "opening a project keeps the first guild visible");
  for (const [profile, project] of [["settings A", "Avalon"], ["設定 B", "Briar"]] as const) {
    const records = join(root, profile, "guilds");
    const names = readdirSync(records);
    assert.equal(names.length, 1, "each profile keeps its own guild record");
    assert.ok(readFileSync(join(records, names[0]!), "utf8").trim().toLowerCase().endsWith(project.toLowerCase()));
    assert.equal(existsSync(join(root, profile, "pane")), false);
  }
  await Promise.all([a.change(true), b.change(true)]);
  assert.deepEqual(await visible(), ["Aria", "Briar"]);
  await b.close();
  assert.deepEqual(await visible(), ["Aria"]);
  await a.change(false);
  assert.deepEqual(await visible(), []);
});

test("two games recover a pane even if the first recovery was interrupted", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pane-recovery-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  mkdirSync(claudeDir());
  const interrupt = async (step: "install" | "recovery") => {
    const worker = fork(new URL("./support/interrupt-pane.ts", import.meta.url), [step], { execArgv: [], windowsHide: true });
    const [code] = await once(worker, "exit");
    assert.equal(code, step === "install" ? 73 : 74, `stopped during ${step}`);
    assert.equal(existsSync(paneDir()), false, "no partial installation");
  };
  await interrupt("install");
  await interrupt("recovery");
  const lock = join(claudeDir(), ".fcrpg-guild.lock");
  assert.equal(readdirSync(lock).length, 1, "the next game still has a known owner to check");

  const [a, b] = await Promise.all([openGuild(t, join(root, "Avalon")), openGuild(t, join(root, "Briar"))]);
  await Promise.all([a.change(true), b.change(true)]);
  assert.equal(paneInstalled(), true);
  assert.equal(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), readFileSync(new URL("../claude-pane/hooks/register.js", import.meta.url), "utf8"));
  assert.equal(existsSync(lock), false);
  await a.change(false);
});

test("startup refresh leaves an active writer alone and a later game recovers its abandoned lock", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pane-owner-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  mkdirSync(claudeDir());
  const owner = await openGuild(t, join(root, "Avalon"));
  await owner.change(true);
  const lock = join(claudeDir(), ".fcrpg-guild.lock");
  mkdirSync(lock);
  const holder = join(lock, `fcrpg-${owner.pid}-abcdef`);
  mkdirSync(holder);
  writeFileSync(join(holder, "owner"), "fantasy-code-rpg");
  const extra = join(paneDir(), "notes.txt");
  writeFileSync(extra, "keep me");
  const hook = join(paneDir(), "hooks", "register.js");
  writeFileSync(hook, "// older version");
  startPaneFeed(guild(), () => null).stop();
  assert.equal(readFileSync(hook, "utf8"), "// older version");
  await owner.close();
  writeFileSync(join(holder, "owner"), "unrelated");
  startPaneFeed(guild(), () => null).stop();
  assert.equal(readFileSync(join(holder, "owner"), "utf8"), "unrelated");
  assert.equal(readFileSync(hook, "utf8"), "// older version");
  writeFileSync(join(holder, "owner"), "fantasy-code-rpg");
  startPaneFeed(guild(), () => null).stop();
  assert.match(readFileSync(hook, "utf8"), /export function register/);
  assert.equal(readFileSync(extra, "utf8"), "keep me");
  assert.equal(existsSync(lock), false);
  await setPane(false);
});

test("Guild Setup follows another game's pane changes without replacing the form", { skip: skipBrowser }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pane-setup-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  mkdirSync(claudeDir());
  const other = await openGuild(t, join(root, "Briar"));
  const server = await startPlay(join(guild().root, ".."), 0);
  try {
    await withGame(server.url, async (page) => {
      // Keep provider discovery offline. The pane state and commands use the real game servers.
      await page(`(() => {
        const api = G.api;
        G.api = (path, body) => path === "/api/providers" ? Promise.resolve({ providers: [
          { id: "claude-code", label: "Claude Code", kind: "cli", status: "ready" },
          { id: "sample", label: "Example", kind: "api", status: "ready" }
        ] }) : api(path, body);
        return G.go('setup').then(() => true);
      })()`);
      const label = (text: string) => waitFor(async () => await page("document.querySelector('.panerow button')?.textContent") === text, 10000, text);
      await label("ADD THE PANE");
      assert.match(await page("document.querySelector('.panerow .quiet').textContent") as string, /project names, hero names and activity from all games/);
      await page("document.querySelector('.pcard input').value = 'unsaved'");
      await other.change(true);
      await label("REMOVE THE PANE");
      assert.match(await page("document.querySelector('.panerow .quiet').textContent") as string, /Removing it affects every game/);
      await other.change(false);
      await label("ADD THE PANE");
      assert.equal(await page("document.querySelector('.pcard input').value"), "unsaved");
    });
  } finally { server.close(); }
});

test("a link in place of the pane's folder is left alone", async () => {
  mkdirSync(join(claudeDir(), "skills"), { recursive: true });
  const elsewhere = mkdtempSync(join(tmpdir(), "sp-elsewhere-"));
  writeFileSync(join(elsewhere, "feed.json"), JSON.stringify({ madeBy: "fantasy-code-rpg" }));
  // A directory junction needs no special symlink privileges on Windows.
  const windows = process.platform === "win32";
  symlinkSync(elsewhere, paneDir(), windows ? "junction" : "dir");
  await assert.rejects(setPane(true), /didn't make/);
  await setPane(false);
  assert.deepEqual(readdirSync(elsewhere), ["feed.json"]);
  assert.ok(existsSync(paneDir()), "the link is still there");
  if (windows) rmdirSync(paneDir());
  else unlinkSync(paneDir());
});

test("the game writes for the pane only when it's installed, never its key, and tidies up", async () => {
  const store = guild();
  const quiet = startPaneFeed(store, () => null);
  assert.deepEqual(feeds(), []);
  quiet.stop();

  const legacy = join(process.env.FCRPG_CONFIG!, "pane");
  mkdirSync(legacy, { recursive: true });
  const left = join(legacy, "1-old.json");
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
  await setPane(false);
});

test("two guilds started by one process in the same millisecond keep distinct feeds", async (t) => {
  testEnv(t, "CLAUDE_CONFIG_DIR", mkdtempSync(join(tmpdir(), "pane-same-time-")));
  testEnv(t, "FCRPG_CONFIG", mkdtempSync(join(tmpdir(), "pane-profiles-")));
  await setPane(true);
  const a = guild(), b = guild(), now = Date.now();
  t.mock.method(Date, "now", () => now);
  const first = startPaneFeed(a, () => null), second = startPaneFeed(b, () => null);
  try {
    assert.equal(feeds().length, 2);
    first.stop();
    assert.equal(feeds().length, 1);
  } finally { first.stop(); second.stop(); await setPane(false); }
});

test("an upgrade keeps the old game visible, follows its changes and hands the pane back on close", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "guild upgrade 夢-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "new"));
  mkdirSync(claudeDir());
  await setPane(true);
  const old = join(root, "old", "pane"), marker = join(paneDir(), "feed.json");
  mkdirSync(old, { recursive: true });
  const file = join(old, `${process.pid}-${Date.now().toString(36)}.json`);
  const previous = () => writeFileSync(marker, JSON.stringify({ madeBy: "fantasy-code-rpg", feed: old.replace(/\\/g, "/") }));
  previous();
  writeFileSync(file, JSON.stringify({ ...JSON.parse(state({ guild: "Oak", note: "old status" })), privateNote: "never copy" }));
  const feed = startPaneFeed(guild(), () => null);
  try {
    const view = await pane(null);
    await view.fire("command.run");
    const words = async () => { await view.tick(); return view.words(await view.draw()); };
    assert.match(await words(), /old status/);
    assert.match(await words(), /Rook/);
    assert.equal(feeds().length, 2, "a session still running the single-folder reader sees both files");
    const copy = join(feedDir(), feeds().find((n) => n.startsWith("old-"))!);
    assert.doesNotMatch(readFileSync(copy, "utf8"), /never copy/);
    writeFileSync(file, state({ note: "direct update" }));
    assert.match(await words(), /direct update/, "the updated reader does not need the new game to keep copying");
    previous(); // an older game has refreshed the installed copy again
    writeFileSync(file, state({ guild: "Oak", note: "changed status" }));
    feed.tick();
    assert.equal((await words()).split("changed status").length, 2, "exactly one copy of the updated status");
    await setPane(false);
    feed.tick();
    assert.equal(paneInstalled(), false);
    unlinkSync(file); // the older game also sees the removal
    await setPane(true);
    feed.tick();
    assert.equal(feeds().length, 1);
    writeFileSync(file, state({ note: "returned" }));
    feed.tick();
    assert.match(await words(), /returned/, "a delayed old writer reappears after a reinstall");
    feed.stop();
    assert.equal(JSON.parse(readFileSync(marker, "utf8")).feed, old.replace(/\\/g, "/"));
    writeFileSync(file, state({ note: "still running" }));
    assert.match(await words(), /still running/);
    assert.doesNotMatch(await words(), /Rook/);
  } finally { feed.stop(); await setPane(false); }
  assert.match(readFileSync(file, "utf8"), /still running/);
});

test("a sleeping older game keeps its file, resumes and closes without leaving a duplicate", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pane-sleep-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "config"));
  mkdirSync(claudeDir());
  await setPane(true);
  const old = join(root, "config", "pane");
  mkdirSync(old, { recursive: true });
  const file = join(old, `${process.pid}-${Date.now().toString(36)}.json`);
  writeFileSync(file, state({ note: "awake" }));
  utimesSync(file, 1, 1);
  const feed = startPaneFeed(guild(), () => null);
  try {
    assert.ok(existsSync(file), "older games cannot restore an unchanged file after sleep");
    assert.equal(feeds().length, 1);
    utimesSync(file, new Date(), new Date());
    feed.tick();
    assert.equal(feeds().length, 2);
    unlinkSync(file);
    feed.tick();
    assert.equal(feeds().length, 1);
    assert.deepEqual(JSON.parse(readFileSync(join(paneDir(), "feed.json"), "utf8")).legacy, []);
  } finally { feed.stop(); await setPane(false); }
});

test("a busy upgrade retries the old feed path without touching another profile's files", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "pane-upgrade-"));
  testEnv(t, "CLAUDE_CONFIG_DIR", join(root, "claude"));
  testEnv(t, "FCRPG_CONFIG", join(root, "current"));
  mkdirSync(claudeDir());
  await setPane(true);
  const marker = join(paneDir(), "feed.json"), old = join(root, "previous", "pane");
  mkdirSync(old, { recursive: true });
  const other = join(old, "1-old.json");
  writeFileSync(other, "untouched"); utimesSync(other, 1, 1);
  writeFileSync(marker, JSON.stringify({ madeBy: "fantasy-code-rpg", feed: old }));
  const lock = join(claudeDir(), ".fcrpg-guild.lock");
  mkdirSync(lock);
  const feed = startPaneFeed(guild(), () => null);
  try {
    assert.equal(JSON.parse(readFileSync(marker, "utf8")).feed, old);
    rmdirSync(lock);
    feed.tick();
    assert.equal(JSON.parse(readFileSync(marker, "utf8")).feed, feedDir().replace(/\\/g, "/"));
    assert.equal(feeds().length, 1);
    assert.equal(readFileSync(other, "utf8"), "untouched");
  } finally { feed.stop(); await setPane(false); }
});

test("the shared feed never writes or tidies through a directory link", async (t) => {
  testEnv(t, "CLAUDE_CONFIG_DIR", mkdtempSync(join(tmpdir(), "pane-link-")));
  testEnv(t, "FCRPG_CONFIG", mkdtempSync(join(tmpdir(), "pane-profiles-")));
  await setPane(true);
  const elsewhere = mkdtempSync(join(tmpdir(), "other-"));
  const old = join(elsewhere, "1-old.json");
  writeFileSync(old, "leave alone"); utimesSync(old, 1, 1);
  symlinkSync(elsewhere, feedDir(), process.platform === "win32" ? "junction" : "dir");
  const feed = startPaneFeed(guild(), () => null);
  try {
    assert.deepEqual(readdirSync(elsewhere), ["1-old.json"]);
  } finally { feed.stop(); await setPane(false); }
  assert.equal(readFileSync(old, "utf8"), "leave alone");
});

test("a newer game brings an installed pane up to date", async (t) => {
  testEnv(t, "CLAUDE_CONFIG_DIR", mkdtempSync(join(tmpdir(), "ギルド 夢-")));
  await setPane(true);
  writeFileSync(join(paneDir(), "hooks", "register.js"), "// an older pane");
  startPaneFeed(guild(), () => null).stop();
  assert.match(readFileSync(join(paneDir(), "hooks", "register.js"), "utf8"), /export function register/);
  await setPane(false);
  assert.equal(existsSync(paneDir()), false);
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
async function pane(files: Record<string, { text: string; age?: number }> | null, saved: Record<string, unknown> = {}) {
  // With no fixture files, run the installed hook against the game servers' actual feeds.
  const where = files ? "../claude-pane/hooks/register.js" : pathToFileURL(join(paneDir(), "hooks", "register.js")).href;
  const mod = await import(`${where}?${Math.random()}`) as { register(on: unknown): void };
  const hooks = new Map<string, Hook>();
  const calls: string[] = [];
  let timer: (() => Promise<void>) | undefined;
  const call = <T>(name: string, fn: (...a: never[]) => T) => (...a: never[]): T => { calls.push(name); return fn(...a); };
  const api = {
    plugin: { root: files ? "/plugin" : paneDir() },
    clock: { every: call("clock.every", (_ms: number, f: () => Promise<void>) => { timer = f; }), now: async () => files ? 1_000_000 : Date.now() },
    fs: files ? {
      read: async (p: string) => { if (p === "/plugin/feed.json") return JSON.stringify({ feed: "/feed" }); const f = files[p.replace("/feed/", "")]; if (!f) throw new Error("ENOENT"); return f.text; },
      list: async () => Object.entries(files).map(([name, f]) => ({ name, kind: "file", mtimeMs: 1_000_000 - (f.age ?? 0) })),
    } : {
      read: async (p: string) => readFileSync(p, "utf8"),
      list: async (dir: string) => readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile())
        .map(({ name }) => ({ name, kind: "file", mtimeMs: statSync(join(dir, name)).mtimeMs })),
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
