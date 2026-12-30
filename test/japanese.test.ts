import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { STARTER_GEAR } from "../src/gear.ts";
import { deriveAffinities } from "../src/affinities.ts";
import type { Enemy } from "../src/types.ts";

const SRC = join(import.meta.dirname, "..", "src");
const web = (f: string) => readFileSync(join(SRC, "web", f), "utf8");
function page(lang: "en" | "ja", knowledge = "adventurer") {
  const window: any = { G: { lang: () => lang, state: { knowledge } } };
  const ctx = vm.createContext(Object.assign(window, { window, G: window.G }));
  vm.runInContext(web("i18n.js"), ctx); vm.runInContext(web("engine-ja.js"), ctx);
  return window;
}
const ja = page("ja"), en = page("en");
const English = /[A-Za-z]{4,}/;
const forge = readdirSync(join(SRC, "forge")).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(join(SRC, "forge", f), "utf8")).join("\n");

test("every sentence we translate is one the game still says", () => {
  const engine = readdirSync(SRC).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(join(SRC, f), "utf8")).join("\n").replace(/\\"/g, '"').replace(/\\`/g, "`");
  const gone: string[] = [];
  for (const [text] of ja.ENGINE_SAYS as Array<[string, string]>) {
    const parts = text.replace(/(Not yet trusted to|unequips) .*/, "$1").split(/\{\w\}/).map((s) => s.trim().replace(/[.]$/, "")).filter((s) => s.length > 2);
    for (const p of parts) if (!engine.includes(p) && !forge.includes(p)) gone.push(`"${p}" (from "${text}")`);
  }
  assert.deepEqual(gone, [], "nothing in src/ says these any more");
});

test("a result, a setup card and a short message read as Japanese", () => {
  assert.equal(ja.tEngine("Tests confirmed: c1, c2. Judge Mira couldn't finish: timed out. Waiting for you to confirm: c3."), "チェックで確認済み：c1, c2。審判のMiraは最後まで判定できませんでした：timed out。あなたの確認待ち：c3。");
  assert.doesNotMatch(ja.tEngine("Tests confirmed: c1. These installed packages didn't come along: node_modules. A check that needs them fails. Heroes never get your .env, because it can hold passwords. A check that needs it fails. This project uses git submodules, and a battle's copy has none of their files. A check that needs them fails."), /[A-Z][a-z]+ [a-z]+/);
  assert.equal(ja.tEngine("Claude Code is installed but not signed in."), "Claude Codeは入っていますが、サインインしていません。");
  assert.equal(ja.tEngine("Claude Code is installed and signed in. Version check passed; no model tokens were used."), "Claude Codeは入っていて、サインイン済みです。動作を確かめました。AIの利用量は使っていません。");
  assert.equal(ja.tEngine("Install it: npm install -g @openai/codex. Then run `codex login`, or set CODEX_API_KEY."), "入れ方：npm install -g @openai/codex. そのあと `codex login` を実行するか、CODEX_API_KEY を設定します。");
  assert.equal(ja.tEngine("Claude Code: Fighters change files, so a coding CLI is the best fit. Claude Code uses subscription quota (MP), not Gold."), "Claude Code: ファイターはファイルを変更するので、AIアプリが向いています。Claude Codeはゴールドではなく、契約の枠（MP）を使います。");
  assert.equal(ja.tEngine("Aria equips Focus Ring."), "Ariaは集中の指輪をそうびした。");
  assert.equal(ja.tEngine("Kept: 2 save point(s) merged from fcrpg/q1-b1."), "受け取りました（セーブポイント2件）。");
  assert.equal(ja.tEngine("A hero's own words. Nothing we know."), "A hero's own words. Nothing we know.", "what we don't know stays as it was said");
  assert.equal(ja.tEngine("Say what went wrong."), "何が起きたか書いてください。");
  assert.equal(ja.tEngine("Counted as a lost battle for Trap Sense."), "「Trap Sense」の負けとして数えました。");
  assert.equal(ja.tEngine("Sharing isn't open yet."), "共有はまだ開いていません。");
  assert.equal(ja.tEngine("Trying the new tests on the old code…"), "新しいテストを、変更前のコードで試しています…");
  assert.equal(en.tEngine("Tests confirmed: c1."), "Tests confirmed: c1.");
  for (const f of readdirSync(join(SRC, "web")).filter((n) => n.endsWith(".js"))) assert.doesNotMatch(web(f), /\bG\.tEngine\b/, `${f}: it lives on window, so this would stop the page`);
});

test("what can go wrong with the GitHub home, its checks and the online painters is said in Japanese", () => {
  // Every sentence written in these files, with 7 in place of what the game fills in.
  const said = (file: string, how: RegExp) => [...readFileSync(join(SRC, file), "utf8").matchAll(how)].map((m) => m[2].replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, "7").replace(/\\"/g, '"').replace(/\\`/g, "`"));
  const thrown = /(?:throw new Error\(|, at, |words\.push\(|warn\.push\(|failed = |new Error\()(["`])((?:\\.|(?!\1).)+)\1/g;
  const home = [...said("github.ts", thrown), ...said("checks.ts", thrown)].filter((s) => /[a-z]/.test(s));
  // A painter's reason follows its name.
  const painters = said("forge/free.ts", thrown).filter((s) => !/^(7|cancelled|was stopped)/.test(s)).map((s) => `AI Horde ${s}.`);
  assert.ok(home.length > 20 && painters.length > 10, `${home.length} and ${painters.length} sentences found`);
  const spoken = [...home, ...painters, "Asking Cloudflare…", "AI Horde is run by volunteers. About 4 minutes left, by its own guess.", "AI Horde is nearly there.",
    "You already have a project called shop on GitHub. Choose another name.", "GitHub has your latest save point. 2 changed files are not in a save point yet, so they stay here.",
    "GitHub has your latest save point. 1 changed file is not in a save point yet, so it stays here.", "Your project has a private home. Only you can see it. These stay on this computer only: .env.",
    "Describe it first.", "That request is gone. Forge it again.", "That picture is gone. Forge it again.", "Saved on this computer only. It is not shown again."];
  const names = /GitHub|Git|AI Horde|Cloudflare|gh auth login|SEND LATEST|Workers AI|shop|\.env|\.fcrpg|fcrpg trust/g;
  assert.deepEqual(spoken.filter((s) => { const t = ja.tEngine(s); return !/[ぁ-ん]/.test(t) || English.test(t.replace(names, "")); }), []);
});

test("every piece of gear and every trait has Japanese, in plain words and in working terms", () => {
  const all = deriveAffinities({ criteria: [{ check: "x" }], level: 9, kind: "lich" } as unknown as Enemy, { files: 50, loc: 900, tests: 3, testPaths: [], types: 4, typescript: true, callers: 5, hotPaths: ["a"], flaky: 1, flakyPaths: [] });
  assert.equal(all.length, 5);
  for (const w of [ja, page("ja", "beginner")]) {
    for (const g of STARTER_GEAR) { const d = w.gearWords(g); assert.doesNotMatch(d.name, English); assert.match(d.text, /[ぁ-ん]/); }
    for (const a of all) { const d = w.traitWords(a); assert.doesNotMatch(d.label + d.text, /[A-Za-z{}]/, a.id); }
  }
  assert.notEqual(ja.gearWords(STARTER_GEAR[0]).text, page("ja", "beginner").gearWords(STARTER_GEAR[0]).text);
  assert.equal(ja.gearWords({ id: "relic-lich", name: "Old Login Relic", relic: true }).name, "「Old Login」の遺物");
  assert.equal(en.gearWords(STARTER_GEAR[0]).name, "Typecheck Blade");
  assert.equal(en.traitWords({ id: "weak-tests", label: "Weak: Tests", text: "x" }).label, "Weak: Tests");
});

test("words from a project are shown as text, never as page code", () => {
  for (const f of ["battle.js", "scenes.js"]) for (const line of web(f).split("\n")) if (/innerHTML = [^;]*\+ ?(\(?a\.|\(?m\.|e\.|comboLabel)/.test(line)) assert.fail(`${f}: ${line.trim()}`);
});
