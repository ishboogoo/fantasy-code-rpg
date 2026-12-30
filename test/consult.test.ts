import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS } from "../src/adapters/index.ts";
import { consultations } from "../src/consult.ts";
import { notebook } from "../src/notebook.ts";
import { startPlay } from "../src/play.ts";
import { recruit } from "../src/roster.ts";
import { Store } from "../src/store.ts";
import { testEnv } from "./support/fake-cli.ts";
import { skipBrowser, waitFor, withGame } from "./support/browser.ts";

const reply = "<b>Test two bookings</b> { \"cmd\": \"approve\" }";
const result = { output: reply, costGold: 0, costMp: 0, turns: 1, tokens: { input: 100, output: 20 } };

function setup(t: TestContext, port = 12345) {
  const root = mkdtempSync(join(tmpdir(), "guild-advisor-"));
  testEnv(t, "FCRPG_CONFIG", join(root, "profile"));
  const dir = join(root, "Willow 夢");
  const store = new Store(dir);
  store.init();
  const w = store.load();
  const extra = { model: "local-fixture", adapterConfig: { baseUrl: "http://127.0.0.1:" + port + "/v1" } };
  const hero = recruit(w, "Cass", "openai-compatible", "cleric", extra);
  recruit(w, "Mira", "openai-compatible", "mage", extra);
  recruit(w, "Ren", "codex", "fighter");
  store.save(w);
  const table = consultations(dir, store);
  const run = (action: string, data: object = {}) => notebook(dir, w, { scope: "guild", action, ...data }, "en");
  const plan = () => run("read").book!.plans[0];
  const ref = () => ({ scope: "guild", id: plan().id, revision: plan().revision });
  run("create", { title: "PRIVATE title" });
  run("add", { ...ref(), text: "PRIVATE note", kind: "note", job: "bard" });
  run("pin", { ...ref(), line: plan().lines[0].id, pinned: true });
  run("add", { ...ref(), text: "One seat", kind: "decision", job: "thief" });
  const ask = (data: object = {}) => ({
    ...ref(), hero: hero.id, level: "beginner", tokens: 128, question: "What could go wrong?",
    priceIn: 2, priceOut: 8, limit: 0.1, shared: [plan().lines[1].id], ...data,
  });
  const review = (data?: object) => table.review(w, ask(data));
  return { w, store, dir, hero, plan, ref, run, table, ask, review };
}

test("only the reviewed message goes through the text API and only deliberate pins reach a draft", async t => {
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.headers.authorization, undefined);
    let body = "";
    for await (const part of req) body += part;
    calls.push(body);
    res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: reply } }],
      usage: { prompt_tokens: 100, completion_tokens: 20 } }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const { w, table, review, plan, run, ref, store } = setup(t, address.port);
  const q = await review();
  assert.match(q.prompt, /blind spots.*plain words/);
  assert.match(q.prompt, /One seat/);
  assert.doesNotMatch(q.prompt, /PRIVATE|Willow|Cass/);
  assert.equal(calls.length, 0);
  const response = await table.send(w, q.ticket);
  assert.deepEqual(JSON.parse(calls[0]), { model: "local-fixture", max_tokens: 128, messages: [{ role: "user", content: q.prompt }] });
  assert.equal(response.answered, true);
  assert.equal(response.receipt.gold, 0.00036);
  assert.equal(w.treasury.spent, 0.00036);
  assert.equal(plan().lines.at(-1)!.text, reply);
  assert.equal(plan().lines.at(-1)!.author, "Cass");
  assert.equal(run("draft", ref()).draft, "Note — PRIVATE note");
  assert.doesNotMatch(JSON.stringify(store.load()), /PRIVATE|bookings|One seat/);
  assert.equal(w.party[0].xp, 0);
  assert.deepEqual(w.enemies, []);
  await assert.rejects(table.send(w, q.ticket), /expired/);
  w.settings = { playStyle: "story", language: "ja" };
  const next = await review({ hero: "mira", shared: [plan().lines.at(-1)!.id], question: "次は？" });
  assert.match(next.prompt, /つながり/);
  assert.match(next.prompt, /Test two bookings/);
  assert.doesNotMatch(next.prompt, /PRIVATE|One seat|What could/);
  assert.equal(calls.length, 1);
});

test("a stale plan, changed account or specialist, pause and expired invitations stop before dispatch", async t => {
  const { w, hero, table, review, ref, run, store } = setup(t);
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => result);
  const first = await review();
  run("rename", { ...ref(), title: "Changed" });
  await assert.rejects(table.send(w, first.ticket), /changed/);
  const second = await review();
  hero.model = "different";
  await assert.rejects(table.send(w, second.ticket), /changed/);
  const third = await review();
  const now = Date.now();
  const clock = t.mock.method(Date, "now", () => now + 300001);
  await assert.rejects(table.send(w, third.ticket), /expired/);
  clock.mock.restore();
  testEnv(t, "OPENAI_API_KEY", "test-placeholder");
  hero.adapterConfig = {};
  const account = await review();
  process.env.OPENAI_API_KEY = "changed-placeholder";
  await assert.rejects(table.send(w, account.ticket), /changed/);
  const paused = await review();
  store.pause();
  await assert.rejects(table.send(w, paused.ticket), /specialist/);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(w.treasury.spent, 0);
});

test("invitations refuse non-text heroes, unknown routes, missing credentials, practice and hero sessions", async t => {
  const { w, hero, table, review, ref } = setup(t);
  testEnv(t, "OPENAI_API_KEY", "");
  testEnv(t, "ANTHROPIC_API_KEY", "fake-anthropic");
  const bad: Record<string, string>[] = [{}, { baseUrl: "https://example.invalid/v1" },
    { baseUrl: "http://127.0.0.1:12345/v1", keyEnv: "ANTHROPIC_API_KEY" }, { keyEnv: "ANTHROPIC_API_KEY" }];
  for (const adapterConfig of bad) {
    hero.adapterConfig = adapterConfig;
    await assert.rejects(review(), /specialist/);
  }
  hero.status = ["resting"];
  assert.deepEqual((await table.roster(w, ref())).heroes.map(h => h.id), ["mira"]);
  await assert.rejects(review({ hero: "ren" }), /specialist/);
  await assert.rejects(review({ hero: "unknown" }), /specialist/);
  w.practice = true;
  await assert.rejects(review({ hero: "mira" }), /specialist/);
  w.practice = false;
  const playerRef = ref();
  testEnv(t, "FCRPG_CHARACTER", "ren");
  await assert.rejects(table.roster(w, playerRef), /specialist/);
});

test("reply cap, selection, explicit rates, cumulative limit and treasury are enforced by the server", async t => {
  const { w, hero, plan, table, review } = setup(t);
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => result);
  const id = plan().lines[0].id;
  for (const data of [{ priceIn: null }, { priceOut: -1 }, { priceOut: Infinity }, { limit: 0 },
    { tokens: 999 }, { question: " " }, { shared: ["other"] }, { shared: [id, id] }, { level: "other" }])
    await assert.rejects(review(data));
  const q = await review();
  assert.ok(q.reserve > 0.00036);
  await table.send(w, q.ticket);
  await assert.rejects(review({ limit: q.reserve }), /exceeds/);
  const again = await review();
  w.treasury.gold = 0.00036;
  await assert.rejects(table.send(w, again.ticket), /exceeds/);
  assert.equal(mock.mock.callCount(), 1);
  await review({ limit: 1, priceIn: 0, priceOut: 0 });
  hero.adapterConfig = {};
  testEnv(t, "OPENAI_API_KEY", "placeholder");
  await assert.rejects(review({ priceIn: 0, priceOut: 0 }), /prices/);
});

test("a lost response retains the reservation, hides provider details and never retries", async t => {
  const { w, plan, store, table, review } = setup(t);
  const q = await review();
  let reserved = 0;
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => {
    reserved = store.load().treasury.spent;
    throw Error("sensitive provider diagnostic");
  });
  const answer = await table.send(w, q.ticket);
  assert.equal(answer.answered, false);
  assert.equal(reserved, q.reserve);
  assert.equal(w.treasury.spent, q.reserve);
  assert.equal(plan().lines.at(-1)?.receipt?.status, "unknown");
  assert.doesNotMatch(JSON.stringify([plan(), answer]), /sensitive/);
  await assert.rejects(table.send(w, q.ticket));
  assert.equal(mock.mock.callCount(), 1);
});

test("the API adapters bound output, forbid redirects and reject tool and incomplete replies", async t => {
  const { w, hero, table, review, plan } = setup(t);
  testEnv(t, "ANTHROPIC_API_KEY", "fictional");
  testEnv(t, "OPENAI_API_KEY", "fictional");
  const calls: RequestInit[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    calls.push(options);
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: reply, tool_calls: [{}] } }],
      stop_reason: "max_tokens", content: [{ type: "text", text: reply }],
      usage: { prompt_tokens: 4, completion_tokens: 5, input_tokens: 4, output_tokens: 5 },
    });
  });
  hero.adapterConfig = {};
  for (const adapter of ["anthropic-api", "openai-compatible"] as const) {
    hero.adapter = adapter;
    const q = await review();
    assert.doesNotMatch(JSON.stringify(q), /fictional/);
    const r = await table.send(w, q.ticket);
    assert.equal(r.answered, false);
    assert.equal(r.receipt.status, "failed");
    assert.equal(plan().lines.at(-1)?.kind, "question");
    const options = calls.at(-1)!;
    assert.equal(options.redirect, "error");
    assert.ok(options.signal);
    const body = JSON.parse(String(options.body));
    assert.equal(body[adapter === "anthropic-api" ? "max_tokens" : "max_completion_tokens"], 128);
    assert.equal(body.tools, undefined);
  }
});

test("two play windows with the same invitation can spend only once and cannot swap tickets", async t => {
  const { dir, ask, store } = setup(t);
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => result);
  const a = await startPlay(dir), b = await startPlay(dir);
  t.after(() => { a.close(); b.close(); });
  async function cmd(address: string, data: object, auth = true) {
    const url = new URL(address);
    const res = await fetch(url.origin + "/api/cmd", {
      method: "POST", headers: auth ? { "x-fcrpg-token": url.searchParams.get("t")! } : {}, body: JSON.stringify(data),
    });
    if (!auth) return res.status;
    return res.json();
  }
  const preview = { cmd: "consultPreview", ...ask() };
  assert.equal(await cmd(a.url, preview, false), 403);
  const first = await cmd(a.url, preview), second = await cmd(b.url, preview);
  const send = (ticket: string) => ({ cmd: "consultSend", ticket });
  assert.equal((await cmd(a.url, send(second.ticket))).ok, false);
  const pair = await Promise.all([cmd(a.url, send(first.ticket)), cmd(b.url, send(second.ticket))]);
  assert.equal(pair.filter(r => r.ok).length, 1);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(store.load().treasury.spent, 0.00036);
});

test("a proposed diagram requires a private copy before sharing it or pinning it", async t => {
  const { w, dir, plan, store, table, review, run, ref } = setup(t);
  const drawing = { kind: "diagram", title: "Seat flow", items: [
    ["step", "Ask", 1, 1, 6, 3], ["choice", "Space?", 12, 1, 7, 3]], arrows: [[1, 2]] };
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => ({ ...result, output: JSON.stringify(drawing) }));
  const q = await review({ format: "diagram", tokens: 512, shared: [] });
  assert.match(q.prompt, /"kind":"diagram"/);
  assert.doesNotMatch(q.prompt, /PRIVATE|One seat/);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal((await table.send(w, q.ticket)).answered, true);
  const original = plan().lines.at(-1)!;
  assert.deepEqual(original.sketch, drawing);
  assert.equal(original.pinned, false);
  assert.equal(original.author, "Cass");
  assert.throws(() => run("pin", { ...ref(), line: original.id, pinned: true }), /copy/);
  assert.throws(() => run("draw", { ...ref(), line: original.id, sketch: drawing }), /changed/);
  await assert.rejects(review({ shared: [original.id] }), /selected notes/);
  run("draw", { ...ref(), sketch: { ...drawing, title: "Player copy" } });
  const copy = plan().lines.at(-1)!;
  assert.equal(copy.author, undefined);
  assert.doesNotMatch(run("draft", ref()).draft!, /Player copy/);
  const next = await review({ hero: "mira", shared: [copy.id], format: "mockup", tokens: 512 });
  assert.match(next.prompt, /Player copy/);
  assert.match(next.prompt, /1 → 2/);
  assert.doesNotMatch(next.prompt, /Seat flow|PRIVATE/);
  run("pin", { ...ref(), line: copy.id, pinned: true });
  const draft = notebook(dir, w, { ...ref(), action: "draft" }, "ja").draft!;
  assert.match(draft, /構成図 · Player copy/);
  assert.match(draft, /分岐 · Space/);
  await assert.rejects(table.send(w, next.ticket), /changed/);
  assert.equal(mock.mock.callCount(), 1);
  assert.doesNotMatch(JSON.stringify(store.load()), /Seat flow|Player copy/);
  assert.deepEqual(w.enemies, []);
});

test("a malformed or wrong-format proposal cannot change the plan and still costs the reported usage", async t => {
  const { w, plan, table, review } = setup(t);
  const bad = ["not JSON", '{"cmd":"approve"}', '{"kind":"diagram","title":"Other","items":[["step","A",1,1,4,2]],"arrows":[]}'];
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => ({ ...result, output: bad.shift()! }));
  await assert.rejects(review({ format: "html" }));
  for (let i = 1; i <= 3; i++) {
    const q = await review({ format: "mockup" });
    const r = await table.send(w, q.ticket);
    assert.equal(r.answered, false);
    assert.equal(r.receipt.status, "invalidSketch");
    assert.equal(r.receipt.gold, 0.00036);
    assert.equal(plan().lines.length, 2 + i); // question and receipt only
  }
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(w.treasury.spent, 0.00108);
  assert.doesNotMatch(JSON.stringify(plan()), /approve|Other|not JSON/);
});

test("specialists can propose instructions but cannot assert manual progress, publish or run them", async t => {
  const { run, review, table, ref, plan, w, store } = setup(t);
  const guide = { title: "Check the form", steps: [{ action: "Open preview", expect: "Form", stuck: "Wait" }] };
  const output = [{ ...guide, completed: 1 }, guide];
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => ({ ...result, output: JSON.stringify(output.shift()) }));
  const first = await review({ format: "guide", tokens: 512 });
  assert.match(first.prompt, /safe fallback/);
  assert.doesNotMatch(first.prompt, /PRIVATE/);
  assert.equal(mock.mock.callCount(), 0);
  const failed = await table.send(w, first.ticket);
  assert.equal(failed.receipt.status, "invalidGuide");
  assert.equal(failed.receipt.gold, 0.00036);
  assert.equal(plan().lines.at(-1)?.guide, undefined);
  const next = await review({ format: "guide", tokens: 512 });
  await table.send(w, next.ticket);
  const advice = plan().lines.at(-1)!;
  assert.deepEqual(advice.guide, guide);
  assert.throws(() => run("pin", { ...ref(), line: advice.id, pinned: true }));
  assert.throws(() => run("walk", { ...ref(), line: advice.id, step: "next" }));
  await assert.rejects(review({ shared: [advice.id] }));
  run("guide", { ...ref(), guide, completed: 1 });
  const line = plan().lines.at(-1)!;
  assert.equal(line.completed, undefined);
  run("walk", { ...ref(), line: line.id, step: "next" });
  const question = await review({ shared: [line.id] });
  assert.match(question.prompt, /If stuck · Wait/);
  assert.doesNotMatch(question.prompt, /completed|PRIVATE/);
  assert.equal(mock.mock.callCount(), 2);
  assert.doesNotMatch(JSON.stringify(store.load()), /Check the form|Open preview/);
  assert.equal(store.load().enemies.length, 0);
});

test("a Japanese specialist mockup stays inert until the player edits and saves a separate copy", { skip: skipBrowser }, async t => {
  const { dir, store, w, plan } = setup(t);
  w.settings = { playStyle: "story", language: "ja" };
  store.save(w);
  const mockup = { kind: "mockup", title: "受付", items: [
    ["heading", "予約", 1, 1, 10, 2], ["button", "<b>決定</b>", 1, 5, 9, 2]], arrows: [] };
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => ({ ...result, output: JSON.stringify(mockup) }));
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    async function click(selector: string) {
      const query = "document.querySelector(" + JSON.stringify(selector) + ")";
      await waitFor(async () => !!await page("!!" + query), 10000, selector);
      await page(query + ".click()");
    }
    await page("G.go('table').then(()=>true)");
    await click("[data-act=resume]");
    await click("[data-act=invite]");
    await click(".advisor-hero");
    await page("document.querySelector('.advisor textarea').value='画面を提案して'");
    await page("document.querySelectorAll('.advisor-rates input').forEach(e=>e.value=1)");
    await page("(()=>{let f=document.querySelector('.sk-format');f.value='mockup';f.dispatchEvent(new Event('change'))})()");
    await click("[data-act=review]");
    await waitFor(async () => !!await page("!!document.querySelector('[data-act=send]')"), 10000, "review");
    const prompt = String(await page("document.querySelector('.advisor .rt-message').textContent"));
    assert.match(prompt, /画面案/);
    assert.match(prompt, /"kind":"mockup"/);
    assert.doesNotMatch(prompt, /PRIVATE|One seat/);
    assert.equal(mock.mock.callCount(), 0);
    await click("[data-act=send]");
    await click("[data-act=openSketch]");
    assert.equal(mock.mock.callCount(), 1);
    assert.equal(await page("document.querySelectorAll('.sk-button b').length"), 0);
    assert.equal(await page("document.querySelector('.sk-button').textContent"), "<b>決定</b>");
    await click(".sk-button");
    await page("(()=>{let l=document.querySelector('.sk-label');l.value='確認';l.dispatchEvent(new Event('input'))})()");
    await click(".sk-head [data-act=copy]");
    await waitFor(async () => !await page("!!document.querySelector('.sk-grid')"), 10000, "copy");
    assert.deepEqual(plan().lines.at(-2)?.sketch, mockup);
    const saved = plan().lines.at(-1)!;
    assert.equal(saved.sketch?.items[1][1], "確認");
    assert.equal(saved.pinned, false);
    assert.equal(saved.author, undefined);
    assert.equal(store.load().enemies.length, 0);
  });
});

test("the player reviews each specialist invitation and the browser treats replies as private text", { skip: skipBrowser }, async t => {
  const { dir, plan } = setup(t);
  const mock = t.mock.method(ADAPTERS["openai-compatible"], "run", async () => result);
  const server = await startPlay(dir);
  t.after(() => server.close());
  await withGame(server.url, async page => {
    const wait = (s: string) => waitFor(async () => Boolean(await page("!!(" + s + ")")), 10000, s);
    async function click(key: string) {
      const selector = `document.querySelector('[data-act="${key}"]')`;
      await wait(selector);
      await page(selector + ".click()");
    }
    await page("G.go('table').then(()=>true)");
    await click("resume");
    await click("invite");
    await wait("document.querySelector('.advisor textarea')");
    assert.equal(await page("document.querySelectorAll('.advisor-note :checked').length"), 0);
    await page("document.querySelector('.advisor textarea').value='What now?'");
    await page("document.querySelectorAll('.advisor-rates input').forEach(e=>e.value=1)");
    await click("review");
    await wait("document.querySelector('[data-act=send]')");
    assert.equal(await page("document.querySelector('.advisor:last-child').textContent.includes(G.t('advisor.proxy'))"), true);
    assert.doesNotMatch(String(await page("document.querySelector('.advisor .rt-message').textContent")), /PRIVATE|One seat/);
    await click("back");
    assert.equal(mock.mock.callCount(), 0);
    await click("review");
    await click("send");
    await wait("document.querySelector('.rt-right').textContent.includes('AI · Cass')");
    assert.equal(await page("document.querySelector('.rt-right').textContent.includes(G.t('advisor.question'))"), true);
    assert.equal(await page("document.querySelectorAll('.rt-message b').length"), 0);
    assert.equal(plan().lines.at(-1)?.pinned, false);
    assert.equal(mock.mock.callCount(), 1);
  });
});
