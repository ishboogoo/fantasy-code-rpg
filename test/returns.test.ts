import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { previewHandoff, readHandoff, saveHandoff } from "../src/handoff.ts";
import { startPlay } from "../src/play.ts";
import { claimProject } from "../src/project.ts";
import { recruit } from "../src/roster.ts";
import { decideReturn, listReturns, openReturn, previewReturn, receiveReturn, replyForm } from "../src/returns.ts";
import { Store } from "../src/store.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";
import { testEnv } from "./support/fake-cli.ts";

async function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "guild-inbox-")), dir = join(root, "陶芸");
  const profile = join(root, "settings");
  testEnv(t, "FCRPG_CONFIG", profile);
  const store = new Store(dir);
  store.init();
  const w = store.load();
  recruit(w, "Ren", "mock", "fighter", { tier: 2 });
  w.settings = { playStyle: "story", knowledge: "beginner" };
  for (const id of ["seat", "other"]) w.enemies.push({
    id, name: "Final seat", description: "PRIVATE planning", request: "Two visitors\nPRIVATE excerpt",
    kind: "golem", status: "lurking", level: 1, approved: false, budget: { gold: 1 },
    criteria: [{ id: "visit", owner: "ren", description: "Confirm one place", proof: "human", met: false }],
  });
  store.save(w);
  const args = { details: true, lines: [1] };
  const preview = previewHandoff(store, "seat", args);
  const saved = await saveHandoff(store, "seat", args, preview.token);
  const form = replyForm(store, "seat", saved.token);
  const reply = { ...form, author: "Mika", findings: [{ text: "Two confirmations", evidence: "Page 2 <img src=x> 予約" }],
    questions: ["Which guest?"], quests: ["Show the second guest a waiting list."] };
  const raw = JSON.stringify(reply);
  const { key } = previewReturn(store, "seat", raw);
  const open = () => openReturn(store, "seat", key);
  const act = (action: string, extra = {}) => decideReturn(store, "seat", { key, revision: open().revision, index: 0, action, ...extra });
  return { store, dir, root, w, key, reply, raw, saved, profile, open, act, save: () => receiveReturn(store, "seat", raw, key) };
}
const witness = { reviewer: "Priya", note: "I tried two browsers and saw two confirmations.", independent: true };

test("a reply code cannot read the brief and preview neither writes nor accepts a surprise field", async t => {
  const { store, profile, reply, raw, key, save } = await fixture(t);
  assert.throws(() => readHandoff(store, "seat", reply.ref), /unavailable/);
  assert.throws(() => previewReturn(store, "other", raw));
  assert.throws(() => previewReturn(store, "other", JSON.stringify({ ...reply, quest: "other" })), /unavailable/);
  for (const bad of [{ schema: "unknown" }, { author: "" }, { approval: true }, { check: "run" }, { ref: "../mine" },
    { findings: [{ text: "ok" }] }, { findings: [{ text: "ok", evidence: "x", passed: true }] },
    { questions: [" "] }, { questions: ["a", "a"] }, { quests: ["\u202etest"] }, { quests: Array(12).fill("q") },
    { quests: ["x".repeat(601)] }, { findings: [], questions: [], quests: [] }])
    assert.throws(() => previewReturn(store, "seat", JSON.stringify({ ...reply, ...bad })), /reply form/);
  assert.throws(() => previewReturn(store, "seat", raw + " ".repeat(24000)));
  await assert.rejects(receiveReturn(store, "seat", raw.replace("Mika", "Alex"), key), /changed/);
  const preview = previewReturn(store, "seat", JSON.stringify({ ...reply, questions: ["token=ABCDEFGHIJKLMNOPQRSTUVWXYZ"] }));
  assert.doesNotMatch(JSON.stringify(preview), /ABCDEFGHIJKLMNOPQRSTUVWXYZ/);
  assert(!existsSync(join(profile, "returns")));
  await save();
  await assert.rejects(save(), /already/);
  assert.equal(listReturns(store, "seat").reports.length, 1);
  assert.equal(listReturns(store, "other").reports.length, 0);
});

test("same quest in another guild, a battle, a pause, heroes and a competing writer cannot file a report", async t => {
  const { store, root, w, raw, save } = await fixture(t);
  const other = new Store(join(root, "other"));
  other.init();
  other.save({ ...w, id: other.load().id });
  assert.throws(() => previewReturn(other, "seat", raw), /unavailable/);
  for (const quest of [undefined, "seat"]) {
    const release = claimProject(store.root, quest);
    try { await assert.rejects(save()); } finally { release(); }
  }
  store.pause();
  await assert.rejects(save()); store.resume();
  testEnv(t, "FCRPG_CHARACTER", "ren");
  await assert.rejects(save(), /player/);
  assert.throws(() => listReturns(store, "seat"), /player/);
});

test("one independent check and player choice per item, drafts only, no ledger, lore or exported data changes", async t => {
  const { store, save, open, act, key, saved } = await fixture(t);
  const world = readFileSync(join(store.root, "world.json")), lore = store.lore();
  const before = readHandoff(store, "seat", saved.token);
  await save();
  assert.deepEqual(open().report.items.map(x => x.kind), ["finding", "question", "quest"]);
  const revision = open().revision;
  for (const action of ["draft", "keep", "approve", "queue"]) await assert.rejects(act(action));
  for (const who of ["Mika", " mＩ-ka ", "Ren", "ren"]) await assert.rejects(act("check", { ...witness, reviewer: who }), /someone else/);
  await assert.rejects(act("check", { ...witness, independent: false }));
  await act("check", witness);
  await assert.rejects(act("draft"));
  await assert.rejects(act("check", witness));
  await assert.rejects(decideReturn(store, "seat", { key, revision, index: 0, action: "keep" }), /changed/);
  await act("keep");
  assert.deepEqual(await act("draft"), { draft: "Two confirmations", kind: "finding" });
  await assert.rejects(act("keep", { index: 1 }));
  await act("dismiss", { index: 1 });
  await assert.rejects(act("check", { ...witness, index: 1 }));
  await act("check", { ...witness, index: 2 });
  await act("keep", { index: 2 });
  assert.deepEqual(await act("draft", { index: 2 }), { draft: "Show the second guest a waiting list.", kind: "quest" });
  assert.equal(listReturns(store, "seat").reports[0].open, 0);
  assert.equal(readHandoff(store, "seat", saved.token), before);
  assert.deepEqual(readFileSync(join(store.root, "world.json")), world);
  assert.equal(store.lore(), lore);
  await act("remove");
  assert.throws(open);
});

test("a separate local Counter review adds exactly one unapproved follow-up, even in Story mode", async t => {
  const { store, save, act, w } = await fixture(t);
  await save();
  const fields = { index: 2, goal: "Offer the next date", review: "I can choose the next date.", wait: true };
  await assert.rejects(act("propose", fields));
  await act("check", { ...witness, index: 2 });
  await act("keep", { index: 2 });
  const preview = await act("propose", fields);
  assert("expected" in preview && preview.expected);
  const commit = { ...fields, expected: preview.expected };
  await assert.rejects(act("queue", { ...commit, wait: false }));
  await assert.rejects(act("queue", { ...commit, goal: "Changed" }));
  w.enemies[0].approved = true; store.save(w);
  await assert.rejects(act("queue", commit));
  w.enemies[0].approved = false; store.save(w);
  assert.equal(store.load().enemies.length, 2);
  await act("queue", commit);
  await assert.rejects(act("queue", commit), /already/);
  const world = store.load(), q = world.enemies.at(-1)!;
  assert.equal(world.enemies.length, 3);
  assert.equal(q.approved, false);
  assert.deepEqual(q.requires, ["seat"]);
  assert.deepEqual(q.criteria.map(g => g.proof), ["judge", "human"]);
  assert(q.criteria.every(g => !g.check && !g.met && !g.owner));
  assert.doesNotMatch(JSON.stringify(q), /Mika|Priya|confirmations|Which guest|PRIVATE/);
  assert.deepEqual(world.treasury, w.treasury);
  assert.equal(world.battles.length, 0);
});

test("saved files and included facts must still match at receipt, review and reuse", async t => {
  const { store, w, saved, save, act, open } = await fixture(t);
  const file = join(saved.folder, "Route.canvas"), canvas = readFileSync(file);
  writeFileSync(file, "{}");
  await assert.rejects(save(), /unavailable/);
  writeFileSync(file, canvas);
  await save();
  await act("check", witness);
  w.enemies[0].approved = true; store.save(w);
  assert.equal(open().current, false);
  await assert.rejects(act("keep"));
  w.enemies[0].approved = false; store.save(w);
  await act("keep");
  renameSync(file, file + ".old");
  await assert.rejects(act("draft"));
  await act("dismiss", { index: 2 });
});

test("a damaged review record cannot silently be replaced or made into a draft", async t => {
  const { profile, open, save } = await fixture(t);
  await save();
  const dir = join(profile, "returns"), file = join(dir, readdirSync(dir)[0]);
  writeFileSync(file, readFileSync(file, "utf8").replace("Mika", "Alex"));
  assert.throws(open, /review notes/);
  await assert.rejects(save(), /review notes/);
  assert.match(readFileSync(file, "utf8"), /Alex/);
});

test("the beginner takes one step at a time, reviews a reply and opens a single editable quest without sending", { skip: skipBrowser }, async t => {
  const { dir, store } = await fixture(t);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => !!await page("!!(" + s + ")"), 20000, s);
    const find = (s: string) => "document.querySelector(" + JSON.stringify(s) + ")";
    async function click(selector: string) {
      const s = find(selector + ":not(:disabled)");
      await wait(s + " && !document.querySelector('[aria-busy=true]')");
      await page(s + ".click()");
    }
    const act = (key: string) => click("[data-act=" + key + "]");
    async function fill(selector: string, text: string) {
      const s = find(selector);
      await wait(s);
      await page("(()=>{let e=" + s + ";e.value=" + JSON.stringify(text) + ";e.dispatchEvent(new Event('input'))})()");
    }
    await page("G.go('queue', {id:'seat'}).then(()=>true)");
    assert.doesNotMatch(String(await page("document.body.innerText")), /prerequisite|handoff/i);
    await click(".queue-chronicle");
    await act("yes");
    await act("no");
    await act("review");
    await wait(find("[data-act=save]"));
    assert.doesNotMatch(String(await page("document.body.innerText")), /PRIVATE|MCP|JSON|prerequisite/);
    await act("files"); await wait(find(".port-text"));
    assert.doesNotMatch(String(await page(find(".port-text") + ".value")), /PRIVATE|Two visitors/);
    await act("save");
    await act("form");
    await act("showAsk");
    const text = String(await page(find(".reply-template") + ".value"));
    const form = JSON.parse(text.slice(text.indexOf("{")));
    await act("add");
    await fill(".reply-input", JSON.stringify({ ...form, author: "Alex", findings: [{ text: "Two", evidence: "<img src=x>" }],
      questions: ["Which?"], quests: ["Offer another date"] }));
    await act("inspect");
    await wait(find(".reply-item"));
    assert.equal(await page("document.querySelectorAll('.reply-item img').length"), 0);
    assert.equal(listReturns(store, "seat").reports.length, 0);
    await act("save");
    await wait(find("[data-act=item]"));
    await act("later");
    await wait(find(".second-copy"));
    const brief = String(await page(find(".second-copy") + ".value"));
    assert.match(brief, /<img src=x>/);
    assert.doesNotMatch(brief, /Alex|Which|another date/);
    await click(".port-files button:nth-child(3)");
    await act("check");
    await fill("input[name=reviewer]", "Other reader");
    await fill("textarea[name=checkNote]", "Tried the second date");
    await click("input[name=independent]");
    await act("record");
    await act("keep");
    await act("draft");
    await wait("G.current()==='counter' && " + find("textarea"));
    assert.equal(await page(find("textarea") + ".value"), "Offer another date");
    assert.equal(store.load().enemies.length, 2);
    assert.equal(store.load().battles.length, 0);
    await fill("textarea[name=result]", "Both visitors can see the date.");
    await act("yes");
    await act("plan");
    await act("change");
    await act("plan");
    await act("create");
    await wait("G.current()==='queue' && G.state.quests.length===3");
    const added = store.load().enemies.at(-1)!;
    assert.equal(added.approved, false);
    assert.deepEqual(added.requires, ["seat"]);
    await page("G.cmd('knowledge',{level:'apprentice'}).then(()=>G.go('queue',{id:'seat'})).then(()=>true)");
    assert.equal(await page("G.t('queue.inputs')"), "Finish these first");
    await page("G.cmd('knowledge',{level:'veteran'}).then(()=>G.go('queue',{id:'seat'})).then(()=>true)");
    await click(".queue-chronicle");
    await wait(find(".port-map"));
  });
});
