import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

type Event = Record<string, unknown>;
type Note = { kind: string; hero: string; from?: string; last?: Note };
type Observer = { observe(e: Event): { hp: number; delta: number } | undefined; stop(): void };
type Feedback = {
  create(paint: (note: Note | null) => void, play: (name: string) => void, now: () => number): Observer;
  enabled(mode: string | null, name: string, focused: boolean): boolean;
};

function fixture() {
  let now = 0;
  const timers = new Map<() => void, number>();
  const window = {} as { Feedback: Feedback };
  runInNewContext(readFileSync(new URL("../src/web/feedback.js", import.meta.url), "utf8"), {
    window,
    setTimeout(fn: () => void, ms: number) { timers.set(fn, now + ms); return fn; },
    clearTimeout(id: () => void) { timers.delete(id); },
  });
  function tick(ms: number) {
    now += ms;
    for (const [fn, due] of timers) if (now >= due) { timers.delete(fn); fn(); }
  }
  const sounds: string[] = [], notes: (Note | null)[] = [];
  const observer = window.Feedback.create(n => notes.push(n), s => sounds.push(s), () => now);
  function send(type: string, data: Event = {}) { return observer.observe({ type, ...data }); }
  send("battle_start", { battle: "one", quest: { hp: 4 } });
  return { send, tick, stop: observer.stop, sounds, last: () => notes.at(-1), enabled: window.Feedback.enabled };
}

test("search bursts, attempts, real handoffs and journal stamps never imply damage", () => {
  const { send, tick, last, sounds } = fixture();
  send("turn", { hero: "aria" });
  for (const move of ["SCAN", "SCRY", "SCAN"]) send("action", { move, allowed: true });
  tick(499);
  send("action", { move: "FORGE", allowed: true });
  assert.equal(last()?.kind, "forge", "the text stays current even when sound is limited");
  assert.deepEqual(sounds, ["search"]);
  tick(1);
  send("action", { move: "FORGE", allowed: true });
  send("turn_end", { hero: "aria" });
  send("turn", { hero: "rook", transfer: "stale" });
  send("action", { move: "TRIAL", allowed: true });
  send("save_point", { hero: "rook" });
  send("turn", { hero: "aria", transfer: "delivered" });
  assert.equal(last()?.from, "rook");
  assert.deepEqual(sounds, ["search", "forge", "trial", "save", "relay"]);
});

test("six quiet seconds show the last step, with no countdown through decisions or scene exit", () => {
  const { send, tick, last, sounds, stop } = fixture();
  send("turn", { hero: "aria" });
  send("action", { move: "SCAN", allowed: true });
  tick(5999);
  assert.equal(last()?.kind, "search");
  tick(1);
  assert.equal(last()?.kind, "thinking");
  assert.equal(last()?.last?.kind, "search");
  send("ask", { ask: "one" });
  tick(8000);
  assert.equal(last()?.kind, "prompt");
  send("answer", { ask: "one", decision: "deny" });
  send("say", { text: "✖ something failed" });
  assert.equal(last()?.kind, "ward");
  send("ask", { ask: "two" });
  send("answer", { ask: "two", expired: true });
  send("action", { allowed: false, move: "CAST" });
  assert.deepEqual(sounds, ["search", "ward", "ward", "ward"]);
  send("turn_end", { hero: "aria" });
  tick(10000);
  assert.equal(last()?.kind, "checking");
  send("turn", { hero: "rook" });
  stop();
  tick(10000);
  assert.equal(last()?.kind, "turn");
});

test("Pincer counts the best copy, including one heal per regression and damage at judgment", () => {
  const { send, sounds } = fixture();
  const check = (copy: string, hp: number) => send("progress", { copy, hp })?.hp;
  assert.equal(check("a", 3), 3);
  assert.equal(check("b", 3), 3);
  assert.equal(check("b", 4), 3);
  send("enemy_heal", { copy: "b", hp: 4 });
  assert.deepEqual(sounds, ["slash"]);
  assert.equal(check("a", 4), 4);
  send("enemy_heal", { copy: "a", hp: 4 });
  send("enemy_heal", { hp: 4 });
  assert.equal(check("a", 2), 2);
  assert.equal(check("b", 2), 2);
  send("verdict", { hp: 1, outcome: "victory" });
  send("battle_end", { review: "pending", outcome: "victory" });
  send("battle_end", { review: "pending", outcome: "victory" });
  assert.deepEqual(sounds, ["slash", "heal", "crit", "slash", "pending"]);
});

test("replay and stale reports stay silent, including a victory verdict", () => {
  const { send, sounds, last } = fixture();
  send("turn", { hero: "aria", replay: true });
  send("action", { move: "SCAN", replay: true });
  send("progress", { copy: "a", hp: 0, replay: true });
  send("verdict", { hp: 0, outcome: "victory", replay: true });
  send("battle_end", { review: "pending", replay: true });
  assert.equal(last()?.kind, "pending");
  send("battle_start", { battle: "two", quest: { hp: 1 } });
  send("battle_end", { battle: "one", review: "pending" });
  send("turn", { hero: "aria" });
  send("verdict", { hp: 1, outcome: "victory" });
  assert.deepEqual(sounds, []);
});

test("only a focused player hears requests, including in questions-only mode", () => {
  const { enabled } = fixture();
  for (const name of ["search", "prompt", "pending", "trial", "ward", "victory", "step"]) {
    assert.equal(enabled("off", name, true), false);
    assert.equal(enabled("on", name, false), false);
    assert.equal(enabled(null, name, true), true);
    assert.equal(enabled("questions", name, true), ["prompt", "pending"].includes(name));
  }
});

test("a parallel worker still waiting keeps its own last step after the other worker ends", () => {
  const { send, tick, last } = fixture();
  send("turn", { hero: "aria" });
  send("action", { hero: "aria", move: "SCAN", allowed: true });
  send("turn", { hero: "rook" });
  send("action", { hero: "rook", move: "TRIAL", allowed: true });
  send("turn_end", { hero: "rook" });
  tick(6000);
  assert.equal(last()?.kind, "thinking");
  assert.equal(last()?.hero, "aria");
  assert.equal(last()?.last?.kind, "search");
  send("checkpoint", { id: "first" });
  send("checkpoint", { id: "second" });
  send("checkpoint_end", { id: "first" });
  tick(7000);
  assert.equal(last()?.kind, "prompt");
  send("checkpoint_end", { id: "second" });
  send("idle");
  tick(7000);
  assert.equal(last(), null);
});

test("simultaneous questions knock once each when displayed, and a reconnect stays silent", async () => {
  type Ask = { id: string };
  let asks: Ask[] = [];
  let receive!: (e: Event) => void, reconnect!: () => void;
  const opened: [string, boolean][] = [];
  const G = {
    refresh: async () => ({ asks }), go() {}, closeAsk() {}, closeCheckpoint() {},
    onEvent(fn: typeof receive) { receive = fn; },
    connect(fn: typeof reconnect) { reconnect = fn; },
    showAsk(ask: Ask, live: boolean) { opened.push([ask.id, live]); },
  };
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  runInNewContext(readFileSync(new URL("../src/web/main.js", import.meta.url), "utf8"), { G });
  await flush();
  asks = [{ id: "a" }, { id: "b" }];
  receive({ type: "ask", ask: "a" });
  receive({ type: "ask", ask: "b" });
  await flush();
  asks = asks.slice(1);
  receive({ type: "answer", ask: "a" });
  await flush();
  reconnect();
  await flush();
  assert.deepEqual(opened, [["a", true], ["b", true], ["b", false]]);
  asks = [{ id: "late" }];
  receive({ type: "ask", ask: "late" });
  asks = [];
  receive({ type: "answer", ask: "late" });
  await flush();
  assert.equal(opened.length, 3, "an answered question cannot reopen from an older refresh");
});
