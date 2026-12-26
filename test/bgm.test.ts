import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Theme = { bpm: number; lead: number[]; bass: number[]; leadType: string; bassType: string };
type BgmApi = {
  create: (opts?: Record<string, unknown>) => BgmCtl;
  THEMES: Record<string, Theme>;
};
type BgmCtl = {
  play: (name: string) => boolean;
  stop: () => boolean;
  unlock: () => boolean;
  setEnabled: (on: boolean) => boolean;
  setVolume: (v: string) => string;
  enabled: () => boolean;
  volume: () => string;
  gain: () => number;
  theme: () => string | null;
  playing: () => boolean;
  available: () => boolean;
  started: () => number;
  context: () => FakeCtx | null;
};

type FakeCtx = {
  state: string;
  currentTime: number;
  destination: object;
  started: number;
  resume: () => Promise<void>;
  createGain: () => { gain: { value: number; setValueAtTime: (v: number) => void; exponentialRampToValueAtTime: (v: number) => void }; connect: () => void };
  createOscillator: () => { type: string; frequency: { setValueAtTime: () => void }; connect: () => void; start: () => void; stop: () => void };
};

function loadBgm(): BgmApi {
  const src = readFileSync(join(root, "src/web/bgm.js"), "utf8");
  const module = { exports: {} as BgmApi };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as BgmApi;
}

function FakeAudio(this: FakeCtx) {
  this.state = "running";
  this.currentTime = 0;
  this.destination = {};
  this.started = 0;
  this.resume = () => { this.state = "running"; return Promise.resolve(); };
  this.createGain = () => ({
    gain: { value: 1, setValueAtTime(v: number) { this.value = v; }, exponentialRampToValueAtTime() {} },
    connect() {},
  });
  this.createOscillator = () => {
    const ctx = this;
    return {
      type: "square",
      frequency: { setValueAtTime() {} },
      connect() {},
      start() { ctx.started++; },
      stop() {},
    };
  };
}

test("BGM themes are looping triangle-bass and square-lead scores", () => {
  const Bgm = loadBgm();
  for (const name of ["town", "battle"]) {
    const th = Bgm.THEMES[name];
    assert.ok(th, name + " theme exists");
    assert.equal(th.lead.length, th.bass.length);
    assert.ok(th.lead.length >= 32);
    assert.equal(th.leadType, "square");
    assert.equal(th.bassType, "triangle");
    assert.ok(th.lead.some((n) => n > 0));
    assert.ok(th.bass.some((n) => n > 0));
  }
  assert.ok(Bgm.THEMES.battle.bpm > Bgm.THEMES.town.bpm);
});

test("BGM no-ops cleanly when WebAudio is missing", () => {
  const Bgm = loadBgm();
  const bgm = Bgm.create({ host: {}, enabled: true });
  assert.equal(bgm.available(), false);
  assert.equal(bgm.play("town"), false);
  assert.equal(bgm.unlock(), false);
});

test("BGM stays off until enabled, then starts after unlock", () => {
  const Bgm = loadBgm();
  const bgm = Bgm.create({ AudioContext: FakeAudio, enabled: false, volume: "med" });
  bgm.unlock();
  assert.equal(bgm.enabled(), false);
  assert.equal(bgm.gain(), 0);
  assert.equal(bgm.play("town"), false);
  assert.equal(bgm.playing(), false);
  bgm.setEnabled(true);
  assert.equal(bgm.play("town"), true);
  assert.equal(bgm.theme(), "town");
  assert.ok(bgm.started() > 0);
  assert.ok((bgm.context()?.started ?? 0) > 0);
  bgm.play("battle");
  assert.equal(bgm.theme(), "battle");
  bgm.stop();
  assert.equal(bgm.playing(), false);
  assert.equal(bgm.playing(), false);
  assert.equal(bgm.theme(), null);
});

test("BGM volume changes the master gain and mute stops playback", () => {
  const Bgm = loadBgm();
  const bgm = Bgm.create({ AudioContext: FakeAudio, enabled: true, volume: "med" });
  bgm.unlock();
  bgm.setVolume("low");
  assert.equal(bgm.volume(), "low");
  assert.ok(bgm.gain() < 0.06);
  bgm.setVolume("high");
  assert.ok(bgm.gain() > 0.12);
  assert.equal(bgm.play("battle"), true);
  bgm.stop();
  bgm.setEnabled(true);
  assert.equal(bgm.play("battle"), true);
  bgm.setEnabled(false);
  assert.equal(bgm.enabled(), false);
  assert.equal(bgm.gain(), 0);
  assert.equal(bgm.playing(), false);
});

test("BGM stays locked until unlock, matching the browser autoplay policy", () => {
  const Bgm = loadBgm();
  function Suspended(this: FakeCtx) {
    FakeAudio.call(this);
    this.state = "suspended";
  }
  const bgm = Bgm.create({ AudioContext: Suspended, enabled: true });
  assert.equal(bgm.play("town"), false);
  assert.equal(bgm.unlock(), true);
  assert.equal(bgm.play("town"), true);
  bgm.stop();
});
