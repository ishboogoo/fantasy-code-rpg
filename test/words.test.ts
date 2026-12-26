import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { KNOWLEDGE_LABELS, KNOWLEDGE_LEVELS, explainAffinity, explainStatus, knowledgeBanner, knowledgeId } from "../src/knowledge.ts";
import { setKnowledge } from "../src/stages.ts";
import type { World } from "../src/types.ts";

const SRC = join(import.meta.dirname, "..", "src");
const page: { window: any } = { window: {} };
vm.runInNewContext(readFileSync(join(SRC, "web", "i18n.js"), "utf8"), page);
const { en, ja } = page.window.I18N;

test("a play style and a knowledge level never share a name", () => {
  for (const [lang, t] of Object.entries({ en, ja })) {
    const styles = ["story", "adventurer", "tactician"].map((k) => t[k]);
    for (const k of ["beginner", "apprentice", "engineer", "veteran", "hardcore"]) assert.ok(t[k] && !styles.includes(t[k]), `${lang}: ${t[k]}`);
  }
  assert.equal(new Set(Object.values(KNOWLEDGE_LABELS)).size, KNOWLEDGE_LEVELS.length);
  assert.match(knowledgeBanner("adventurer"), /Engineer/);
});

test("the new level name can be typed, and the old one still works and is saved the same", () => {
  for (const typed of ["engineer", "Engineer", "adventurer"]) {
    const w = {} as World;
    assert.equal(setKnowledge(w, typed), "adventurer");
    assert.equal(w.settings?.knowledge, "adventurer");
  }
  assert.equal(knowledgeId("wizard"), undefined);
  assert.throws(() => setKnowledge({} as World, "wizard"), /engineer/);
});

test("pausing is a pause, not a spell", () => {
  const files = [...readdirSync(SRC), ...readdirSync(join(SRC, "web")).map((f) => join("web", f))].filter((f) => /\.(ts|js)$/.test(f));
  for (const f of files) assert.doesNotMatch(readFileSync(join(SRC, f), "utf8"), /stop spell/i, f);
});

test("a status belongs to a hero; what's wrong with the work is trouble", () => {
  for (const l of KNOWLEDGE_LEVELS) {
    assert.doesNotMatch(explainAffinity(l, "status-flaky", {}), /status/i);
    for (const id of ["scope-creep", "tunnel-vision", "hallucinated-api", "over-engineered"]) assert.doesNotMatch(explainStatus(l, id, {}), /status/i);
  }
});

test("both languages hold the same phrases", () => {
  const keys = (o: any, at = ""): string[] => Object.keys(o).flatMap((k) => at === "" && k === "titles" ? [] : typeof o[k] === "object" ? keys(o[k], `${at}${k}.`) : [`${at}${k}`]);
  assert.deepEqual(keys(ja).sort(), keys(en).sort());
});

test("the title shows the version that is installed", () => {
  for (const t of [en, ja]) assert.match(t.titleFoot, /v\{version\}/);
});
