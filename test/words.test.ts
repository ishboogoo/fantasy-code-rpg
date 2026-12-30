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

test("no phrase is written twice under the same name", () => {
  const src = readFileSync(join(SRC, "web", "i18n.js"), "utf8");
  let i = 0, line = 1;
  const stack: Array<Map<string, number>> = [];
  const skipStr = () => {
    const q = src[i++];
    while (i < src.length) {
      const c = src[i++];
      if (c === "\\") { i++; continue; }
      if (c === q) return;
      if (c === "\n") line++;
    }
  };
  const skipComment = () => {
    if (src[i] === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; return true; }
    if (src[i] === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") line++; i++; }
      i += 2;
      return true;
    }
    return false;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (skipComment()) continue;
    if (c === "\"" || c === "'" || c === "`") { skipStr(); continue; }
    if (c === "{") { stack.push(new Map()); i++; continue; }
    if (c === "}") { stack.pop(); i++; continue; }
    if (/[A-Za-z_]/.test(c) && stack.length) {
      const start = i, startLine = line;
      while (i < src.length && /[\w]/.test(src[i])) i++;
      const key = src.slice(start, i);
      let j = i;
      while (j < src.length && /\s/.test(src[j])) { if (src[j] === "\n") line++; j++; }
      if (src[j] === ":") {
        const top = stack[stack.length - 1]!;
        assert.equal(top.has(key), false, `${key} is written twice (lines ${top.get(key)} and ${startLine})`);
        top.set(key, startLine);
        i = j + 1;
        continue;
      }
      continue;
    }
    i++;
  }
});

test("the title shows the version that is installed", () => {
  for (const t of [en, ja]) assert.match(t.titleFoot, /v\{version\}/);
});
