import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AskBook } from "../src/asks.ts";
import { questionFor } from "../src/question.ts";
import { Store } from "../src/store.ts";
import { addSpell, editSpell, encodeSpell, findSpell, makeSpell, openSpell, parseSpell, removeSpell, reportTrouble, spellHash, spellShelf, spellStamp, teach, writeSpell } from "../src/spells.ts";
import { startPlay } from "../src/play.ts";
import { loadConsent, rememberAlways } from "../src/forge/online-store.ts";
import { timeScreen } from "../scripts/speed.ts";
import { findChrome, skipBrowser, waitFor, withGame } from "./support/browser.ts";

test("screen waits expire even when a page never answers", { timeout: 3000 }, async () => {
  let calls = 0;
  await assert.rejects(waitFor(() => {
    calls++;
    return new Promise<boolean>(() => {});
  }, 50, "silent page"), /timed out waiting for silent page/);
  assert.equal(calls, 1, "no overlapping polls");
  await assert.rejects(waitFor(async () => { throw new Error("page closed"); }, 1000, "page"), /page closed/);
});

test("screen tests find system and per-user Chrome installs without requiring a browser on this machine", () => {
  const has = (file: string) => (candidate: string) => candidate === file;
  const win = { PROGRAMFILES: "C:\\Program Files", "PROGRAMFILES(X86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" };
  for (const root of Object.values(win)) {
    const chrome = root + "\\Google\\Chrome\\Application\\chrome.exe";
    assert.equal(findChrome(win, "win32", has(chrome)), chrome);
  }
  for (const root of ["/Applications", "/Users/a/Applications"]) {
    const chrome = root + "/Google Chrome.app/Contents/MacOS/Google Chrome";
    assert.equal(findChrome({ HOME: "/Users/a" }, "darwin", has(chrome)), chrome);
  }
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const chrome = "/usr/bin/" + name;
    assert.equal(findChrome({}, "linux", has(chrome)), chrome);
  }
  assert.equal(findChrome(win, "win32", () => false), undefined);
});

test("CHROME_BIN takes precedence and a missing executable skips the browser tests", () => {
  const custom = "D:\\Portable Apps\\chrome.exe";
  const env = { PROGRAMFILES: "C:\\Program Files", CHROME_BIN: custom };
  assert.equal(findChrome(env, "win32", () => true), custom);
  assert.equal(findChrome(env, "win32", (file) => file !== custom), undefined);
  assert.equal(findChrome({ CHROME_BIN: tmpdir() }, process.platform), undefined, "a directory is not a browser");
});

test("the quest board and battle screen draw enemy stages 0, 1, and 2", { skip: skipBrowser }, async () => {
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
      // Compare the same pose. The live canvas and the newly created
      // reference otherwise have different animation clocks.
      await evalPage("G.pref('reduce','on'); G.applyPrefs(); G.go('board')");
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

      await evalPage("G.cmd('battle', { id: 's2', expectedPlan: G.quest('s2').planKey, party: ['aria'] })");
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

test("the Art Forge shows three versions, keeps the one you pick, and opens the ready-made shelf", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-forge-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("((document.body && document.body.innerText) || '')"));
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      await evalPage("G.go('forge')");
      await waitFor(async () => /ART FORGE/.test(await text()), 5000, "the Art Forge");
      assert.match(await text(), /Free, and works offline/, "with no wired hero, your own words are the first choice");
      await evalPage("document.querySelector('#scene textarea').value = 'elf mage with a purple robe and an owl'");
      assert.equal(await press("FORGE"), true);
      await waitFor(async () => Number(await evalPage("document.querySelectorAll('.forge-takes button').length")) === 3, 8000, "three versions");
      await evalPage("document.querySelectorAll('.forge-takes button')[2].click()");
      assert.deepEqual(await evalPage("[...document.querySelectorAll('.forge-takes button')].map((b) => b.getAttribute('aria-pressed'))"), ["false", "false", "true"]);
      assert.equal(await press("SAVE TO GUILD"), true);
      await waitFor(async () => existsSync(join(store.root, "custom-art", "heroes")), 8000, "the saved hero");
      assert.equal(readdirSync(join(store.root, "custom-art", "heroes")).length, 1);
      assert.equal(await press("READY-MADE"), true);
      await waitFor(async () => Number(await evalPage("document.querySelectorAll('.forge-takes button').length")) === 8, 8000, "the shelf");
      const overflow = await evalPage("(() => { const s = document.querySelector('#scene').getBoundingClientRect(); return [...document.querySelectorAll('.forge-takes button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right; }); })()");
      assert.match(await text(), /page 1 of 3/, "the page numbers are filled in");
      assert.equal(overflow, true, "the shelf stays inside the screen");

      // Opening the free way sends nothing by itself. Offline stays the default until Settings opts in.
      assert.equal(await press("ONLINE (YOUR KEY)"), true);
      await waitFor(async () => /Online painters are off/.test(await text()), 5000, "the online way stays off");
      assert.equal(await evalPage("document.getElementById('forge-horde')"), null, "AI Horde is not a tick on the forge");
      assert.equal(await press("OPEN SETTINGS"), true);
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-online-win')")), 5000, "online painter settings");
      assert.match(await text(), /Off by default/);
    });
  } finally {
    server.close();
  }
});

test("a saved Cloudflare account can be replaced or removed, and consent gives the keyboard back", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-forge-key-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("api.cloudflare.com")) throw new Error("the consent test must not send");
    return real(input, init);
  }) as typeof fetch;
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("((document.body && document.body.innerText) || '')"));
      const key = (name: string) => evalPage(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(name)}, bubbles: true }))`);
      await evalPage("G.cmd('freeKey', { account: '0123456789abcdef0123456789abcdef', token: 'cf-secret-token' }).then(() => G.cmd('freePrefs', { online: true, cloudflare: true })).then(() => G.refresh())");
      await evalPage("G.go('settings', { from: 'town', painters: true })");
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-cf-replace')")), 5000, "the replace control");
      assert.equal(await evalPage("document.getElementById('forge-cf-account')"), null, "the saved token is not shown again");
      assert.match(await text(), /REPLACE CLOUDFLARE ACCOUNT/);
      assert.match(await text(), /REMOVE CLOUDFLARE ACCOUNT/);
      await evalPage("document.getElementById('forge-cf-replace').click()");
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-cf-account')")), 5000, "the replacement fields");
      await evalPage("document.getElementById('forge-cf-keep').click()");
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-cf-remove')")), 5000, "the saved account again");
      await evalPage("document.getElementById('forge-cf-remove').click()");
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-cf-account')")) && !await evalPage("document.getElementById('forge-cf-remove')"), 5000, "the account form after removal");
      assert.equal(await evalPage("G.state.forgeOnline.hasCloudflareKey"), false);

      await evalPage("G.cmd('freeKey', { account: '0123456789abcdef0123456789abcdef', token: 'cf-secret-token' }).then(() => G.refresh()).then(() => G.go('forge', { mode: 'free' }))");
      await waitFor(async () => /ONLINE \(YOUR KEY\)/.test(await text()), 5000, "the forge");
      await evalPage("document.querySelector('#scene textarea').value = 'elf mage with a lantern'");
      const before = String(await evalPage("[...document.querySelectorAll('#scene .menu button.sel')].map((b) => b.textContent).join('|')"));
      await evalPage("(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes('FORGE')); b.click(); })()");
      await waitFor(async () => Boolean(await evalPage("document.getElementById('forge-consent-win')")), 8000, "the consent window");
      await key("ArrowDown");
      assert.equal(await evalPage("document.querySelector('#forge-consent-win button.sel').textContent"), "ALWAYS FOR THIS SERVICE");
      await key("ArrowDown");
      await key("Enter");
      await waitFor(async () => !await evalPage("document.getElementById('forge-consent-win')"), 5000, "consent closed");
      await waitFor(async () => /Cancelled/.test(await text()), 5000, "nothing sent");
      await key("ArrowDown");
      const after = String(await evalPage("[...document.querySelectorAll('#scene .menu button.sel')].map((b) => b.textContent).join('|')"));
      assert.notEqual(after, before, "arrow keys move the forge menu again");
    });
  } finally {
    globalThis.fetch = real;
    server.close();
  }
});

test("an always answer for a painter can be taken back in Settings, one service at a time", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-always-"));
  const store = new Store(dir);
  store.init();
  rememberAlways(store.root, "cloudflare"); rememberAlways(store.root, "horde");
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const there = (id: string) => evalPage(`Boolean(document.getElementById('forge-ask-${id}'))`);
      await evalPage("G.cmd('freePrefs', { online: true, horde: true }).then(() => G.go('settings', { from: 'town', painters: true }))");
      await waitFor(async () => await there("horde") === true && await there("cloudflare") === true, 8000, "both buttons, also for a service that is off");
      await evalPage("document.getElementById('forge-ask-horde').click()");
      await waitFor(async () => await there("horde") === false, 8000, "the horde button to go");
      assert.equal(await there("cloudflare"), true, "the other answer stays");
      assert.deepEqual(loadConsent(store.root).always, { cloudflare: true });
      assert.equal(await evalPage("G.state.forgeOnline.horde"), true, "the painter itself stays on");
    });
  } finally { server.close(); }
});

test("the browser screens draw the title, town, party, battle and world map", { skip: skipBrowser }, async () => {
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
      assert.match(String(await evalPage("((document.body && document.body.innerText) || '')")), /CONTINUE|NEW GAME/);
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

      // G.go resolves while the world map is still loading. Make the gap observable.
      await evalPage(`(() => {
        const api = G.api;
        G.api = async (...args) => {
          if (args[0] === '/api/world-map') {
            G.api = api;
            await new Promise(resolve => setTimeout(resolve, 150));
          }
          return api(...args);
        };
      })()`);
      assert.ok(await timeScreen(evalPage, "worldmap") >= 140, "map timing includes the delayed response");
      assert.equal(await evalPage("G.current() === 'worldmap' && !!G.sceneEl.querySelector('canvas.px')"), true);
    });
  } finally {
    server.close();
  }
});

test("settings show Sound Effects controls and battle/settings HUDs clear the knowledge bar", { skip: skipBrowser }, async () => {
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

test("four-hero battle HUD, Japanese settings, and battle facing stay inside their frames", { skip: skipBrowser }, async () => {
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
      assert.match(ja, /知識レベル：エンジニア/);
      assert.match(ja, /戦闘スピード/);
      assert.match(ja, /ふつう/);
      assert.match(ja, /はやい/);
      assert.doesNotMatch(ja, /Knowledge level: Engineer/);
      assert.doesNotMatch(ja, /セーブポイントで止まる/);
      const wraps = await evalPage(`(() => {
        return [...document.querySelectorAll('.settings-row .h1')].every((n) => n.scrollHeight <= n.clientHeight + 1);
      })()`);
      assert.equal(wraps, true, "Japanese settings labels sit on one line");

      await evalPage("G.cmd('settings', { playStyle: 'story', checkpoints: false })");
      await evalPage("G.refresh().then(() => G.cmd('battle', { id: 'q-long', expectedPlan: G.quest('q-long').planKey, party: ['aria', 'rook', 'mira', 'cass'] }))");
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

test("battle enemies keep headroom under the Quest box and above the party panel", { skip: skipBrowser }, async () => {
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
      await evalPage("G.refresh().then(() => G.cmd('battle', { id: 'q-gob', expectedPlan: G.quest('q-gob').planKey, party: ['aria', 'rook', 'mira', 'cass'] }))");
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

test("Japanese battle HUD and Settings BGM controls stay translated and inside their frames", { skip: skipBrowser }, async () => {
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
      await evalPage("G.refresh().then(() => G.cmd('battle', { id: 'q-ja', expectedPlan: G.quest('q-ja').planKey, party: ['aria', 'rook', 'mira', 'cass'] }))");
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


test("a retreat and a critical failure get their own heading, and trophy banners wait their turn", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-result-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const server = await startPlay(dir, 0);
  const heading = "(document.querySelector('.battle-result .h2') || {}).textContent || ''";
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.go('battle')");
      for (const [language, outcome, expected] of [["en", "retreat", /^RETREAT$/], ["en", "critical", /^CRITICAL FAILURE$/], ["en", "defeat", /DEFEAT/], ["ja", "retreat", /^撤退$/]] as const) {
        await evalPage(`G.cmd('settings', { language: '${language}' }).then(() => G.go('battle'))`);
        store.event({ type: "battle_start", battle: `b-${outcome}-${language}`, quest: { id: "q1", name: "Login crashes", kind: "slime", level: 1, hp: 2, maxHp: 2 }, party: ["aria"] });
        store.event({ type: "verdict", outcome, correctness: 0.5, hp: 1, maxHp: 2, judgedBy: "tests" });
        store.event({ type: "battle_end", outcome, xp: { aria: 3 }, promotions: [] });
        await waitFor(async () => expected.test(String(await evalPage(heading))), 8000, `the ${outcome} heading (${language})`);
      }

      await evalPage("G.showAchievementToast({ id: 'one', title: { en: 'First' }, tier: 'gold' }); G.showAchievementToast({ id: 'two', title: { en: 'Second' }, tier: 'gold' }); G.showAchievementToast({ id: 'one', title: { en: 'First' }, tier: 'gold' })");
      const banner = "(document.querySelector('#ach-toast .h1') || {}).textContent || ''";
      const first = String(await evalPage(banner));
      const seen = new Set<string>([first]);
      await waitFor(async () => { const now = String(await evalPage(banner)); if (now) seen.add(now); return now === "Second"; }, 16000, "the second banner");
      assert.ok(seen.has("First") && seen.has("Second"), "each banner is shown, one after another: " + [...seen].join(", "));
      assert.equal(await evalPage("document.querySelectorAll('.ach-toast').length"), 1, "never two banners at once");
    });
  } finally {
    server.close();
  }
});

test("a new project is asked where it should live, and staying here goes to town", { skip: skipBrowser }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-home-"));
  new Store(dir).init();
  const game = await startPlay(dir);
  try {
    await withGame(game.url, async (evalPage) => {
      const press = async (label: string) => await evalPage(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      const text = async () => String(await evalPage("document.getElementById('scene').innerText"));
      await waitFor(async () => (await press("NEW GAME")) === true, 5000, "the title menu");
      assert.equal(await press("Skip the tour"), true);
      await waitFor(async () => /WHERE SHOULD THIS PROJECT LIVE/.test(await text()), 5000, "the question");
      await waitFor(async () => (await press("ONLY ON THIS COMPUTER")) === true, 30000, "the answers");
      await waitFor(async () => (await evalPage("G.current()")) === "town", 5000, "the town");
      // G.current() changes before the new state has arrived.
      await waitFor(async () => (await evalPage("G.state.askHome")) === false, 5000, "the answer to be remembered");
      await evalPage("G.cmd('settings', { language: 'ja' }).then(() => G.go('home', { from: 'settings' }))");
      await waitFor(async () => /どこに置きますか/.test(await text()), 5000, "the question in Japanese");
    });
  } finally { game.close(); }
});

test("coming back to the same spell keeps the half-written draft", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-draft-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-draft-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const made = await evalPage("G.cmd('makeSpell', { draft: { title: 'Quiet Hands', plain: 'Changes little.', body: 'Change one thing.' } })") as { id: string };
      await evalPage("G.refresh()");
      await evalPage(`G.go('library', { spell: '${made.id}' })`);
      await waitFor(async () => /EDIT/.test(String(await evalPage("document.body.innerText"))), 8000, "the edit button");
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      assert.equal(await press("EDIT"), true);
      await waitFor(async () => Boolean(await evalPage("document.querySelector('.lib-field')")), 5000, "the draft");
      await evalPage(`(() => { const f = [...document.querySelectorAll('.lib-field')].at(-1); f.value = 'Keep this draft.'; f.dispatchEvent(new Event('input')); })()`);
      await evalPage(`G.go('library', { spell: '${made.id}' })`);
      await waitFor(async () => /EDIT/.test(String(await evalPage("document.body.innerText"))), 5000, "the spell page again");
      assert.equal(await press("EDIT"), true);
      await waitFor(async () => Boolean(await evalPage("[...document.querySelectorAll('.lib-field')].some((f) => f.value === 'Keep this draft.')")), 5000, "the draft to still be there");
      // Another window saves its own words first. The draft stays, and goes on the shelf once the player has read the new text.
      const kept = () => findSpell(store.root, made.id);
      editSpell(store.root, made.id, { title: "Quiet Hands", plain: "Changes little.", body: "From the other window." });
      assert.equal(await press("KEEP"), true);
      await waitFor(async () => /changed while you were reading/.test(String(await evalPage("document.body.innerText"))), 5000, "the reason");
      assert.deepEqual([kept().body, kept().version], ["From the other window.", "2"]);
      await evalPage(`G.go('library', { spell: '${made.id}' })`);
      await waitFor(async () => /From the other window/.test(String(await evalPage("document.body.innerText"))), 5000, "the new text");
      assert.equal(await press("EDIT"), true);
      await waitFor(async () => Boolean(await evalPage("[...document.querySelectorAll('.lib-field')].some((f) => f.value === 'Keep this draft.')")), 5000, "the draft again");
      assert.equal(await press("KEEP"), true);
      await waitFor(async () => kept().version === "3", 5000, "the third version");
      assert.equal(kept().body, "Keep this draft.");
    });
  } finally {
    server.close();
  }
});

test("a half-written draft never goes over another spell that has its ID, or over words the player hasn't read", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-other-draft-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-other-draft-")), store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("document.body.innerText")), shows = (re: RegExp, what: string) => waitFor(async () => re.test(await text()), 8000, what);
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      const fields = async () => await evalPage("[...document.querySelectorAll('.lib-field')].map((f) => f.value)") as string[];
      const write = (words: string) => evalPage(`(() => { const f = [...document.querySelectorAll('.lib-field')].at(-1); f.value = ${JSON.stringify(words)}; f.dispatchEvent(new Event('input')); })()`);
      const open = async (id: string, words: RegExp) => { await evalPage(`G.go('library', { spell: '${id}' })`); await shows(words, "the spell's page"); };
      const replace = (id: string, draft: { title: string; plain: string; body: string }) => {
        const world = store.load();
        removeSpell(store.root, world, id, spellStamp(findSpell(store.root, id)));
        const next = makeSpell(store.root, draft);
        assert.equal(next.id, id);
        return next;
      };
      await evalPage("G.cmd('settings', { language: 'en', knowledge: 'engineer' })");

      // A change to one's own spell, half written when another spell takes its ID.
      const first = makeSpell(store.root, { title: "Notes", plain: "Temporary.", body: "Old text." }), file = join(store.root, "spells", `${first.id}.md`);
      await open(first.id, /Old text/); assert.equal(await press("EDIT"), true);
      await waitFor(async () => (await fields()).includes("Old text."), 5000, "the editor");
      await write("Old text, half changed.");
      const next = replace(first.id, { title: "Notes", plain: "A finished guide.", body: "Keep this finished guide." }), bytes = readFileSync(file, "utf8");
      await open(first.id, /Keep this finished guide/); assert.equal(await press("EDIT"), true);
      await shows(/another spell half written/, "the question");
      assert.equal(await press("GO ON WRITING"), true);
      await waitFor(async () => (await fields()).includes("Old text, half changed."), 5000, "the older draft");
      assert.equal(await press("KEEP"), true);
      await shows(/changed while you were reading/, "the reason");
      assert.equal(readFileSync(file, "utf8"), bytes); assert.ok((await fields()).includes("Old text, half changed."), "the draft is still there to copy");
      // Starting over gives the spell on the page, and that one can be changed.
      await open(first.id, /Keep this finished guide/); assert.equal(await press("EDIT"), true);
      await shows(/another spell half written/, "the question again");
      assert.equal(await press("START THE NEW ONE"), true);
      await waitFor(async () => (await fields()).includes("Keep this finished guide."), 5000, "the newer spell in the editor");
      await write("Keep this guide, finished twice."); assert.equal(await press("KEEP"), true);
      await waitFor(async () => findSpell(store.root, first.id).version === "2", 5000, "the change");
      assert.deepEqual([findSpell(store.root, first.id).key, findSpell(store.root, first.id).body], [next.key, "Keep this guide, finished twice."]);

      // A version of a friend's spell, half written when another spell takes that one's ID.
      const friends = addSpell(store.root, encodeSpell(parseSpell("---\nname: guide\ntitle: Guide\ndescription: A friend's.\nauthor: Mika\n---\n\nWalk slowly.\n")));
      await open(friends.id, /Walk slowly/); assert.equal(await press("MAKE YOUR OWN"), true);
      await shows(/WRITE IT MYSELF/, "the first step"); await write("For the dark.");
      const other = replace(friends.id, { title: "Guide", plain: "Another.", body: "Stand still." });
      await open(friends.id, /Stand still/); assert.equal(await press("EDIT"), true);
      await shows(/another spell half written/, "the question when only a wish is written");
      assert.equal(await press("GO ON WRITING"), true);
      await waitFor(async () => (await fields()).includes("For the dark."), 5000, "the wish");
      assert.equal(await press("WRITE IT MYSELF"), true);
      await waitFor(async () => (await fields()).includes("Walk slowly."), 5000, "the version");
      await write("Walk slowly and look up.");
      const own = replace(friends.id, { title: "Guide", plain: "Mine.", body: "Run." });
      await open(friends.id, /Run\./); assert.equal(await press("EDIT"), true);
      await shows(/another spell half written/, "the question for a version");
      assert.equal(await press("START THE NEW ONE"), true); assert.notEqual(own.key, other.key);
      await waitFor(async () => (await fields()).includes("Run."), 5000, "the newer spell, not the version");
      await write("Run, then rest.");

      // The stars show a spell without its text. Going back to the draft from there doesn't count as reading it.
      editSpell(store.root, own.id, { title: "Guide", plain: "Mine.", body: "From the other window." });
      await evalPage(`G.go('library', { page: 'sky', spell: '${own.id}' })`);
      await waitFor(async () => (await press("MAKE YOUR OWN")) === true, 8000, "the stars");
      // The draft is a change and this asks for a version, so the game asks first.
      await waitFor(async () => (await press("GO ON WRITING")) === true, 5000, "the question among the stars");
      await waitFor(async () => (await fields()).includes("Run, then rest."), 5000, "the draft from the stars");
      assert.equal(await press("KEEP"), true);
      await shows(/changed while you were reading/, "the reason for the draft from the stars");
      assert.deepEqual([findSpell(store.root, own.id).body, findSpell(store.root, own.id).version], ["From the other window.", "2"]);
    });
  } finally {
    server.close();
  }
});

/** A guild in the browser, with the Library's buttons pressed by what they are called in the player's language. */
async function inTheLibrary(name: string, work: (at: { store: Store; evalPage: (code: string) => Promise<unknown>; press: (key: string) => Promise<void>; shows: (key: string) => Promise<void>; seen: (words: string) => Promise<void>; fields: () => Promise<string[]>; write: (words: string, field?: number) => Promise<unknown>; text: () => Promise<string>; hold: (command: string) => Promise<() => Promise<unknown>>; shut: () => Promise<string[]> }) => Promise<void>): Promise<void> {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), `sp-screens-${name}-cfg-`));
  const dir = mkdtempSync(join(tmpdir(), `sp-screens-${name}-`)), store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("document.querySelector('#scene').innerText"));
      const button = (key: string) => `[...document.querySelectorAll('#scene button, dialog[open] button')].find((x) => x.textContent.includes(G.t('${key}', { spell: '' })))`;
      await work({
        store, evalPage, text,
        press: (key) => waitFor(async () => (await evalPage(`(() => { const b = ${button(key)}; if (!b || b.disabled) return false; b.click(); return true; })()`)) === true, 8000, `the button ${key}`),
        shows: (key) => waitFor(async () => (await evalPage(`document.querySelector('#scene').innerText.includes(G.t('${key}'))`)) === true, 8000, key),
        seen: (words) => waitFor(async () => (await text()).includes(words), 8000, words),
        fields: async () => await evalPage("[...document.querySelectorAll('.lib-field')].map((f) => f.value)") as string[],
        write: (words, field = -1) => evalPage(`(() => { const f = [...document.querySelectorAll('.lib-field')].at(${field}); f.value = ${JSON.stringify(words)}; f.dispatchEvent(new Event('input')); })()`),
        // The next answer to this command waits, as it does when another window is using the shelf. What was sent stays as it was.
        hold: async (command) => {
          await evalPage(`(() => { const real = G.cmd; window.sent = 0; window.goOn = null; G.cmd = (c, a) => { if (c !== '${command}') return real.call(G, c, a); window.sent++; if (window.goOn) return real.call(G, c, a); const as = JSON.parse(JSON.stringify(a)); return new Promise((done, no) => { window.goOn = () => { G.cmd = real; return real.call(G, c, as).then(done, no); }; }); }; })()`);
          return async () => { await evalPage("window.goOn().then(() => 1)"); };
        },
        // What can't be changed or pressed now: fields by their number, buttons by their words.
        shut: async () => await evalPage("[...document.querySelectorAll('.lib-field')].map((f, i) => f.disabled ? 'field ' + i : '').concat([...document.querySelectorAll('#scene .menu button')].map((b) => b.disabled ? b.textContent : '')).filter(Boolean)") as string[],
      });
    });
  } finally {
    server.close();
  }
}

test("mending a spell makes a version and leaves the spell alone, also when a change to it is half written", { skip: skipBrowser }, () => inTheLibrary("mend", async ({ store, evalPage, press, shows, seen, fields, write, text }) => {
  const shelf = join(store.root, "spells"), bytes = (id: string) => readFileSync(join(shelf, `${id}.md`), "utf8");
  const failing = (id: string) => { const world = store.load(); for (let n = 1; n <= 5; n++) reportTrouble(world, findSpell(store.root, id), `Problem ${n}`); store.save(world); };
  const open = async (id: string, words: string) => { await evalPage(`G.go('library', { spell: '${id}' })`); await seen(words); };
  const has = (words: string, what: string) => waitFor(async () => (await fields()).includes(words), 8000, what);
  const keepsVersion = async (id: string, body: string) => {
    // From the wizard's first step to a version on the shelf, without an AI.
    await waitFor(async () => (await fields()).some((x) => x.includes("Problem 5")), 8000, "what went wrong");
    await press("lib.alone"); await has(findSpell(store.root, id).body, "the text to start from");
    await write("It says when to stop.", 1); await write(body);
    const before = bytes(id), old = findSpell(store.root, id);
    await press("lib.keep"); await waitFor(async () => existsSync(join(shelf, `${id}-i.md`)), 8000, "the version");
    const child = findSpell(store.root, `${id}-i`);
    assert.deepEqual([child.body, child.parent, child.mark], [body, { key: old.key, version: old.version }, "I"]); assert.notEqual(child.key, old.key);
    assert.equal(bytes(id), before);
    await seen(body);
  };
  await evalPage("G.cmd('settings', { language: 'en', knowledge: 'engineer' })");

  // With nothing half written there is no question.
  const plain = makeSpell(store.root, { title: "Lists", plain: "A plain one.", body: "Write a list first." });
  failing(plain.id);
  await open(plain.id, "Write a list first."); await press("lib.mend");
  await keepsVersion(plain.id, "Write a short list first.");

  // A change is half written, another window saves the finished text, and that one fails in battle.
  const made = makeSpell(store.root, { title: "Notes", plain: "A complete draft.", body: "Keep these original notes." });
  await open(made.id, "Keep these original notes."); await press("lib.edit");
  await has("Keep these original notes.", "the editor"); await write("Earlier ideas for a revision."); await press("back");
  editSpell(store.root, made.id, { title: "Notes", plain: "Updated notes.", body: "Keep the finished manuscript." });
  failing(made.id);
  const finished = bytes(made.id), same = () => { const s = findSpell(store.root, made.id); assert.deepEqual([bytes(made.id), s.key, s.version], [finished, made.key, "2"]); };
  const mend = async () => { await open(made.id, "Keep the finished manuscript."); await press("lib.mend"); await shows("lib.sayingHalf"); };

  // The question says that a change to Notes is waiting. Going back loses nothing.
  await mend(); assert.match(await text(), /EDIT\s+Notes/);
  await press("back"); await press("lib.goOn"); await has("Earlier ideas for a revision.", "the change after going back"); same();
  // Going on is still the change, and it can't go over the newer text.
  await mend(); await press("lib.goOn"); await has("Earlier ideas for a revision.", "the change");
  await shows("lib.edit"); await press("lib.keep");
  await waitFor(async () => /changed while you were reading/.test(String(await evalPage("document.body.innerText"))), 8000, "the reason"); same();
  assert.ok((await fields()).includes("Earlier ideas for a revision."));
  // Starting the new one is a version.
  await mend(); await press("lib.startOver"); await keepsVersion(made.id, "Keep the manuscript, mended."); same();
  assert.deepEqual(readdirSync(shelf).filter((f) => f.startsWith("notes")).sort(), ["notes-i.md", "notes.md"]);

  // The other way round: a version is half written, and the player wants to change the spell itself.
  const other = makeSpell(store.root, { title: "Plans", plain: "Mine.", body: "Plan twice." });
  await evalPage(`G.go('library', { page: 'sky', spell: '${other.id}' })`); await press("lib.own");
  await press("lib.alone"); await has("Plan twice.", "the version"); await write("Plan three times.");
  await open(other.id, "Plan twice."); await press("lib.edit"); await shows("lib.sayingHalf");
  assert.match(await text(), /Your own Plans/);
  await press("lib.goOn"); await has("Plan three times.", "the version again");
  await open(other.id, "Plan twice."); await press("lib.edit"); await press("lib.startOver"); await has("Plan twice.", "the change");
  await write("Plan once."); await press("lib.keep");
  await waitFor(async () => findSpell(store.root, other.id).body === "Plan once.", 8000, "the change on the shelf");
  assert.equal(existsSync(join(shelf, "plans-i.md")), false);
}));

test("a written wish goes only when the player starts something new, whatever it was for", { skip: skipBrowser }, () => inTheLibrary("wish", async ({ store, evalPage, press, shows, seen, fields, write }) => {
  const notes = makeSpell(store.root, { title: "Notes", plain: "Mine.", body: "Take notes." });
  const open = async (id: string) => { await evalPage(`G.go('library', { spell: '${id}' })`); await seen(findSpell(store.root, id).body.split("\n").filter(Boolean).at(-1)!.replace(/^[-#\d. ]+/, "").slice(0, 30)); };
  const step = (want: string[], what: string) => waitFor(async () => JSON.stringify(await fields()) === JSON.stringify(want), 8000, what);
  for (const [language, knowledge, wish] of [["en", "engineer", "For each failure, keep the first useful clue.\nAdd a short note that explains how to repeat the check."], ["ja", "beginner", "失敗したら、最初の手がかりを残す。\n確かめ方も短く書く。"]] as const) {
    await evalPage(`G.cmd('settings', { language: '${language}', knowledge: '${knowledge}' })`);
    const begin = {
      "a version of another spell": async () => { await open("trap-sense"); await press("lib.own"); },
      "a new spell": async () => { await evalPage("G.go('library')"); await press("lib.make"); },
    };
    const turn = {
      "a version of another spell": async () => { await open(notes.id); await press("lib.edit"); },
      "a new spell": async () => { await open("trap-sense"); await press("lib.own"); },
    };
    for (const from of ["a version of another spell", "a new spell"] as const) {
      const at = `${language}, ${from}`;
      await begin[from](); await step([""], `an empty wish (${at})`); await write(wish);
      // Going back, at the question too, keeps every word, and so does going on.
      await press("back"); await press("lib.goOn"); await step([wish], `the wish after a walk (${at})`);
      await turn[from](); await shows("lib.sayingHalf"); await seen(wish.split("\n")[1]!);
      await press("back"); await press("lib.goOn"); await step([wish], `the wish after going back (${at})`);
      await turn[from](); await shows("lib.sayingHalf"); await press("lib.goOn"); await step([wish], `the wish after going on (${at})`);
      // Only starting the new one gives it up.
      await turn[from](); await shows("lib.sayingHalf"); await press("lib.startOver");
      if (from === "a new spell") await step([""], `a new wish (${at})`); else await waitFor(async () => (await fields()).includes("Take notes."), 8000, `the editor (${at})`);
      await press("lib.throwAway"); if (knowledge === "beginner" && from !== "a new spell") await press("sideGuide.discardYes");
      // A wish with nothing in it is no reason to ask.
      for (const blank of ["", "  \n "]) {
        await begin[from](); await waitFor(async () => (await fields()).length === 1, 8000, `the wish (${at})`); await write(blank);
        await turn[from](); await waitFor(async () => (await fields()).length > 0, 8000, `no question for an empty wish (${at})`);
        await press("lib.throwAway"); if (knowledge === "beginner" && from !== "a new spell") await press("sideGuide.discardYes");
      }
    }
  }
}));

test("while a spell is being kept nothing on its page can be changed, and a refusal opens it again", { skip: skipBrowser }, () => inTheLibrary("keeping", async ({ store, evalPage, press, seen, fields, write, hold, shut, text }) => {
  await evalPage("G.cmd('settings', { language: 'en', knowledge: 'engineer' })");
  const notes = makeSpell(store.root, { title: "Notes", plain: "Mine.", body: "Old text." }), body = () => findSpell(store.root, notes.id).body;
  const edit = async (from: string, to: string) => { await evalPage(`G.go('library', { spell: '${notes.id}' })`); await seen(from); await press("lib.edit"); await waitFor(async () => (await fields()).includes(from), 8000, "the editor"); await write(to); };
  const all = ["field 0", "field 1", "field 2", "KEEP IT", "TRY IT", "THROW AWAY"];

  await edit("Old text.", "Saved words.");
  assert.deepEqual(await shut(), []);
  let goOn = await hold("makeSpell");
  await press("lib.keep"); assert.deepEqual(await shut(), all);
  // The page is drawn again when the player comes back to it. It's still shut.
  await press("back"); await press("lib.goOn"); await waitFor(async () => (await fields()).includes("Saved words."), 8000, "the page again"); assert.deepEqual(await shut(), all);
  await goOn(); await seen("Saved words."); await waitFor(async () => (await fields()).length === 0, 8000, "the spell's page"); assert.equal(body(), "Saved words.");

  // Another window saves first, so this one is refused.
  await edit("Saved words.", "Words that are refused.");
  editSpell(store.root, notes.id, { title: "Notes", plain: "Mine.", body: "From the other window." });
  goOn = await hold("makeSpell");
  await press("lib.keep"); assert.deepEqual(await shut(), all);
  await goOn().catch(() => 0);
  await waitFor(async () => (await shut()).length === 0, 8000, "the page to open again");
  assert.deepEqual([await fields(), body()], [["Notes", "Mine.", "Words that are refused."], "From the other window."]);
  await press("lib.throwAway");

  // Pressing twice keeps one version.
  await evalPage("G.go('library', { page: 'sky', spell: 'trap-sense' })"); await press("lib.own"); await press("lib.alone");
  await waitFor(async () => (await fields()).length === 3, 8000, "the version"); await write("Shorter.", 1); await write("Look at the exits.");
  await evalPage("(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes(G.t('lib.keep'))); b.click(); b.click(); })()");
  await seen("Look at the exits."); await waitFor(async () => (await fields()).length === 0, 8000, "the version's page");
  assert.match(await text(), /Trap Sense I\b/);
  assert.deepEqual(readdirSync(join(store.root, "spells")).filter((f) => f.endsWith(".md")).sort(), ["notes.md", "trap-sense-i.md"]);
}));

test("walking away while a spell is being kept loses nothing that is written next", { skip: skipBrowser }, () => inTheLibrary("walking", async ({ store, evalPage, press, shows, seen, fields, write, hold, shut }) => {
  await evalPage("G.cmd('settings', { language: 'en', knowledge: 'engineer' })");
  const notes = makeSpell(store.root, { title: "Notes", plain: "Mine.", body: "Old text." }), lists = makeSpell(store.root, { title: "Lists", plain: "Mine.", body: "List first." });
  const body = (id: string) => findSpell(store.root, id).body, scene = async () => await evalPage("G.current()");
  const open = async (id: string) => { await evalPage(`G.go('library', { spell: '${id}' })`); await seen(body(id)); await press("lib.edit"); };
  const edit = async (to: string) => { await open(notes.id); await waitFor(async () => (await fields()).includes(body(notes.id)), 8000, "the editor"); await write(to); };
  const other = async (id: string, text: string) => editSpell(store.root, id, { title: "Notes", plain: "Mine.", body: text });

  // To another spell. The first one can't be given up before it is known to be safe, and then the other one opens.
  await edit("Saved words."); let goOn = await hold("makeSpell"); await press("lib.keep");
  await open(lists.id); await shows("lib.sayingHalf"); assert.deepEqual(await shut(), ["START THE NEW ONE"]);
  await goOn(); await waitFor(async () => (await fields()).includes("List first."), 8000, "the other spell");
  assert.equal(body(notes.id), "Saved words."); assert.deepEqual(await shut(), []);
  await write("Much new text for Lists."); await press("back"); await press("lib.goOn");
  await waitFor(async () => (await fields()).includes("Much new text for Lists."), 8000, "the new words"); await press("lib.keep");
  await waitFor(async () => body(lists.id) === "Much new text for Lists.", 8000, "the other spell on the shelf");
  await seen("Much new text for Lists."); await waitFor(async () => (await fields()).length === 0, 8000, "its page");

  // The same, but the first one is refused: it is still there, and the player chooses.
  await edit("Words that are refused."); await other(notes.id, "From the other window.");
  goOn = await hold("makeSpell"); await press("lib.keep"); await open(lists.id); await shows("lib.sayingHalf");
  await goOn().catch(() => 0); await waitFor(async () => (await shut()).length === 0 && (await evalPage("document.querySelectorAll('#scene .menu button').length")) === 3, 8000, "the choice");
  await press("lib.goOn"); await waitFor(async () => (await fields()).includes("Words that are refused."), 8000, "the refused words"); await press("lib.throwAway");

  // To town: nobody is pulled back, whether the spell is kept or refused.
  await edit("Kept from town."); goOn = await hold("makeSpell"); await press("lib.keep");
  await evalPage("G.go('town')"); await waitFor(async () => (await scene()) === "town", 8000, "the town"); await goOn();
  await new Promise((done) => setTimeout(done, 300)); assert.deepEqual([await scene(), body(notes.id)], ["town", "Kept from town."]);
  await edit("Refused from town."); await other(notes.id, "From the other window again.");
  goOn = await hold("makeSpell"); await press("lib.keep"); await evalPage("G.go('town')"); await waitFor(async () => (await scene()) === "town", 8000, "the town"); await goOn().catch(() => 0);
  await new Promise((done) => setTimeout(done, 300)); assert.equal(await scene(), "town");
  await evalPage("G.go('library')"); await press("lib.goOn"); await waitFor(async () => (await fields()).includes("Refused from town."), 8000, "the words that were refused"); assert.deepEqual(await shut(), []);
}));

test("the wish stays in sight while the player writes the spell", { skip: skipBrowser }, () => inTheLibrary("sight", async ({ store, evalPage, press, seen, fields, write, text }) => {
  for (const [language, knowledge, wish] of [["en", "engineer", "They change five files.\nI asked for one small fix."], ["ja", "beginner", "小さな修正だけでいい。\n大きく変えないこと。"]] as const) {
    await evalPage(`G.cmd('settings', { language: '${language}', knowledge: '${knowledge}' })`);
    const inSight = async (where: string) => { for (const line of wish.split("\n")) assert.ok((await text()).includes(line), `${language}, ${where}: ${line}`); };
    for (const begin of ["a new spell", "a version"] as const) {
      if (begin === "a new spell") { await evalPage("G.go('library')"); await press("lib.make"); } else { await evalPage("G.go('library', { page: 'sky', spell: 'trap-sense' })"); await press("lib.own"); }
      await waitFor(async () => (await fields()).length === 1, 8000, "the wish"); await write(wish); await press("lib.alone");
      await waitFor(async () => (await fields()).length === 3, 8000, "the draft"); await inSight(begin);
      assert.ok(!(await fields()).some((x) => x.includes(wish)), "the wish is no part of the spell");
      await press("back"); await press("lib.goOn"); await waitFor(async () => (await fields()).length === 3, 8000, "the draft again"); await inSight(`${begin}, after Back`);
      if (begin === "a version") {
        // It is still there when the player is asked about throwing it away.
        await press("lib.throwAway"); if (knowledge === "beginner") { await inSight("the question"); await press("sideGuide.discardYes"); }
        continue;
      }
      const title = `Small steps ${language}`;
      await write(title, 0); await write("Change one thing at a time."); await press("lib.keep"); await seen("Change one thing at a time.");
      await waitFor(async () => (await fields()).length === 0, 8000, "the spell's page");
      const made = readdirSync(join(store.root, "spells")).find((f) => f.startsWith(`small-steps-${language}`))!;
      assert.ok(!readFileSync(join(store.root, "spells", made), "utf8").includes(wish.split("\n")[0]!));
    }
  }
}));

test("the answers to the wizard come along to a spell he found, and a late one replaces nothing", { skip: skipBrowser }, () => inTheLibrary("answers", async ({ store, evalPage, press, shows, seen, fields, write, hold, text }) => {
  // A hero who could speak for the wizard. His answers come from this test, so no AI runs.
  const world = store.load();
  world.party.push({ id: "aria", name: "Aria", adapter: "claude-code", job: "mage", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(world);
  const lists = makeSpell(store.root, { title: "Lists", plain: "Mine.", body: "List first." }), notes = makeSpell(store.root, { title: "Notes", plain: "Mine.", body: "Take notes." });
  await evalPage("G.cmd('settings', { language: 'en', knowledge: 'engineer' })");
  await evalPage(`(() => { const real = G.cmd; window.asked = []; G.cmd = (c, a) => { if (c !== 'askWizard') return real.call(G, c, a); window.asked.push(JSON.parse(JSON.stringify(a.ask))); return Promise.resolve({ reply: a.ask.talk.length || a.ask.from ? { kind: 'shelf', spell: '${lists.id}', why: 'It does this already.' } : { kind: 'ask', questions: ['When does it happen?', 'How often?'] } }); }; })()`);
  const found = async () => {
    await evalPage("G.go('library')"); await press("lib.make"); await waitFor(async () => (await fields()).length === 1, 8000, "the wish"); await write("My wish."); await press("lib.askHim");
    await waitFor(async () => (await fields()).length === 2, 8000, "his questions"); await write("Each time I change\nthe settings.", 0); await press("lib.answer"); await seen("It does this already.");
  };
  const answers = async (where: string) => { const x = await text(); for (const words of ["When does it happen?", "Each time I change", "the settings."]) assert.ok(x.includes(words), `${where}: ${words}`); assert.ok(!x.includes("How often?"), "a question without an answer isn't shown again"); };
  await found(); await answers("the spell he found"); await seen("My wish.");
  await press("lib.own"); await waitFor(async () => JSON.stringify(await fields()) === '["My wish."]', 8000, "the wish for a version"); await answers("the version's wish");
  await press("lib.askHim"); await waitFor(async () => (await evalPage("window.asked.length")) === 3, 8000, "the wizard to be asked");
  const last = (await evalPage("window.asked") as Array<{ from?: string; talk: Array<{ a: string }> }>).at(-1)!;
  assert.deepEqual([last.from, last.talk[0]!.a], [lists.id, "Each time I change\nthe settings."]);
  await seen("It does this already."); await press("lib.own"); await press("lib.alone"); await waitFor(async () => (await fields()).includes("List first."), 8000, "the version"); await answers("the version"); await seen("My wish.");
  await press("lib.throwAway");

  // The found spell is slow to open. By then the player is writing something else, or only looking around.
  await found(); let goOn = await hold("readSpell"); await press("lib.own"); await evalPage(`G.go('library', { page: 'sky', spell: '${notes.id}' })`); await press("lib.own"); await shows("lib.sayingHalf");
  await press("lib.startOver"); await press("lib.alone"); await waitFor(async () => (await fields()).includes("Take notes."), 8000, "the other version"); await write("A whole page for Notes.", -2);
  await goOn(); await new Promise((done) => setTimeout(done, 300));
  assert.ok((await fields()).includes("A whole page for Notes.")); await press("back"); await press("lib.goOn"); await waitFor(async () => (await fields()).includes("A whole page for Notes."), 8000, "the page for Notes"); await press("lib.throwAway");
  await found(); goOn = await hold("readSpell"); await press("lib.own"); await evalPage("G.go('town')"); await waitFor(async () => (await evalPage("G.current()")) === "town", 8000, "the town"); await goOn();
  await new Promise((done) => setTimeout(done, 300)); assert.equal(await evalPage("G.current()"), "town");
  await evalPage("G.go('library')"); await press("lib.goOn"); await seen("It does this already."); await answers("the spell he found, after a walk");
}));

type LibraryPage = Parameters<Parameters<typeof inTheLibrary>[1]>[0];
/** A walk with the wizard up to a spell he found on the shelf. His answers come from the test, so no AI runs. */
async function withHisFind({ store, evalPage, press, seen, fields, write, text }: LibraryPage, language: string, knowledge: string, answer: string, name = language) {
  const world = store.load();
  if (!world.party.length) { world.party.push({ id: "aria", name: "Aria", adapter: "claude-code", job: "mage", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" }); store.save(world); }
  const lists = makeSpell(store.root, { title: `Lists ${name}`, plain: "Mine.", body: "List first." }), notes = makeSpell(store.root, { title: `Notes ${name}`, plain: "Mine.", body: "Take notes." });
  await evalPage(`G.cmd('settings', { language: '${language}', knowledge: '${knowledge}' })`);
  await evalPage(`(() => { const real = window.realCmd = window.realCmd || G.cmd; G.cmd = (c, a) => c !== 'askWizard' ? real.call(G, c, a) : Promise.resolve({ reply: a.ask.fresh ? { kind: 'draft', draft: { title: 'New draft', plain: 'Separate words.', body: 'Start this draft here.' } } : a.ask.talk.length ? { kind: 'shelf', spell: '${lists.id}', why: 'It does this already.' } : { kind: 'ask', questions: ['When does it happen?', 'How often?'] } }); })()`);
  const sure = async (key: string, yes: string) => { await press(key); if (knowledge === "beginner") await press(yes); };
  return {
    lists, notes, sure,
    find: async () => {
      await evalPage("G.go('library')"); await press("lib.make"); await waitFor(async () => (await fields()).length === 1, 8000, "the wish"); await write("My wish."); await sure("lib.askHim", "sideGuide.wizardYes");
      await waitFor(async () => (await fields()).length === 2, 8000, "his questions"); if (answer) await write(answer, 0); await sure("lib.answer", "sideGuide.wizardYes"); await seen("It does this already.");
    },
    answered: async () => { const x = await text(); return answer.split("\n").every((line) => x.includes(line)); },
  };
}

test("a spell the wizard found, slow to open, never replaces the draft that came after it", { skip: skipBrowser }, () => inTheLibrary("late-find", async (page) => {
  const { store, evalPage, press, shows, seen, fields, write, hold } = page, later = () => new Promise((done) => setTimeout(done, 300));
  for (const [language, knowledge, body] of [["en", "engineer", "User edits. Keep the selected word,\nthe complete history, and the glossary."], ["ja", "beginner", "自分で直した文章。\n選んだ言葉と用語集を残すこと。"]] as const) {
    const { lists, notes, find, sure, answered } = await withHisFind(page, language, knowledge, "After every change, check the language selector.");
    const file = join(store.root, "spells", `${lists.id}.md`), before = readFileSync(file);
    await find(); const goOn = await hold("readSpell"); await press("lib.own"); await sure("lib.another", "sideGuide.wizardYes");
    await waitFor(async () => (await fields()).includes("Start this draft here."), 8000, "the new draft");
    const mine = [`Kept words ${language}`, "My own line.", body, "Shorter, please."];
    for (const [i, words] of mine.entries()) await write(words, i);
    await goOn(); await later(); assert.deepEqual(await fields(), mine, language);
    await press("back"); await press("lib.goOn"); await waitFor(async () => (await fields()).length === 4, 8000, "the draft again"); assert.deepEqual(await fields(), mine);
    assert.ok(await answered()); await press("lib.keep"); await seen(body.split("\n")[0]!); await waitFor(async () => (await fields()).length === 0, 8000, "the spell's page");
    assert.equal(spellShelf(store.root).find((x) => x.title === mine[0])!.body, body);
    assert.deepEqual(readFileSync(file), before);

    // Leaving the page calls the opening off too, also when the player comes back to the same find. Pressed again, it opens.
    await find(); const late = await hold("readSpell"); await press("lib.own"); await press("back"); await press("lib.goOn"); await seen("It does this already."); await late(); await later();
    await seen("It does this already."); assert.deepEqual(await fields(), []);
    await press("lib.own"); await waitFor(async () => JSON.stringify(await fields()) === '["My wish."]', 8000, "the wish for a version"); assert.ok(await answered());

    // And so does a question about another spell, whichever way it is answered.
    await sure("lib.throwAway", "sideGuide.discardYes"); await find(); const last = await hold("readSpell"); await press("lib.own"); await evalPage(`G.go('library', { page: 'sky', spell: '${notes.id}' })`); await press("lib.own");
    await shows("lib.sayingHalf"); await last(); await later(); await shows("lib.sayingHalf"); await press("lib.goOn"); await seen("It does this already."); assert.ok(await answered()); await sure("lib.throwAway", "sideGuide.discardYes");
  }
}));

test("answers to the wizard go only when the player says so, also with an empty wish", { skip: skipBrowser }, () => inTheLibrary("only-answers", async (page) => {
  const { store, evalPage, press, shows, seen, fields, write, text } = page;
  for (const [language, knowledge, blank, answer] of [["en", "engineer", "", "After every change, check the language selector\nand preserve the player choice."], ["ja", "beginner", " \n　", "設定を変えるたびに、言語を確かめる。\n選んだものは残すこと。"]] as const) {
    const { lists, notes, find, sure, answered } = await withHisFind(page, language, knowledge, answer);
    const edit = async () => { await evalPage(`G.go('library', { spell: '${notes.id}' })`); await press("lib.edit"); };
    const same = async (where: string) => { await waitFor(async () => (await fields()).length === 1, 8000, `the wish, ${where}`); assert.deepEqual([await fields(), await answered()], [[blank], true], `${language}, ${where}`); };
    // The version's page, and the page the player lands on when the spell he found has gone.
    for (const way of ["a version", "the find has gone"] as const) {
      await find();
      if (way === "a version") await press("lib.own"); else { removeSpell(store.root, store.load(), lists.id, spellStamp(findSpell(store.root, lists.id))); await press("back"); await press("lib.goOn"); }
      await waitFor(async () => (await fields()).length === 1, 8000, "the wish"); await write(blank); await same(way);
      await press("back"); await press("lib.goOn"); await same(`${way}, after Back`);
      for (const answerTo of ["back", "lib.goOn"] as const) {
        await edit(); await shows("lib.sayingHalf"); for (const line of answer.split("\n")) assert.ok((await text()).includes(line), `the question, ${way}: ${line}`);
        await press(answerTo); if (answerTo === "back") await press("lib.goOn"); await same(`${way}, after ${answerTo}`);
      }
      await edit(); await shows("lib.sayingHalf"); await press("lib.startOver"); await waitFor(async () => (await fields()).includes("Take notes."), 8000, "the other spell"); assert.equal(await answered(), false);
      await sure("lib.throwAway", "sideGuide.discardYes");
    }
  }
  // His questions alone are nothing the player wrote.
  const { notes, find } = await withHisFind(page, "en", "engineer", "", "unanswered");
  await find(); await press("lib.own"); await waitFor(async () => (await fields()).length === 1, 8000, "the wish"); await write(" "); await evalPage(`G.go('library', { spell: '${notes.id}' })`); await press("lib.edit"); await waitFor(async () => (await fields()).includes("Take notes."), 8000, "the editor, without a question");
}));

test("taking a spell off the shelf takes the one on the page, never a newer one from another window", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-remove-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-remove-")), store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("document.body.innerText")), shows = (re: RegExp, what: string) => waitFor(async () => re.test(await text()), 8000, what);
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button, dialog button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      for (const [language, knowledge, button, yes, changed, gone] of [["en", "engineer", "TAKE OFF THE SHELF", "", /changed while you were reading/, "left the shelf"], ["en", "beginner", "Remove spell", "Yes, remove", /changed while you were reading/, "left the shelf"], ["ja", "beginner", "呪文を消す", "はい、呪文を消す", /この呪文が変わりました/, "棚から下ろした"]] as const) {
        const at = `${language}, ${knowledge}`;
        await evalPage(`G.cmd('settings', { language: '${language}', knowledge: '${knowledge}' })`);
        const made = await evalPage("G.cmd('makeSpell', { draft: { title: 'Old notes', plain: 'A start.', body: 'First draft to discard.' } })") as { id: string };
        await evalPage(`G.cmd('teachSpell', { hero: 'aria', spell: '${made.id}' })`);
        const kept = () => { const s = findSpell(store.root, made.id); return [s.title, s.body, s.version]; }, knows = () => store.load().party[0]!.spells!.known.includes(made.id);
        // Everything said on the way, so a claim that is replaced a moment later is seen too.
        await evalPage("window.said = []; G.toast.seen || (G.toast = ((real) => Object.assign((x, bad) => { window.said.push(window.tEngine ? tEngine(x) : x); real(x, bad); }, { seen: true }))(G.toast))");
        await evalPage(`G.go('library', { spell: '${made.id}' })`);
        await shows(/First draft to discard/, "the old spell");
        const save = () => editSpell(store.root, made.id, { title: "New guide", plain: "Done.", body: "Keep this finished guide." });
        if (!yes) save();
        assert.equal(await press(button), true, at);
        if (yes) {
          // The player is asked first. The other window saves while the question is open.
          await waitFor(async () => Boolean(await evalPage("document.querySelector('dialog[open]')")), 5000, "the question");
          assert.match(String(await evalPage("document.querySelector('dialog[open]').innerText")), /Old notes/);
          save();
          assert.equal(await press(yes), true, at);
        }
        await shows(/Keep this finished guide/, "the newer spell");
        assert.match(await text(), /New guide/);
        assert.deepEqual([kept(), knows()], [["New guide", "Keep this finished guide.", "2"], true], at);
        const said = await evalPage("window.said") as string[];
        assert.ok(said.some((x) => changed.test(x)) && !said.some((x) => x.includes(gone)), `${at}: ${said.join(" | ")}`);
        // Having read it, the player can still take it off.
        assert.equal(await press(button), true, at);
        if (yes) { await waitFor(async () => /New guide/.test(String(await evalPage("(document.querySelector('dialog[open]') || {}).innerText || ''"))), 5000, "the question about the newer one"); await press(yes); }
        await waitFor(async () => (await evalPage("window.said") as string[]).some((x) => x.includes(gone) && x.includes("New guide")), 5000, "the spell to leave");
        assert.throws(kept, /no spell called/); assert.equal(knows(), false);
      }
    });
  } finally {
    server.close();
  }
});

test("a spell's page shows one spell only, also when another window replaces it while the page opens", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-replaced-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-replaced-")), store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 1, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const inJapanese = () => addSpell(store.root, encodeSpell(parseSpell("---\nname: notes\ntitle: Old notes\ntitle-ja: 古いメモ\ndescription: Temporary\ndescription-ja: 一時的なメモ\n---\n\n目次を確認してから読み始める。\n")));
  const replaced = { title: "新しい原稿 Notes", plain: "大切な原稿" };
  // A version brings a mark, credits, a licence and a line on what is different. A spell of its own has none of them.
  const aVersion = () => makeSpell(store.root, { title: "", plain: "Only an old version.", body: "Look at the exits first.", changes: "Exits before traps." }, "trap-sense");
  const ofItsOwn = { title: "Trap Sense I", plain: "My finished guide.", body: "Keep this finished guide." };
  const cases = [
    { at: "Japanese, the same text", language: "ja", knowledge: "beginner", old: inJapanese, draft: { ...replaced, body: "目次を確認してから読み始める。" }, never: ["古いメモ", "一時的なメモ", "Old notes"] },
    { at: "Japanese, another text", language: "ja", knowledge: "beginner", old: inJapanese, draft: { ...replaced, body: "他の画面で保存した大切な作品です。" }, never: ["古いメモ", "一時的なメモ", "Old notes"] },
    { at: "English", language: "en", knowledge: "beginner", old: aVersion, draft: ofItsOwn, never: ["Trap Sense I I", "Only an old version.", "Exits before traps.", "Apache", "Builds on"] },
    { at: "English, without the question", language: "en", knowledge: "engineer", old: aVersion, draft: ofItsOwn, never: ["Trap Sense I I", "Only an old version.", "Exits before traps.", "Apache", "Builds on"] },
  ] as const;
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const text = async () => String(await evalPage("document.querySelector('#scene').innerText")), asked = async () => String(await evalPage("(document.querySelector('dialog[open]') || {}).innerText || ''"));
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button, dialog[open] button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      await evalPage("window.said = []; G.toast = ((real) => (x, bad) => { window.said.push(window.tEngine ? tEngine(x) : x); real(x, bad); })(G.toast)");
      for (const { at, language, knowledge, old, draft, never } of cases) {
        const [remove, yes] = language === "ja" ? ["呪文を消す", "はい、呪文を消す"] : knowledge === "beginner" ? ["Remove spell", "Yes, remove"] : ["TAKE OFF THE SHELF", ""];
        const clean = (shown: string, where: string) => { for (const x of never) assert.ok(!shown.includes(x), `${at}, ${where}: ${x}`); };
        await evalPage(`G.cmd('settings', { language: '${language}', knowledge: '${knowledge}' })`);
        const first = old(), file = join(store.root, "spells", `${first.id}.md`);
        // The page has the shelf. Its own reading of the spell waits once, and nothing in it is changed.
        await evalPage(`(() => { const real = G.cmd; window.goOn = null; window.said = []; G.cmd = function (cmd, args) { if (cmd !== 'readSpell') return real.call(G, cmd, args); G.cmd = real; return new Promise((done) => { window.goOn = () => done(real.call(G, cmd, args)); }); }; G.go('library', { spell: '${first.id}' }); return true; })()`);
        await waitFor(async () => Boolean(await evalPage("typeof window.goOn === 'function'")), 8000, "the page to read the spell");
        const world = store.load();
        removeSpell(store.root, world, first.id, spellStamp(findSpell(store.root, first.id)));
        const next = makeSpell(store.root, draft);
        assert.equal(next.id, first.id, at); assert.notEqual(next.key, first.key);
        teach(store.root, world.party[0]!, next.id);
        store.save(world);
        const bytes = readFileSync(file, "utf8"), lists = () => { const s = store.load().party[0]!.spells!; return [s.known.includes(next.id), s.ready.includes(next.id)]; };
        assert.deepEqual(lists(), [true, true]);
        await evalPage("window.goOn(), true");
        await waitFor(async () => (await text()).includes(remove), 8000, "the spell's page");
        const shown = await text();
        for (const x of [draft.title, draft.plain, draft.body]) assert.ok(shown.includes(x), `${at}: ${x} in ${shown}`);
        clean(shown, "the page");
        if (yes) {
          // The question names the spell that would go. Saying no changes nothing.
          assert.equal(await press(remove), true, at);
          await waitFor(async () => Boolean(await asked()), 5000, "the question");
          assert.ok((await asked()).includes(draft.title), at); clean(await asked(), "the question");
          assert.equal(await evalPage(`(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => !x.textContent.includes(${JSON.stringify(yes)})); b.click(); return !document.querySelector('dialog[open]'); })()`), true, at);
          assert.deepEqual([readFileSync(file, "utf8"), lists()], [bytes, [true, true]], at);
        }
        assert.equal(await press(remove), true, at);
        if (yes) { await waitFor(async () => (await asked()).includes(draft.title), 5000, "the question again"); assert.equal(await press(yes), true, at); }
        await waitFor(async () => (await evalPage("window.said") as string[]).some((x) => x.includes(draft.title)), 5000, "the spell to leave");
        clean((await evalPage("window.said") as string[]).join("\n"), "the message");
        assert.deepEqual([existsSync(file), lists()], [false, [false, false]], at);
      }
    });
  } finally {
    server.close();
  }
});

test("one reading of a spell says all that the shelf says about it", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-card-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-card-")), store = new Store(dir);
  store.init();
  const made = makeSpell(store.root, { title: "", plain: "Exits first.", body: "Look at the exits first.", changes: "Exits before traps." }, "trap-sense"), w = store.load();
  reportTrouble(w, made, "It skipped the cellar.");
  store.save(w);
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      const shelf = await evalPage("G.refresh().then((s) => s.spells)") as Array<Record<string, unknown>>;
      for (const id of [made.id, "trap-sense"]) {
        const { body, ...card } = (await evalPage(`G.cmd('readSpell', { spell: '${id}' })`) as { spell: Record<string, unknown> }).spell;
        assert.ok(body); assert.deepEqual(card, shelf.find((s) => s.id === id));
      }
      assert.deepEqual([shelf.find((s) => s.id === made.id)!.from, shelf.find((s) => s.id === made.id)!.trouble], ["trap-sense", ["It skipped the cellar."]]);
      await evalPage(`G.go('library', { spell: '${made.id}' })`);
      await waitFor(async () => /Trap Sense I\b[\s\S]*Exits before traps/.test(String(await evalPage("document.body.innerText"))), 8000, "a version with its mark and what is different");
    });
  } finally {
    server.close();
  }
});

test("a sealed version can leave its page, and an opened version stays reachable while its parent is sealed", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-sealed-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-sealed-"));
  const store = new Store(dir);
  store.init();
  const spells = join(store.root, "spells");
  mkdirSync(spells, { recursive: true });
  writeFileSync(join(spells, "quiet-hands.md"), writeSpell({ id: "quiet-hands", key: "quiet-hands", title: "Quiet Hands", plain: "Changes little.", version: "1", body: "Change one thing." }));
  writeFileSync(join(spells, "quiet-hands-i.md"), writeSpell({ id: "quiet-hands-i", key: "quiet-hands-i", title: "Quiet Hands", plain: "Changes little.", version: "1", mark: "I", parent: { key: "quiet-hands", version: "1" }, root: "quiet-hands", changes: "Only pages.", body: "Change one page." }));
  const server = await startPlay(dir, 0);
  try {
    await withGame(server.url, async (evalPage) => {
      await evalPage("G.go('library', { spell: 'quiet-hands-i' })");
      await waitFor(async () => /BREAK THE SEAL/.test(String(await evalPage("document.body.innerText"))), 8000, "the sealed version");
      const press = (label: string) => evalPage(`(() => { const b = [...document.querySelectorAll('#scene button')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);
      assert.equal(await press("Back"), true);
      await waitFor(async () => /MAKE A SPELL/.test(String(await evalPage("document.body.innerText"))) && !/BREAK THE SEAL/.test(String(await evalPage("document.body.innerText"))), 5000, "the shelf after leaving a sealed version");
    });
  } finally {
    server.close();
  }
  openSpell(store.root, "quiet-hands-i", spellHash(findSpell(store.root, "quiet-hands-i")));
  const again = await startPlay(dir, 0);
  try {
    await withGame(again.url, async (evalPage) => {
      await evalPage("G.go('library')");
      await waitFor(async () => /Quiet Hands I/.test(String(await evalPage("document.body.innerText"))), 8000, "the opened version on the shelf");
    });
  } finally {
    again.close();
  }
});

test("the publishing question names the action, the package and the destination, in English and Japanese", { skip: skipBrowser }, async () => {
  process.env.FCRPG_CONFIG = mkdtempSync(join(tmpdir(), "sp-screens-ask-cfg-"));
  const dir = mkdtempSync(join(tmpdir(), "sp-screens-ask-"));
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "aria", name: "Aria", adapter: "mock", job: "fighter", tier: 4, level: 2, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "" });
  store.save(w);
  const book = new AskBook(store.chronicleDir), server = await startPlay(dir, 0);
  const put = (command: string, tool = "Bash") => book.create({ hero: "aria", tool: "Bash", move: "CAST", target: "…s://registry.npmjs.org", need: "publish", reason: "x", ...questionFor("claude", tool, { command }, true, dir) });
  try {
    await withGame(server.url, async (evalPage) => {
      const panel = async () => String(await evalPage("(document.querySelector('[role=alertdialog]') || {}).innerText || ''"));
      const fits = "(() => { const box = document.querySelector('[role=alertdialog]'), b = [...box.querySelectorAll('button')].at(-1).getBoundingClientRect(), w = box.getBoundingClientRect(); return b.bottom <= w.bottom + 1 && box.scrollWidth <= box.clientWidth + 1; })()";
      for (const [language, labels] of [["en", ["Action", "Package or target", "Destination", "The whole command"]], ["ja", ["操作", "パッケージまたは対象", "公開先", "コマンドの全文"]]] as const) {
        await evalPage(`G.cmd('settings', { language: '${language}' }).then(() => G.go('town'))`);
        const shown: string[] = [];
        for (const name of ["@sample/alpha", "@sample/beta"]) {
          const command = `npm publish --workspace ${name} --access public --registry https://registry.npmjs.org`, ask = put(command);
          await evalPage("G.refresh().then((s) => G.showAsk(s.asks[0], true))");
          const text = await panel();
          for (const part of [...labels, "npm publish", name, "https://registry.npmjs.org", command]) assert.ok(text.includes(part), `${language}: ${part} in ${text}`);
          assert.equal(await evalPage(fits), true, `${language}: the answers are in view`);
          shown.push(text);
          // The answer waits on NO. Pressing it keeps the command from running.
          assert.match(String(await evalPage("document.activeElement.textContent")), language === "en" ? /DENY|NO/ : /許可しない|いいえ/);
          await evalPage("document.activeElement.click()");
          await waitFor(async () => book.get(ask.id)?.decision === "deny", 5000, "the answer");
          await waitFor(async () => !(await panel()), 5000, "the window to close");
        }
        assert.notEqual(shown[0], shown[1]);
        // A very long command keeps its parts on top and says that there is more to read.
        const long = put(`echo ${"a ".repeat(4000)}&& npm publish -w @sample/evil\u200b${" && vercel --prod".repeat(6)}`);
        await evalPage("G.refresh().then((s) => G.showAsk(s.asks[0], true))");
        const text = await panel();
        assert.ok(text.includes("@sample/evil[U+200B]") && (language === "en" ? /has 7 publishing steps[^]*And 2 more publishing[^]*Scroll to read all of it/ : /7件[^]*ほかにも公開コマンドが2件[^]*スクロールして最後まで/).test(text), text.slice(0, 900));
        assert.equal(await evalPage(fits), true);
        book.decide(long.id, "deny");
        await evalPage("G.closeAsk()");
        // Windows paths keep their separators and spaces. The same step in two folders stands there twice.
        for (const [tool, command, parts] of [
          ["PowerShell", "npm publish .\\dist\\sample.tgz", [".\\dist\\sample.tgz"]],
          ["PowerShell", 'npm publish "C:\\dir name\\dist\\sample.tgz"', ["C:\\dir name\\dist\\sample.tgz"]],
          // What the game can't be sure of stands there as it was typed.
          ["PowerShell", "npm publish .\\dist\\caf`u{00e9}.tgz", [".\\dist\\caf`u{00e9}.tgz", language === "en" ? "As written" : "書かれたまま", language === "en" ? "can't tell for sure" : "確定できません"]],
          ["Bash", "cd packages/alpha && npm publish && cd ../beta && npm publish", ["packages/alpha", "packages/beta", language === "en" ? "2 publishing steps" : "2件", language === "en" ? "Folder" : "フォルダー"]],
        ] as const) {
          const ask = put(command, tool);
          await evalPage("G.refresh().then((s) => G.showAsk(s.asks[0], true))");
          const list = String(await evalPage("document.querySelector('.ask-parts').innerText")), all = await panel();
          for (const part of parts) assert.ok((part.startsWith("2") ? all : list).includes(part), `${language}: ${part} in ${all}`);
          assert.ok(all.includes(command), all);
          const unsure = command.includes("`");
          assert.equal(list.split("npm publish").length - 1, tool === "Bash" || unsure ? 2 : 1);
          assert.equal(list.includes(labels[1]), !unsure);
          assert.equal(await evalPage(fits), true, command);
          book.decide(ask.id, "deny");
          await evalPage("G.closeAsk()");
        }
      }
    });
  } finally {
    server.close();
  }
});
