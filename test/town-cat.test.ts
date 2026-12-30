import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

test("the market cat faces its path, plants its paws and leaps above its shadow", { skip: skipBrowser }, async t => {
  const root = mkdtempSync(join(tmpdir(), "guild-cat-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 6 }));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "town");
  new Store(dir).init();
  const server = await startPlay(dir);
  try {
    await withGame(server.url, async page => {
      const results = await page(`(() => {
        const cv = document.createElement("canvas");
        cv.width = 210; cv.height = 42;
        const ctx = cv.getContext("2d", {willReadFrequently:true});
        ctx.translate(-355, -286);
        function frame(t, actors = []) {
          ctx.clearRect(355, 286, 210, 42);
          Street.cat(ctx, t, actors);
          const image = ctx.getImageData(0, 0, 210, 42).data;
          const shadow = [], paws = [];
          let bell = 0, depth = 0, alpha = 0;
          for (let i = 0; i < image.length; i += 4) {
            const x = i / 4 % cv.width, y = Math.floor(i / 4 / cv.width);
            const a = image[i + 3];
            if (y === 36 && a) { shadow.push(x); depth = Math.max(depth,a); }
            if (y === 35 && a === 255) paws.push(x);
            if (image[i] === 224 && image[i+1] === 176 && image[i+2] === 64) bell = x;
            alpha = Math.max(alpha, a);
          }
          const x = shadow[Math.floor(shadow.length / 2)];
          return {x, depth, bell:bell-x, paws:paws.map(p=>p-x).join(","), alpha};
        }
        const rest = frame(0), walk = [], back = [];
        for (let i=0; i<10; i++) {
          walk.push(frame(2 + i/15));
          back.push(frame(10 + i/15));
        }
        const moving = (steps,sign) => steps.every((f,i) => f.paws && f.bell*sign > 0 &&
          (!i || (f.x-steps[i-1].x)*sign > 0)) && new Set(steps.map(f=>f.paws)).size >= 4;
        const leap = frame(5.57), behind = frame(0, [{x:391,y:316}]);
        return {
          right: moving(walk, 1), left: moving(back, -1),
          airborne: leap.paws === "" && leap.depth > 0 && leap.depth < rest.depth,
          fades: behind.alpha > 0 && behind.alpha < rest.alpha,
          restored: ctx.globalAlpha === 1,
          idle: JSON.stringify(frame(0)) === JSON.stringify(rest),
        };
      })()`);
      assert.deepEqual(results, { right: true, left: true, airborne: true, fades: true, restored: true, idle: true });
    });
  } finally { server.close(); }
});
