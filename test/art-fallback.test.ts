import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paintings } from "../src/art-pack.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("classic art draws each room and keeps monster cues without requesting the pack", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "classic-")), dir = join(root, "guild");
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  new Store(dir).init();
  const server = await startPlay(dir, 0);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    // An empty guild needs no companion sheets at the title. Supply the
    // packaged game's mode before entering the first illustrated scene.
    assert.deepEqual(await page(`(async()=>{
      const mode = document.createElement('meta');
      mode.name = 'fcrpg-art'; mode.content = 'classic'; document.head.appendChild(mode);
      G.pref('reduce','off'); G.applyPrefs();
      const assets = ${JSON.stringify(Object.keys(paintings))};
      await Promise.all(assets.map(G.waitForArt));
      if (assets.some(name=>G.artImage(name).hasAttribute('src'))) return 'image requested';
      await G.go('setup'); await G.go('board');
      const heroes = G.state.practiceHeroes.map(p=>({id:p.name.toLowerCase(),adapter:'mock',job:p.job,look:p}));
      const painted = cv => {
        const data = cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
        if (new Set(new Uint32Array(data.buffer)).size < 5) throw Error('empty canvas');
        return cv.toDataURL();
      };
      for (const hero of heroes) {
        painted(G.portraitCanvas(hero));
        for (const pose of ['idle','attack','victory']) painted(G.battleHeroCanvas(hero,pose,2));
      }
      const rooms = ['terrace','guild','tavern','vault','forge','library','strategy','raid','arena'];
      const views = rooms.map(name=>painted(G.roomPainting(name,name==='guild'?heroes:[],960)));
      document.querySelector('.field-guide').click();
      const poses = new Set();
      for(let i=0;i<16;i++) {
        const box = document.querySelector('.wild-portrait'), cv = box.firstChild;
        poses.add(painted(cv));
        for(const pose of ['attack','hurt']) {
          G.foeCue(box,pose,500);
          if(cv.dataset.pose!==pose) return cv.dataset.species+' missed '+pose;
          poses.add(painted(cv));
        }
        document.querySelector('.wild-btn:nth-of-type(2)').click();
      }
      G.closeView();
      const requests = performance.getEntriesByType('resource').filter(r=>r.name.includes('/web/art/'));
      return [heroes.length, new Set(views).size, poses.size, requests.length];
    })()`), [8, 9, 48, 0]);
  });
});
