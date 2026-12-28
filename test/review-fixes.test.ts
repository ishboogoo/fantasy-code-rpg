import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSave } from "../src/achievements.ts";
import { CheckpointBook } from "../src/commands.ts";
import { startPlay } from "../src/play.ts";
import { Store } from "../src/store.ts";
import type { BattleReport, Enemy, World } from "../src/types.ts";
import { clearedLands, syncWorldMap } from "../src/world-map.ts";
import { chromeBin, waitFor, withGame } from "./support/browser.ts";

const CLI = join(import.meta.dirname, "..", "src", "cli.ts");

function foe(id: string, extra: Partial<Enemy>): Enemy {
  return { id, name: id, kind: "goblin", level: 1, description: id, status: "defeated", budget: {}, criteria: [{ id: "works", description: "works", met: true }], ...extra };
}
function win(enemyId: string): BattleReport {
  return { id: `b-${enemyId}`, enemyId, party: [], costGold: 0, costMp: 0, turns: 1, verdict: { outcome: "victory", correctness: 1, quality: 1, notes: "", judgedBy: "tests" },
    xpAwarded: {}, promotions: [], curses: [], at: "", review: "kept" };
}

test("the World Map and the trophies agree on which lands are cleared", () => {
  const cases: Array<[string, Enemy[]]> = [
    ["a forged goblin still at large doesn't hold the goblins' land", [foe("g1", {}), foe("f1", { custom: "e-lantern-1", status: "lurking" })]],
    ["a forged goblin beaten clears its own land, not the goblins'", [foe("g1", { status: "lurking" }), foe("f1", { custom: "e-lantern-1" })]],
    ["slimes live in the meadow or the marsh, by level", [foe("s1", { kind: "slime", level: 1 }), foe("s2", { kind: "slime", level: 3, status: "lurking" })]],
    ["a marsh cleared with the meadow empty", [foe("s2", { kind: "slime", level: 3 })]],
  ];
  for (const [name, enemies] of cases) {
    const store = new Store(mkdtempSync(join(tmpdir(), "sp-lands-")));
    store.init();
    const world: World = { ...store.load(), enemies, battles: enemies.filter((e) => e.status === "defeated").map((e) => win(e.id)) };
    const map = syncWorldMap(store.root, world);
    const onMap = map.territories.filter((t) => t.cleared).map((t) => t.custom ? t.guardianKind : t.id);
    assert.deepEqual(onMap.sort(), clearedLands(world).sort(), name);
  }
});

test("a land cleared in the terminal is remembered, and its trophy is announced there", () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-terminal-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q"); writeFileSync(join(dir, "a.txt"), "a\n"); git("add", "."); git("commit", "-qm", "start");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  w.party.push({ id: "smith", name: "Smith", adapter: "shell", job: "fighter", tier: 2, level: 8, xp: 0, totalXp: 0, records: {}, status: [], recruitedAt: "", adapterConfig: { command: "echo done > done.txt" } });
  w.enemies.push(foe("q1", { status: "lurking", approved: true, budget: { gold: 1, maxTurns: 4 }, criteria: [{ id: "works", description: "works", met: false, check: "node -e \"require('fs').accessSync('done.txt')\"" }] }));
  store.save(w);
  const run = (...a: string[]) => execFileSync(process.execPath, [CLI, ...a], { cwd: dir, encoding: "utf8", stdio: "pipe" });
  run("battle", "q1", "--party", "smith", "--judge", "tests");
  assert.deepEqual(loadSave(store.root).clearedLands, [], "nothing is cleared before you keep it");
  const said = run("keep", store.load().battles[0]!.id);
  assert.match(said, /Trophy won: /);
  assert.deepEqual(loadSave(store.root).clearedLands, ["goblin-hollow"]);
});

test("a save-point answer that doesn't arrive keeps the window open for another try", { skip: !chromeBin || process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "sp-retry-"));
  const store = new Store(dir);
  store.init();
  const server = await startPlay(dir, 0);
  const open = "Boolean(document.querySelector('[role=alertdialog]'))";
  try {
    await withGame(server.url, async (evalPage) => {
      await new Promise((r) => setTimeout(r, 700)); // the page treats its first moments of events as history
      const book = new CheckpointBook(store.chronicleDir);
      const cp = book.create({ battle: "b1", quest: "q1", turn: 1, hero: "aria", sha: "abcdef1234", commands: ["continue", "libra"], bench: [], lockable: [], statuses: [] });
      store.event({ type: "checkpoint", id: cp.id, hero: "aria", sha: cp.sha, commands: cp.commands, bench: [] });
      await waitFor(async () => Boolean(await evalPage(open)), 8000, "the save-point window");
      const enter = "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))";
      await evalPage(`window.realFetch = window.fetch; window.fetch = () => Promise.reject(new Error('offline')); ${enter}`);
      await waitFor(async () => /didn't reach/.test(String(await evalPage("document.getElementById('toast').textContent"))), 3000, "the message");
      assert.equal(await evalPage(open), true, "still open");
      await evalPage(`window.fetch = window.realFetch; ${enter}`);
      await waitFor(async () => book.get(cp.id)?.status === "decided", 5000, "the second try");
      await waitFor(async () => !(await evalPage(open)), 3000, "the window to close");
    });
  } finally { server.close(); }
});
