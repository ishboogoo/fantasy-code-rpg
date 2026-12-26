import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../src/store.ts";
import { startPlay } from "../src/play.ts";
import { CheckpointBook } from "../src/commands.ts";

const chromeBin = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
  .find((p) => existsSync(p));

async function waitFor(fn: () => Promise<boolean>, ms: number, label: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${label}`);
}

/** A tiny Chrome DevTools client: open the game, run page script, read the screen. */
async function withGame(url: string, run: (evalPage: (expression: string) => Promise<unknown>) => Promise<void>): Promise<void> {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), "fcrpg-chrome-"));
  const chrome: ChildProcess = spawn(chromeBin!, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check",
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  try {
    await waitFor(async () => {
      try { return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok; } catch { return false; }
    }, 30000, "Chrome");
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as { webSocketDebuggerUrl: string };
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => { ws.addEventListener("open", () => resolve()); ws.addEventListener("error", () => reject(new Error("Chrome socket"))); });
    let nextId = 0;
    const pending = new Map<number, (msg: { error?: unknown; result?: Record<string, unknown> }) => void>();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data)) as { id?: number; error?: unknown; result?: Record<string, unknown> };
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)!(msg);
    });
    const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) => new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, (msg) => {
        pending.delete(id);
        if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
        else resolve(msg.result ?? {});
      });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
    try {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" }) as { targetId: string };
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }) as { sessionId: string };
      await send("Page.enable", {}, sessionId);
      await send("Runtime.enable", {}, sessionId);
      const evalPage = async (expression: string) => {
        const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId) as {
          exceptionDetails?: { text?: string; exception?: { description?: string } };
          result?: { value?: unknown };
        };
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "page script failed");
        return r.result?.value;
      };
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
      await send("Page.navigate", { url }, sessionId);
      // G.current() is set before the scene finishes drawing, so wait for the title menu itself.
      await waitFor(async () => /CONTINUE|NEW QUEST|ENTER GUILD TOWN|つづきから|ギルドの町へ/.test(String(await evalPage("(document.body && document.body.innerText) || ''"))), 10000, "the title screen");
      await run(evalPage);
    } finally {
      ws.close();
    }
  } finally {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill("SIGTERM");
      await Promise.race([
        new Promise<void>((resolve) => chrome.once("exit", () => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 2000)),
      ]);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill("SIGKILL");
    }
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* profile cleanup is best-effort */ }
  }
}

test("the quest board and battle screen draw enemy stages 0, 1, and 2", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-stage-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  for (const [id, fails] of [["s0", 0], ["s1", 1], ["s2", 2]] as const) {
    w.enemies.push({ id, name: `Slime ${fails}`, kind: "slime", level: 1, description: id, status: "lurking", budget: {}, approved: true,
      criteria: [{ id: "works", description: "it works", met: false }] });
    for (let i = 0; i < fails; i++) {
      w.battles.push({
        id: `${id}-b${i}`, enemyId: id, party: [{ characterId: "aria", share: 1 }], costGold: 0, costMp: 0, turns: 1,
        verdict: { outcome: "defeat", correctness: 0, quality: 0.5, notes: "", judgedBy: "tests" },
        xpAwarded: {}, promotions: [], curses: [], at: "", review: "nothing",
      });
    }
  }
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.go('board')");
      await waitFor(async () => /stage 2/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "the quest board stages");
      const text = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(text, /stage 0/);
      assert.match(text, /stage 1/);
      assert.match(text, /stage 2/);
      const prints = await evalPage(`(() => {
        return G.state.quests.map((q) => {
          const cv = G.foeCanvas(q, 2);
          return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.join(',');
        });
      })()`) as string[];
      assert.equal(prints.length, 3);
      assert.notEqual(prints[0], prints[1]);
      assert.notEqual(prints[1], prints[2]);
      assert.notEqual(prints[0], prints[2]);

      await evalPage("G.cmd('battle', { id: 's2', party: ['aria'] })");
      await evalPage("G.go('battle')");
      await waitFor(async () => /stage 2/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))) && Boolean(await evalPage("document.querySelector('.foe canvas')")), 10000, "the stage 2 battle");
      const battleStage = await evalPage(`(() => {
        const cv = document.querySelector('.fleet-boss canvas') || document.querySelector('.foe canvas');
        const spr = G.foeSprite(G.quest('s2'));
        const k = Math.max(1, Math.round(cv.width / spr.W));
        const ref = G.foeCanvas(G.quest('s2'), k);
        return {
          battle: cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.join(','),
          stage2: ref.getContext('2d').getImageData(0, 0, ref.width, ref.height).data.join(','),
          k,
        };
      })()`) as { battle: string; stage2: string; k: number };
      assert.equal(battleStage.battle, battleStage.stage2, "the battle screen draws the evolved slime");
    });
  } finally {
    server.close();
  }
});

test("the browser screens draw the title, town, party and battle", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  w.enemies.push({ id: "q1", name: "Login crashes", kind: "goblin", level: 1, description: "Login crashes", status: "lurking", budget: {},
    criteria: [{ id: "fix", description: "it works", met: false }] });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      assert.equal(await evalPage("G.current()"), "title");
      assert.match(String(await evalPage("((document.body && document.body.innerText) || '')")), /CONTINUE|NEW QUEST|ENTER GUILD TOWN/);
      assert.equal(await evalPage("Boolean(document.querySelector('#scene canvas'))"), true, "the title paints the opening vista");
      assert.equal(await evalPage("Boolean(document.querySelector('.title-logo img[src*=\"title-logo\"]'))"), true, "the title shows the illustrated emblem");
      assert.match(String(await evalPage("((document.body && document.body.innerText) || '')")), /WORLD MAP|World Map|TROPHY HALL|RAID BOARD|GUILD SETUP/);

      await evalPage("G.go('town')");
      await waitFor(async () => /Guild Town/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 5000, "Guild Town");
      assert.equal(await evalPage("G.current()"), "town");
      const painted = await evalPage(`(() => {
        const cv = document.querySelector('#scene canvas');
        if (!cv) return 0;
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      })()`);
      assert.ok(Number(painted) > 1000, "Guild Town draws its map");

      assert.equal(await evalPage("Town.W >= 900 && Town.H >= 500 && Town.VW === 480 && Town.VH === 270"), true, "Guild Town is a large scrollable map");
      await evalPage("G.go('party', { from: 'town' })");
      await waitFor(async () => /Aria/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))) && (await evalPage("G.current()")) === "party", 8000, "the party screen");
      await evalPage("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
      await waitFor(async () => /Guild Town/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))) && (await evalPage("G.current()")) === "town", 8000, "leaving the party screen");

      await evalPage("G.go('battle')");
      await waitFor(async () => /No battle under way/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 5000, "the battle screen");
    });
  } finally {
    server.close();
  }
});

test("settings show Sound Effects controls and battle/settings HUDs clear the knowledge bar", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-sfx-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.go('settings')");
      await waitFor(async () => /Sound effects/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "English sound settings");
      const en = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(en, /Sound effects/);
      assert.match(en, /SFX volume/);
      assert.match(en, /Low/);
      assert.match(en, /Med/);
      assert.match(en, /High/);
      const overlapEn = await evalPage(`(() => {
        const k = document.getElementById('kbar').getBoundingClientRect();
        const wins = [...document.querySelectorAll('#scene .win')].map((n) => n.getBoundingClientRect());
        return wins.some((r) => r.top < k.bottom - 0.5 && r.bottom > k.top && r.left < k.right && r.right > k.left);
      })()`);
      assert.equal(overlapEn, false, "settings windows sit below the knowledge bar");

      await evalPage("G.cmd('settings', { language: 'ja' }).then(() => G.go('settings'))");
      await waitFor(async () => /効果音/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "Japanese sound settings");
      const ja = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(ja, /効果音/);
      assert.match(ja, /音量/);

      await evalPage("G.go('battle')");
      await waitFor(async () => /No battle under way|戦闘はありません/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 5000, "the battle screen");
      const overlapBattle = await evalPage(`(() => {
        const k = document.getElementById('kbar').getBoundingClientRect();
        const wins = [...document.querySelectorAll('#scene .win')].map((n) => n.getBoundingClientRect());
        return wins.some((r) => r.top < k.bottom - 0.5 && r.bottom > k.top && r.left < k.right && r.right > k.left);
      })()`);
      assert.equal(overlapBattle, false, "battle HUD windows sit below the knowledge bar");
      assert.equal(await evalPage("typeof G.playSfx === 'function' && G.sfx && typeof G.sfx.play === 'function'"), true);
      assert.equal(await evalPage("G.playSfx('blip') === false || G.playSfx('blip') === true"), true);
    });
  } finally {
    server.close();
  }
});

test("four-hero battle HUD, Japanese settings, and battle facing stay inside their frames", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-hud-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["rook", "Rook", "thief"], ["mira", "Mira", "mage"], ["cass", "Cass", "cleric"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  w.enemies.push({
    id: "q-long", name: "Login page crashes on empty email when the session cookie is missing", kind: "goblin", level: 2,
    description: "long title", status: "lurking", budget: { gold: 1, maxTurns: 4 }, approved: true,
    criteria: [{ id: "works", description: "it works", met: false }],
  });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.cmd('settings', { language: 'ja' }).then(() => G.go('settings'))");
      await waitFor(async () => /知識レベル/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "Japanese settings");
      const ja = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(ja, /知識レベル：アドベンチャー/);
      assert.match(ja, /戦闘スピード/);
      assert.match(ja, /ふつう/);
      assert.match(ja, /はやい/);
      assert.doesNotMatch(ja, /Knowledge: Adventurer/);
      assert.doesNotMatch(ja, /セーブポイントで止まる/);
      const wraps = await evalPage(`(() => {
        return [...document.querySelectorAll('.settings-row .h1')].every((n) => n.scrollHeight <= n.clientHeight + 1);
      })()`);
      assert.equal(wraps, true, "Japanese settings labels sit on one line");

      await evalPage("G.cmd('settings', { playStyle: 'story', checkpoints: false })");
      await evalPage("G.cmd('battle', { id: 'q-long', party: ['aria', 'rook', 'mira', 'cass'] })");
      await evalPage("G.go('battle')");
      await waitFor(async () => documentHasParty(await evalPage("((document.body && document.body.innerText) || '')")) && Number(await evalPage("document.querySelectorAll('.battle-party .hero-row').length")) === 4, 12000, "the four-hero battle party");
      const idleFit = await evalPage(`(() => {
        const box = document.querySelector('.battle-party');
        const hint = document.querySelector('.battle-hint');
        if (!box || !hint) return false;
        const br = box.getBoundingClientRect(), hr = hint.getBoundingClientRect();
        const rows = [...box.querySelectorAll('.hero-row')];
        return rows.length === 4 && rows.every((row) => {
          const r = row.getBoundingClientRect();
          return r.top >= br.top - 1 && r.bottom <= br.bottom + 1 && r.left >= br.left - 1 && r.right <= br.right + 1;
        }) && br.bottom <= hr.top - 4;
      })()`);
      assert.equal(idleFit, true, "four heroes fit inside the party box above the hint bar");
      assert.equal(await evalPage("G.battleFlip(G.hero('aria'), 'idle')"), false);
      assert.equal(await evalPage("G.battleFlip(G.hero('rook'), 'idle')"), true);
      assert.equal(await evalPage("G.battleFlip(G.hero('mira'), 'idle')"), true);
      assert.equal(await evalPage("G.battleFlip(G.hero('cass'), 'idle')"), false);
      assert.equal(await evalPage("G.battleFlip(G.hero('aria'), 'attack')"), true);
      assert.equal(await evalPage("G.battleFlip(G.hero('cass'), 'attack')"), true);
    });
  } finally {
    server.close();
  }
});

function documentHasParty(text: unknown): boolean {
  return /Aria/.test(String(text)) && /Cass/.test(String(text));
}

test("battle enemies keep headroom under the Quest box and above the party panel", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-headroom-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["rook", "Rook", "thief"], ["mira", "Mira", "mage"], ["cass", "Cass", "cleric"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  w.enemies.push({
    id: "q-gob", name: "Login crashes", kind: "goblin", level: 2,
    description: "goblin", status: "lurking", budget: { gold: 1, maxTurns: 8 }, approved: true,
    criteria: [{ id: "works", description: "it works", met: false }],
  });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.cmd('settings', { playStyle: 'story', checkpoints: false })");
      await evalPage("G.cmd('battle', { id: 'q-gob', party: ['aria', 'rook', 'mira', 'cass'] })");
      await evalPage("G.go('battle')");
      await waitFor(async () => Boolean(await evalPage("document.querySelector('.foe canvas')")) && Number(await evalPage("document.querySelectorAll('.hero').length")) === 4, 12000, "the four-hero goblin battle");
      const gaps = await evalPage(`(() => {
        const quest = document.querySelector('.battle-quest').getBoundingClientRect();
        const foes = [...document.querySelectorAll('.foe canvas')].map((cv) => cv.getBoundingClientRect());
        const foe = foes[0];
        const party = document.querySelector('.battle-party').getBoundingClientRect();
        const foot = Math.min(...foes.map((r) => party.top - r.bottom));
        return { head: foe.top - quest.bottom, foot: foot, heroes: document.querySelectorAll('.hero canvas').length };
      })()`) as { head: number; foot: number; heroes: number };
      assert.ok(gaps.head >= 4, "enemy sprite sits below the Quest box with clear headroom");
      assert.ok(gaps.foot >= 4, "enemy sprite stays above the party panel");
      assert.equal(gaps.heroes, 4);
      const namesClear = await evalPage(`(() => {
        const party = document.querySelector('.battle-party').getBoundingClientRect();
        const tags = [...document.querySelectorAll('.hero .tag')];
        return tags.length === 4 && tags.every((n) => n.getBoundingClientRect().bottom <= party.top - 4);
      })()`);
      assert.equal(namesClear, true, "hero nameplates sit fully above the party panel");

      const dragonGaps = await evalPage(`(() => {
        const q = { id: 'd1', kind: 'dragon', stage: 0 };
        const spr = G.foeSprite(q);
        const holder = document.querySelector('.fleet-holder');
        const room = (holder ? holder.clientHeight : 200) - 4;
        let k = 3; while (k > 1 && spr.H * k > room) k--;
        return { h: spr.H * k, room: room, k: k };
      })()`) as { h: number; room: number; k: number };
      assert.ok(dragonGaps.h <= dragonGaps.room, "dragon battle scale fits between the Quest box and the party panel");
    });
  } finally {
    server.close();
  }
});

test("Japanese battle HUD and Settings BGM controls stay translated and inside their frames", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-ja-bgm-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["rook", "Rook", "thief"], ["mira", "Mira", "mage"], ["cass", "Cass", "cleric"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  w.enemies.push({
    id: "q-ja", name: "Login crashes", kind: "goblin", level: 2,
    description: "goblin", status: "lurking", budget: { gold: 1, maxTurns: 8 }, approved: true,
    criteria: [{ id: "works", description: "it works", met: false }],
  });
  w.settings = { playStyle: "story", language: "ja", checkpoints: false };
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.go('settings')");
      await waitFor(async () => /BGM/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "Japanese BGM settings");
      const jaSettings = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(jaSettings, /BGM/);
      assert.match(jaSettings, /BGM音量/);
      const settingsFit = await evalPage(`(() => {
        const win = document.querySelector('.settings-win');
        if (!win) return { ok: false, reason: 'missing' };
        const wr = win.getBoundingClientRect();
        const stage = document.getElementById('stage').getBoundingClientRect();
        const labels = [...win.querySelectorAll('.settings-row .h1')].map((n) => ({
          text: n.textContent, sh: n.scrollHeight, ch: n.clientHeight, sw: n.scrollWidth, cw: n.clientWidth
        }));
        const bad = labels.filter((n) => n.sh > n.ch + 1 || n.sw > n.cw + 1);
        return {
          ok: bad.length === 0 && win.scrollWidth <= win.clientWidth + 1 && wr.bottom <= stage.bottom + 1 && wr.right <= stage.right + 1,
          bad, winScroll: [win.scrollWidth, win.clientWidth, win.scrollHeight, win.clientHeight],
          winBox: [wr.top, wr.bottom, wr.left, wr.right], stage: [stage.bottom, stage.right]
        };
      })()`) as { ok: boolean };
      assert.equal(settingsFit.ok, true, "Japanese settings labels and BGM controls stay inside the frame: " + JSON.stringify(settingsFit));
      const menuFit = await evalPage(`(() => {
        const win = document.querySelector('.settings-win');
        const menu = win && win.querySelector('.menu');
        if (!win || !menu) return false;
        const wr = win.getBoundingClientRect(), mr = menu.getBoundingClientRect();
        return mr.bottom <= wr.bottom + 1 && mr.top >= wr.top - 1 && win.scrollHeight <= win.clientHeight + 2;
      })()`);
      assert.equal(menuFit, true, "Japanese settings menu and BGM rows fit inside the frame without overflow");

      await evalPage("G.cmd('settings', { language: 'en' }).then(() => G.go('settings'))");
      await waitFor(async () => /Music volume/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 8000, "English music settings");
      const enSettings = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(enSettings, /Music/);
      assert.match(enSettings, /Music volume/);

      await evalPage("G.cmd('settings', { language: 'ja', playStyle: 'story', checkpoints: false })");
      await evalPage("G.cmd('battle', { id: 'q-ja', party: ['aria', 'rook', 'mira', 'cass'] })");
      await evalPage("G.go('battle')");
      await waitFor(async () => /予兆/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))) && Boolean(await evalPage("document.querySelector('.foe canvas')")), 12000, "the Japanese battle HUD");
      await waitFor(async () => /ファイル|ファンイン|影響は限定的|呼び出しが多い|テストが不安定|影響範囲が広い/.test(String(await evalPage("((document.body && document.body.innerText) || '')"))), 12000, "translated telegraph details");
      const battleJa = String(await evalPage("((document.body && document.body.innerText) || '')"));
      assert.match(battleJa, /予兆/);
      assert.doesNotMatch(battleJa, /Telegraph/);
      assert.doesNotMatch(battleJa, /fan-in/);
      assert.doesNotMatch(battleJa, /\bcontained\b/);
      assert.doesNotMatch(battleJa, /\bRewards\b/);
      const hudFit = await evalPage(`(() => {
        const hud = document.querySelector('.battle-hud');
        const tel = hud && hud.querySelector('.tel');
        if (!hud || !tel) return false;
        return hud.scrollWidth <= hud.clientWidth + 1 && tel.scrollWidth <= tel.clientWidth + 2;
      })()`);
      assert.equal(hudFit, true, "Japanese telegraph text stays inside the HUD");
      assert.equal(await evalPage("typeof G.bgm.play === 'function' && G.bgm.enabled() === false"), true);
    });
  } finally {
    server.close();
  }
});


/** A guild with four heroes and quests that carry weak and armor lines, for checks on layout. */
function fullGuild(prefix: string): { dir: string; store: Store } {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  for (const [id, name, job] of [["aria", "Aria", "fighter"], ["rook", "Rook", "thief"], ["mira", "Mira", "mage"], ["cass", "Cass", "cleric"]] as const) {
    w.party.push({ id, name, adapter: "mock", job, tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  }
  for (const [id, name] of [["q1", "Login page crashes on empty email"], ["q2", "Checkout fails for some users"]] as const) {
    w.enemies.push({ id, name, kind: "goblin", level: 2, description: name, status: "lurking", budget: { gold: 1, maxTurns: 4 }, approved: true,
      affinities: [{ id: "weak-tests", kind: "weakness", label: "Weak: Tests", vars: {} }, { id: "armor-coupling", kind: "resistance", label: "Armor: High-Coupling", vars: {} }] as never,
      criteria: [{ id: "works", description: "it works", met: false }] });
  }
  store.save(w);
  return { dir, store };
}

test("every screen keeps its windows, buttons and quest names in view, in both languages", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const { dir } = fullGuild("sp-screens-fit-");
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      for (const language of ["en", "ja"]) {
        await evalPage(`G.cmd('settings', { language: '${language}' })`);
        for (const scene of ["title", "town", "counter", "board", "warroom", "vault", "tavern", "party", "card", "gear", "inn", "library", "settings", "forge", "worldmap", "trophies", "raids", "battle"]) {
          await evalPage(`G.go('${scene}', { id: '${scene === "card" ? "aria" : ""}' })`);
          await waitFor(async () => Boolean(await evalPage(`G.current() === '${scene}' && document.querySelector('#scene .win')`)), 5000, scene);
          await new Promise((r) => setTimeout(r, 250));
          const bad = await evalPage(`(() => {
            const stage = document.getElementById('stage').getBoundingClientRect(), out = [];
            const shown = (n) => { const r = n.getBoundingClientRect(), c = getComputedStyle(n); return r.width > 0 && c.display !== 'none' && Number(c.opacity) > 0.05; };
            for (const w of [...document.querySelectorAll('#scene .win')].filter(shown)) {
              const r = w.getBoundingClientRect(), name = w.innerText.slice(0, 24);
              if (r.right > stage.right + 1 || r.bottom > stage.bottom + 1 || r.left < stage.left - 1) out.push('off the stage: ' + name);
              if (!/auto|scroll/.test(getComputedStyle(w).overflowY) && w.scrollHeight > w.clientHeight + 6) out.push('cut off: ' + name + ' ' + w.scrollHeight + '>' + w.clientHeight);
            }
            for (const b of [...document.querySelectorAll('#scene .menu.row button')].filter(shown)) {
              const r = b.getBoundingClientRect(), w = b.closest('.win').getBoundingClientRect();
              if (r.bottom > w.bottom + 4 || r.right > w.right + 1) out.push('button out of its window: ' + b.textContent);
            }
            for (const q of document.querySelectorAll('.poster .qname')) if (q.getBoundingClientRect().height < 10) out.push('hidden quest name: ' + q.textContent);
            return out;
          })()`) as string[];
          assert.deepEqual(bad, [], `${scene} (${language})`);
        }
      }
      // A trophy banner on the title screen leaves the menu alone.
      await evalPage("G.go('title').then(() => G.showAchievementToast({ id: 'fit', title: { en: 'Fit' }, tier: 'gold' }))");
      assert.equal(await evalPage(`(() => {
        const a = document.getElementById('ach-toast').getBoundingClientRect(), m = document.querySelector('.title-menu').getBoundingClientRect();
        return a.right <= m.left || a.left >= m.right || a.bottom <= m.top || a.top >= m.bottom;
      })()`), true, "the banner sits beside the title menu");
    });
  } finally {
    server.close();
  }
});

test("two quick key presses open one screen, and a save point keeps the keyboard on any screen", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const { dir, store } = fullGuild("sp-screens-keys-");
  const server = await startPlay(dir, 0);
  const press = (key: string) => `window.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`;
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("Promise.all([G.go('party'), G.go('board')])");
      assert.equal(await evalPage("G.current()"), "board");
      assert.equal(await evalPage("document.querySelectorAll('.party-list').length"), 0, "the first screen isn't drawn under the second");

      await new Promise((r) => setTimeout(r, 700)); // the page treats its first moments of events as history
      const book = new CheckpointBook(store.chronicleDir);
      const cp = book.create({ battle: "b1", quest: "q1", turn: 1, hero: "aria", sha: "abcdef1234", commands: ["continue", "libra", "tag-in"], bench: [{ id: "mira", name: "Mira" }, { id: "cass", name: "Cass" }], lockable: [], statuses: [] });
      store.event({ type: "checkpoint", id: cp.id, hero: "aria", sha: cp.sha, commands: cp.commands, bench: cp.bench });
      const panel = "(document.querySelector('[role=alertdialog]') || {}).innerText || ''";
      await waitFor(async () => /Cass/.test(String(await evalPage(panel))), 8000, "the save-point window");
      const text = String(await evalPage(panel));
      assert.match(text, /TAG-IN · Mira/i);
      assert.doesNotMatch(text, /continue, libra/, "no raw command list");

      await evalPage("G.go('library')");
      await evalPage(press("ArrowDown")); await evalPage(press("ArrowDown")); await evalPage(press("ArrowDown"));
      await evalPage(press("Enter"));
      await waitFor(async () => book.get(cp.id)?.status === "decided", 5000, "the answer");
      assert.equal(book.get(cp.id)?.decision, "tag-in");
      assert.equal(book.get(cp.id)?.to, "cass", "the hero that was picked, not the first on the bench");
      await waitFor(async () => !(await evalPage("Boolean(document.querySelector('[role=alertdialog]'))")), 5000, "the window to close");
      // The Library's own menu answers the keyboard again.
      await evalPage(press("Enter"));
      await waitFor(async () => (await evalPage("G.current()")) === "town", 5000, "back to town");
    });
  } finally {
    server.close();
  }
});
