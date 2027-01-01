import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { Council } from "../src/council.ts";
import { assessRisk } from "../src/stages.ts";
import { Store } from "../src/store.ts";
import type { Enemy } from "../src/types.ts";

const source = (path: string) => readFileSync(join(import.meta.dirname, "../src", path), "utf8");
function translations(lang: string) {
  const browser = { G: { lang: () => lang } };
  runInNewContext(source("web/i18n.js"), { ...browser, window: browser });
  return browser as typeof browser & { ENGINE_JA: Record<string, string>; tEngine: (text: string) => string };
}

async function questRisk(name: string) {
  const dir = mkdtempSync(join(tmpdir(), "risk-ja-"));
  const store = new Store(dir);
  store.init();
  const council = new Council(store.chronicleDir);
  const quest: Enemy = { id: "q", name, description: "", criteria: [], level: 1,
    kind: "slime", questType: "build", status: "lurking", budget: { gold: 2 } };
  const risk = await assessRisk(store.load(), store, council, quest, dir);
  assert.ok(risk?.risky);
  return { council, reasons: risk.reasons };
}

test("a risky quest translates the Council suggestion and preserves English", async () => {
  const { council, reasons } = await questRisk("Update login");
  assert.deepEqual(reasons.map(translations("en").tEngine), [
    "Best guess from the law (80% sure, bar is 95%)", "It touches security",
  ]);
  const ja = translations("ja");
  assert.deepEqual(reasons.map(ja.tEngine), ["掟の推測（確信度80%、必要な確信度95%）", "セキュリティに触れます"]);
  const other = council.decide("judge", "Who?", {
    ledger: () => ({ answer: "aria", confidence: 0.62, reasons: [] }),
  });
  assert.equal(ja.tEngine(other.reasons[0]), "戦績帳の推測（確信度62%、必要な確信度85%）");
});

test("the busy guild pane message follows the player's language", () => {
  const busy = "The guild pane is busy. Try again in a moment.";
  assert.equal(translations("en").tEngine(busy), busy);
  assert.equal(translations("ja").tEngine(busy), "ギルドの表示を変更中です。少し待ってからもう一度お試しください。");
});

test("ENGINE_JA keys still match English engine messages", async () => {
  const { ENGINE_JA } = translations("ja");
  // Exercise the assembled "It ..." reasons through the engine.
  const { reasons } = await questRisk("Migrate delete billing login secrets production rebase main");
  assert.equal(reasons.length, 7);
  for (const reason of reasons) assert.ok(ENGINE_JA[reason], reason);

  const files = ["stages.ts", "party.ts", "battle.ts", "combos.ts", "adapters/mock.ts", "forge/index.ts", "forge/style.ts", "forge/guide.ts", "forge/ai.ts", "forge/free.ts", "github.ts", "play.ts", "pane.ts", "checks.ts", "providers.ts", "returns.ts", "shared-file.ts"].map(source);
  for (const key of Object.keys(ENGINE_JA)) {
    assert.ok(reasons.includes(key) || files.some(text => text.includes(key)), `Stale ENGINE_JA key: ${key}`);
  }
});
