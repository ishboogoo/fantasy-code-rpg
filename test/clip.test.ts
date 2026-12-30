import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BEATS, pickBeats, victoryClip, type ClipBeat } from "../src/clip.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import type { BattleReport, World } from "../src/types.ts";
import { chromeBin, waitFor, withGame } from "./support/browser.ts";

const SECRETS = { project: "client-acme", quest: "Refund bug at Acme Bank", request: "please fix the refund for jane@acme.test", file: "acme-ledger.ts", folder: "acme-private", command: "deploy --to acme-prod", said: "I found the Acme password" };

/** A won battle whose every line carries a name the player may not want to show. */
function won(over: Partial<BattleReport> = {}, more: Array<Record<string, unknown>> = []): { dir: string; store: Store; world: World } {
  const dir = join(mkdtempSync(join(tmpdir(), "sp-clip-")), SECRETS.project);
  mkdirSync(dir);
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["mira", "Mira", "mage"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  w.enemies.push({ id: "q1", name: SECRETS.quest, kind: "goblin", level: 3, description: SECRETS.request, request: SECRETS.request, status: "defeated", budget: { gold: 1, maxTurns: 4 }, approved: true,
    criteria: [{ id: "a", description: `${SECRETS.file} works`, met: true, check: "npm test" }, { id: "b", description: "it is fast", met: true, check: "npm test" }] });
  w.battles.push({ id: "b1", enemyId: "q1", kind: "goblin", review: "kept", party: [{ characterId: "aria", share: .5 }, { characterId: "mira", share: .5 }], costGold: 0, costMp: 0, turns: 2,
    verdict: { outcome: "victory", correctness: 1, quality: 1, judgedBy: "checks", notes: SECRETS.said }, xpAwarded: { aria: 20, mira: 12 }, counted: {}, promotions: ["mira"], curses: [], at: "", ...over } as BattleReport);
  store.save(w);
  const say = (e: Record<string, unknown>) => appendFileSync(store.eventsFile, JSON.stringify({ at: "", ...e }) + "\n");
  mkdirSync(store.chronicleDir, { recursive: true });
  say({ battle: "b0", type: "battle_start", quest: { id: "q1", kind: "dragon", hp: 9, maxHp: 9 } });
  say({ type: "action", hero: "aria", quest: "q1", move: "SUMMON", target: "an older battle", allowed: true });
  say({ battle: "b0", type: "battle_end" });
  say({ battle: "b1", type: "battle_start", quest: { id: "q1", name: SECRETS.quest, kind: "goblin", level: 3, stage: 0, hp: 2, maxHp: 2, fleet: [{ id: "q1", name: SECRETS.quest, kind: "goblin", stage: 0, role: "boss" }] } });
  for (const e of [
    { battle: "b1", type: "say", text: SECRETS.said },
    { type: "action", hero: "aria", quest: "q1", move: "SCAN", target: `${SECRETS.folder}/${SECRETS.file}`, allowed: true },
    { type: "action", hero: "aria", quest: "q1", move: "SCAN", target: SECRETS.said, allowed: true },
    { type: "action", hero: "aria", quest: "other", move: "INVOKE", target: "another quest's move", allowed: true },
    { type: "action", hero: "mira", quest: "q1", move: "FORGE", target: `${SECRETS.folder}/${SECRETS.file}`, allowed: true },
    { type: "action", hero: "mira", quest: "q1", move: "CAST", target: SECRETS.command, allowed: false, reason: SECRETS.command },
    { type: "action", hero: "aria", quest: "q1", move: "TRIAL", target: SECRETS.command, allowed: true },
    { battle: "b1", type: "progress", hero: "mira", copy: "main", hp: 1, maxHp: 2 },
    ...more,
    { battle: "b1", type: "verdict", outcome: "victory", hp: 0, maxHp: 2 },
    { battle: "b1", type: "battle_end", outcome: "victory" },
    { type: "action", hero: "aria", quest: "q1", move: "SUMMON", target: "a later battle", allowed: true },
  ]) say(e);
  return { dir, store, world: w };
}
/** Which of the player's own names a text holds. */
const leaks = (text: string): string[] => Object.entries(SECRETS).filter(([, v]) => text.includes(v)).map(([k]) => k);

test("a clip names nothing of the player's until its own switch is on", () => {
  const { store, world } = won();
  const clip = (show = {}) => JSON.stringify(victoryClip(world, store, "b1", show));
  assert.deepEqual(leaks(clip()), []);
  assert.deepEqual(leaks(clip({ project: true })), ["project"]);
  assert.deepEqual(leaks(clip({ quest: true })), ["quest"]);
  assert.deepEqual(leaks(clip({ request: true })), ["request"]);
  assert.deepEqual(leaks(clip({ files: true })), ["file"], "the file's own name, without the folders above it");
  assert.deepEqual(leaks(clip({ project: "yes", quest: 1 })), [], "only a plain yes counts");
  assert.deepEqual(leaks(clip({ project: true, quest: true, request: true, files: true })), ["project", "quest", "request", "file"], "commands and talk never show");
});

test("a clip tells this battle's moments, in order, and nobody else's", () => {
  const { store, world } = won();
  const c = victoryClip(world, store, "b1");
  assert.deepEqual(c.beats, [
    { kind: "move", hero: "aria", move: "SCAN" }, { kind: "move", hero: "mira", move: "FORGE" }, { kind: "block", hero: "mira" },
    { kind: "move", hero: "aria", move: "TRIAL" }, { kind: "hit", hero: "mira", hp: 1, by: 1 }, { kind: "final", hp: 0, by: 1 }]);
  assert.deepEqual([c.heroes, c.met, c.of, c.waits, c.xp, c.promotions, c.practice], [["aria", "mira"], 2, 2, 0, { aria: 20, mira: 12 }, ["mira"], false]);
  assert.deepEqual(c.foe, { level: 3, hp: 2, maxHp: 2, fleet: [{ id: "q1", kind: "goblin", stage: 0, role: "boss", custom: null }] });
});

test("a clip stays honest: a broken combo is left out, and practice and open conditions are said", () => {
  const combos = [{ battle: "b1", type: "combo", id: "contract-strike", hero: "aria" }, { battle: "b1", type: "combo", id: "backstab", hero: "aria" }];
  const { store, world } = won({ review: "pending", awaitingYou: ["b"], combos: [{ id: "contract-strike", name: "", ok: false, detail: "" }, { id: "backstab", name: "", ok: true, detail: "" }] }, combos);
  world.practice = true;
  const c = victoryClip(world, store, "b1");
  assert.deepEqual(c.beats.filter((b) => b.kind === "combo").map((b) => b.kind === "combo" && b.id), ["backstab"]);
  assert.deepEqual([c.practice, c.waits], [true, 1]);
});

test("only a victory that still stands makes a clip, and one without its events still works", () => {
  for (const over of [{ review: "undone" as const }, { verdict: { outcome: "defeat", correctness: 0, quality: 0, judgedBy: "checks", notes: "" } as BattleReport["verdict"] }]) {
    const { store, world } = won(over);
    assert.throws(() => victoryClip(world, store, "b1"), /Only a victory/);
  }
  const { store, world } = won();
  assert.throws(() => victoryClip(world, store, "nope"), /Only a victory/);
  world.battles[0].id = "from-before-events";
  assert.deepEqual(victoryClip(world, store, "from-before-events").beats, [{ kind: "final", hp: 0, by: 2 }]);
});

test("a long fight is cut to its best moments, in the order they happened", () => {
  const long: ClipBeat[] = Array.from({ length: 40 }, (_, i) => ({ kind: "move", hero: i % 2 ? "aria" : "mira", move: "SCAN" }));
  long.splice(10, 0, { kind: "hit", hp: 2, by: 1 }); long.splice(30, 0, { kind: "hit", hp: 1, by: 1 }, { kind: "block", hero: "aria" });
  const cut = pickBeats(long);
  assert.equal(cut.length, BEATS);
  assert.deepEqual(cut.filter((b) => b.kind !== "move").map((b) => b.kind), ["hit", "hit", "block"]);
});

test("one press saves a real video, and no hidden name is drawn or sent anywhere", { skip: !chromeBin || process.platform === "win32", timeout: 120_000 }, async () => {
  const { dir } = won();
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const key = (k: string) => evalPage(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`);
      // Write down every word drawn on a canvas, every request, and the files the page saves.
      await evalPage(`(() => {
        window.drawn = new Set(); window.sent = []; window.files = [];
        const fill = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s) { window.drawn.add(s); return fill.apply(this, arguments); };
        const get = window.fetch; window.fetch = function (u, o) { window.sent.push([String(u), o && o.body ? String(o.body).length : 0]); return get.apply(this, arguments); };
        const link = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) return link.apply(this, arguments); const name = this.download; window.files.push(name); fetch(this.href).catch(() => {}); };
        const make = URL.createObjectURL; URL.createObjectURL = function (b) { window.lastFile = b; return make.call(URL, b); };
      })()`);
      for (const language of ["en", "ja"]) {
        await evalPage(`G.cmd('settings', { language: '${language}' })`);
        await evalPage("G.go('clip', { id: 'b1', from: 'vault' })");
        await waitFor(async () => Boolean(await evalPage("document.querySelector('.clip-side .menu button.sel') && !document.querySelector('.clip-side .menu button').disabled")), 15000, "the clip screen");
        assert.equal(await evalPage("[...document.querySelectorAll('[role=checkbox]')].slice(0, 4).every((b) => b.getAttribute('aria-checked') === 'false')"), true, "every name starts hidden");
        assert.deepEqual(await evalPage(`[...document.querySelectorAll('#scene .win')].filter((w) => { const r = w.getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(); return r.right > s.right + 1 || r.bottom > s.bottom + 1 || w.scrollHeight > w.clientHeight + 6; }).map((w) => w.innerText.slice(0, 30))`), [], `fits (${language})`);
      }
      const before = Number(await evalPage("window.sent.length"));
      assert.match(String(await evalPage("document.querySelector('.clip-side .sel').textContent")), /動画を保存/, "the cursor waits on the button that saves");
      await key("Enter");
      await waitFor(async () => Boolean(await evalPage("window.files.length")), 60000, "the video");
      const file = await evalPage(`window.lastFile.arrayBuffer().then((b) => ({ name: window.files[0], type: window.lastFile.type, size: b.byteLength, head: String.fromCharCode(...new Uint8Array(b).slice(0, 12)) }))`) as { name: string; type: string; size: number; head: string };
      assert.match(file.name, /^fantasy-code-rpg-victory-\d{8}-\d{6}\.(mp4|webm)$/, "the file's name says nothing about the project");
      assert.ok(file.size > 100_000, `a video, not an empty file: ${file.size}`);
      // X refuses other sound than AAC, so a browser that can't write it says so once the file is saved.
      await waitFor(async () => /を保存しました/.test(String(await evalPage("document.getElementById('scene').innerText"))), 5000, "the word that it is saved");
      assert.equal(/Xに投稿する動画は/.test(String(await evalPage("document.getElementById('scene').innerText"))), !(await evalPage("MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.640028,mp4a.40.2')")), "the warning about X");
      assert.equal(await evalPage("[...document.querySelectorAll('#scene .win')].every((w) => w.scrollHeight <= w.clientHeight + 6)"), true, "and the longer line fits");
      assert.match(file.head, file.type === "video/mp4" ? /ftyp/ : /^\x1aE/);
      const drawn = (await evalPage("[...window.drawn].join('\\n')")) as string;
      assert.match(drawn, /Aria/); assert.match(drawn, /勝利/);
      assert.deepEqual(leaks(drawn), []);
      const during = (await evalPage(`window.sent.slice(${before})`)) as Array<[string, number]>;
      assert.deepEqual(during.filter(([u]) => !u.startsWith("blob:")), [], "nothing is sent while it records or after");
      // Turning one switch on shows that name and no other.
      await waitFor(async () => Boolean(await evalPage("document.querySelectorAll('.clip-side [role=checkbox]').length === 5")), 5000, "the switches again");
      await evalPage("window.drawn.clear()"); await key("ArrowDown"); await key("Enter");
      await waitFor(async () => (await evalPage(`[...window.drawn].join().includes(${JSON.stringify(SECRETS.quest)})`)) === true, 15000, "the quest's name");
      assert.deepEqual(leaks((await evalPage("[...window.drawn].join('\\n')")) as string), ["quest"]);
      await key("Escape");
      // The scene's name changes before its windows are drawn, so wait for the words.
      await waitFor(async () => /最後の勝利を動画にする/.test(String(await evalPage("document.getElementById('scene').innerText"))), 10000, "the Vault, which offers the last victory");
    });
  } finally {
    server.close();
  }
});
