import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type SfxApi = {
  create: (opts?: Record<string, unknown>) => SfxCtl;
  STEP_MS: number;
};
type SfxCtl = {
  play: (name: string) => boolean;
  unlock: () => boolean;
  setMuted: (on: boolean) => boolean;
  setVolume: (v: string) => string;
  muted: () => boolean;
  volume: () => string;
  gain: () => number;
  available: () => boolean;
  log: () => { name: string; skipped: string | null }[];
  context: () => FakeCtx | null;
};

type FakeCtx = {
  state: string;
  currentTime: number;
  destination: object;
  started: number;
  resume: () => Promise<void>;
  createGain: () => { gain: { value: number; setValueAtTime: (v: number) => void; exponentialRampToValueAtTime: (v: number) => void }; connect: () => void };
  createOscillator: () => { type: string; frequency: { setValueAtTime: () => void; exponentialRampToValueAtTime: () => void }; connect: () => void; start: () => void; stop: () => void };
  createBuffer: (c: number, n: number, r: number) => { getChannelData: () => Float32Array };
  createBufferSource: () => { buffer: unknown; connect: () => void; start: () => void; stop: () => void };
  sampleRate: number;
};

function loadSfx(): SfxApi {
  const src = readFileSync(join(root, "src/web/sfx.js"), "utf8");
  const module = { exports: {} as SfxApi };
  const fn = new Function("module", "window", src + "\nreturn module.exports;");
  return fn(module, {}) as SfxApi;
}

function FakeAudio(this: FakeCtx) {
  this.state = "running";
  this.currentTime = 0;
  this.destination = {};
  this.started = 0;
  this.sampleRate = 22050;
  this.resume = () => { this.state = "running"; return Promise.resolve(); };
  this.createGain = () => ({
    gain: { value: 1, setValueAtTime(v: number) { this.value = v; }, exponentialRampToValueAtTime() {} },
    connect() {},
  });
  this.createOscillator = () => {
    const ctx = this;
    return {
      type: "square",
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {},
      start() { ctx.started++; },
      stop() {},
    };
  };
  this.createBuffer = (_c, n) => ({ getChannelData: () => new Float32Array(n) });
  this.createBufferSource = () => {
    const ctx = this;
    return { buffer: null, connect() {}, start() { ctx.started++; }, stop() {} };
  };
}

test("SFX no-ops cleanly when WebAudio is missing", () => {
  const Sfx = loadSfx();
  const sfx = Sfx.create({ host: {} });
  assert.equal(sfx.available(), false);
  for (const name of ["step", "door", "blip", "confirm", "cancel", "slash", "spell", "crit", "combo", "overdrive", "heal", "status", "victory", "defeat"]) {
    assert.equal(sfx.play(name), false);
  }
  assert.equal(sfx.unlock(), false);
});

test("SFX mute silences playback and volume changes the master gain", () => {
  const Sfx = loadSfx();
  const sfx = Sfx.create({ AudioContext: FakeAudio, volume: "med" });
  sfx.unlock();
  assert.equal(sfx.play("confirm"), true);
  assert.ok((sfx.context()?.started ?? 0) > 0);
  const started = sfx.context()!.started;
  sfx.setMuted(true);
  assert.equal(sfx.muted(), true);
  assert.equal(sfx.gain(), 0);
  assert.equal(sfx.play("slash"), false);
  assert.equal(sfx.context()!.started, started);
  sfx.setMuted(false);
  sfx.setVolume("low");
  assert.equal(sfx.volume(), "low");
  assert.ok(sfx.gain() < 0.3);
  sfx.setVolume("high");
  assert.ok(sfx.gain() > 0.7);
  assert.equal(sfx.play("victory"), true);
});

test("town footsteps are rate-limited", () => {
  const Sfx = loadSfx();
  let t = 1000;
  const sfx = Sfx.create({ AudioContext: FakeAudio, now: () => t });
  sfx.unlock();
  assert.equal(sfx.play("step"), true);
  t += 40;
  assert.equal(sfx.play("step"), false);
  assert.equal(sfx.log().at(-1)?.skipped, "rate");
  t += Sfx.STEP_MS;
  assert.equal(sfx.play("step"), true);
});

test("SFX stays locked until unlock, matching the browser autoplay policy", () => {
  const Sfx = loadSfx();
  function Suspended(this: FakeCtx) {
    FakeAudio.call(this);
    this.state = "suspended";
  }
  const sfx = Sfx.create({ AudioContext: Suspended });
  assert.equal(sfx.play("blip"), false);
  assert.equal(sfx.log().at(-1)?.skipped, "locked");
  assert.equal(sfx.unlock(), true);
  assert.equal(sfx.play("blip"), true);
});
