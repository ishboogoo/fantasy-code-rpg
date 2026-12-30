// Zero-dependency 90s-RPG chiptune SFX. Square, triangle and noise only.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  var VOL = { low: 0.22, med: 0.48, high: 0.78 };
  var STEP_MS = 180;

  function nowMs(clock) {
    if (clock) return clock();
    if (typeof performance !== 'undefined' && performance.now) return performance.now();
    return Date.now();
  }

  function AudioCtor(host) {
    host = host || root;
    return host.AudioContext || host.webkitAudioContext || null;
  }

  function envGain(ctx, dest, t0, dur, peak) {
    var g = ctx.createGain();
    var p = Math.max(0.0001, peak);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(p, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.03, dur));
    g.connect(dest);
    return g;
  }

  function tone(ctx, dest, type, freq, t0, dur, peak, slide) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
    var g = envGain(ctx, dest, t0, dur, peak);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    return o;
  }

  function noiseBurst(ctx, dest, t0, dur, peak) {
    if (!ctx.createBuffer || !ctx.createBufferSource) {
      tone(ctx, dest, 'square', 180, t0, dur, peak * 0.6, 60);
      return;
    }
    var rate = ctx.sampleRate || 22050;
    var n = Math.max(1, Math.floor(rate * dur));
    var buf = ctx.createBuffer(1, n, rate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var g = envGain(ctx, dest, t0, dur, peak);
    src.connect(g);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function seq(ctx, dest, notes) {
    var t = ctx.currentTime || 0;
    notes.forEach(function (n) {
      tone(ctx, dest, n.type || 'square', n.f, t + (n.at || 0), n.d || 0.08, n.g == null ? 0.18 : n.g, n.slide);
    });
  }

  var PATCH = {
    // Short, non-looping Foley. Keep work sounds lighter than a measured hit.
    search: function (c, out) {
      var t = c.currentTime;
      noiseBurst(c, out, t, .12, .065);
      noiseBurst(c, out, t + .065, .15, .045);
      tone(c, out, 'triangle', 740, t + .04, .19, .055, 1090);
    },
    forge: function (c, out) {
      var t = c.currentTime;
      noiseBurst(c, out, t, .04, .13);
      tone(c, out, 'triangle', 264, t, .11, .15, 118);
      tone(c, out, 'triangle', 1460, t, .35, .08, 1380);
      tone(c, out, 'triangle', 2183, t, .2, .042);
    },
    trial: function (c, out) {
      tone(c, out, 'triangle', 160, c.currentTime, .34, .14, 620);
      noiseBurst(c, out, c.currentTime + .045, .17, .045);
    },
    portal: function (c, out) {
      tone(c, out, 'triangle', 225, c.currentTime, .39, .12, 860);
      tone(c, out, 'triangle', 890, c.currentTime, .36, .065, 225);
    },
    relay: function (c, out) {
      tone(c, out, 'triangle', 490, c.currentTime, .2, .12, 810);
      tone(c, out, 'triangle', 810, c.currentTime + .12, .23, .1, 650);
    },
    ward: function (c, out) {
      tone(c, out, 'triangle', 235, c.currentTime, .19, .17, 107);
      noiseBurst(c, out, c.currentTime, .055, .07);
    },
    save: function (c, out) {
      noiseBurst(c, out, c.currentTime, .16, .07);
      tone(c, out, 'triangle', 350, c.currentTime + .07, .09, .13, 130);
    },
    prompt: function (c, out) {
      var t = c.currentTime;
      tone(c, out, 'triangle', 420, t, .22, .22, 285);
      tone(c, out, 'triangle', 925, t, .105, .095, 740);
      noiseBurst(c, out, t, .055, .085);
    },
    pending: function (c, out) {
      noiseBurst(c, out, c.currentTime, .16, .08);
      PATCH.prompt(c, out);
    },
    step: function (ctx, dest) {
      tone(ctx, dest, 'triangle', 140, ctx.currentTime, 0.05, 0.12, 90);
    },
    door: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 523, at: 0, d: 0.09, g: 0.16, type: 'square' },
        { f: 659, at: 0.07, d: 0.1, g: 0.16, type: 'square' },
        { f: 784, at: 0.14, d: 0.16, g: 0.18, type: 'triangle' },
      ]);
    },
    blip: function (ctx, dest) {
      tone(ctx, dest, 'square', 880, ctx.currentTime, 0.045, 0.12);
    },
    confirm: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 659, at: 0, d: 0.07, g: 0.16 },
        { f: 988, at: 0.06, d: 0.12, g: 0.18, type: 'triangle' },
      ]);
    },
    cancel: function (ctx, dest) {
      tone(ctx, dest, 'square', 220, ctx.currentTime, 0.12, 0.14, 110);
      tone(ctx, dest, 'square', 165, ctx.currentTime + 0.05, 0.1, 0.1, 90);
    },
    slash: function (ctx, dest) {
      noiseBurst(ctx, dest, ctx.currentTime, 0.09, 0.22);
      tone(ctx, dest, 'square', 420, ctx.currentTime, 0.08, 0.12, 180);
    },
    spell: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 392, at: 0, d: 0.08, g: 0.12, type: 'triangle' },
        { f: 523, at: 0.06, d: 0.08, g: 0.13, type: 'square' },
        { f: 784, at: 0.12, d: 0.14, g: 0.14, type: 'triangle', slide: 988 },
      ]);
    },
    crit: function (ctx, dest) {
      noiseBurst(ctx, dest, ctx.currentTime, 0.12, 0.28);
      seq(ctx, dest, [
        { f: 196, at: 0, d: 0.08, g: 0.2, type: 'square', slide: 98 },
        { f: 784, at: 0.04, d: 0.1, g: 0.16 },
        { f: 1175, at: 0.1, d: 0.12, g: 0.14, type: 'triangle' },
      ]);
    },
    combo: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 659, at: 0, d: 0.08, g: 0.16 },
        { f: 880, at: 0.05, d: 0.08, g: 0.16 },
        { f: 988, at: 0.12, d: 0.1, g: 0.17, type: 'triangle' },
        { f: 1319, at: 0.18, d: 0.14, g: 0.16, type: 'triangle' },
      ]);
    },
    overdrive: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 262, at: 0, d: 0.1, g: 0.14, type: 'triangle' },
        { f: 330, at: 0.08, d: 0.1, g: 0.15 },
        { f: 392, at: 0.16, d: 0.1, g: 0.16 },
        { f: 523, at: 0.24, d: 0.12, g: 0.17 },
        { f: 659, at: 0.34, d: 0.12, g: 0.18 },
        { f: 784, at: 0.44, d: 0.18, g: 0.18, type: 'triangle' },
        { f: 1046, at: 0.56, d: 0.22, g: 0.16, type: 'triangle' },
      ]);
    },
    heal: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 523, at: 0, d: 0.1, g: 0.12, type: 'triangle' },
        { f: 659, at: 0.08, d: 0.1, g: 0.13, type: 'triangle' },
        { f: 784, at: 0.16, d: 0.16, g: 0.14, type: 'triangle' },
      ]);
    },
    status: function (ctx, dest) {
      tone(ctx, dest, 'square', 311, ctx.currentTime, 0.1, 0.14, 196);
      tone(ctx, dest, 'square', 233, ctx.currentTime + 0.08, 0.14, 0.12, 147);
    },
    trophy: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 659, at: 0, d: 0.08, g: 0.14, type: 'triangle' },
        { f: 784, at: 0.07, d: 0.08, g: 0.15 },
        { f: 988, at: 0.14, d: 0.1, g: 0.16 },
        { f: 1319, at: 0.24, d: 0.2, g: 0.16, type: 'triangle' },
      ]);
    },
    victory: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 523, at: 0, d: 0.1, g: 0.16 },
        { f: 659, at: 0.1, d: 0.1, g: 0.16 },
        { f: 784, at: 0.2, d: 0.1, g: 0.17 },
        { f: 1046, at: 0.32, d: 0.28, g: 0.18, type: 'triangle' },
      ]);
    },
    defeat: function (ctx, dest) {
      seq(ctx, dest, [
        { f: 392, at: 0, d: 0.14, g: 0.14, type: 'triangle', slide: 330 },
        { f: 311, at: 0.14, d: 0.16, g: 0.13, type: 'square', slide: 247 },
        { f: 196, at: 0.3, d: 0.28, g: 0.14, type: 'triangle', slide: 110 },
      ]);
    },
  };

  function create(opts) {
    opts = opts || {};
    var host = opts.host || root;
    var clock = opts.now;
    var muted = !!opts.muted;
    var volume = VOL[opts.volume] != null ? opts.volume : (opts.volume || 'med');
    if (VOL[volume] == null) volume = 'med';
    var ctx = null;
    var master = null;
    var unlocked = false;
    var lastStep = -1e9;
    var played = [];
    var Ctor = opts.AudioContext || AudioCtor(host);

    function gainValue() { return muted ? 0 : (VOL[volume] || VOL.med); }

    function applyGain() {
      if (!master) return;
      try { master.gain.setValueAtTime(gainValue(), ctx.currentTime || 0); } catch (e) {
        try { master.gain.value = gainValue(); } catch (e2) {}
      }
    }

    function ensure() {
      if (ctx) return ctx;
      if (!Ctor) return null;
      try { ctx = new Ctor(); } catch (e) { ctx = null; return null; }
      try {
        master = ctx.createGain();
        master.connect(ctx.destination);
        applyGain();
      } catch (e) {
        ctx = null; master = null; return null;
      }
      return ctx;
    }

    function unlock() {
      var c = ensure();
      if (!c) return false;
      unlocked = true;
      if (c.state === 'suspended' && c.resume) {
        try {
          var p = c.resume();
          if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      }
      return true;
    }

    function play(name) {
      try {
        if (!PATCH[name]) return false;
        if (muted) { played.push({ name: name, skipped: 'mute' }); return false; }
        if (name === 'step') {
          var t = nowMs(clock);
          if (t - lastStep < STEP_MS) { played.push({ name: name, skipped: 'rate' }); return false; }
          lastStep = t;
        }
        var c = ensure();
        if (!c || !master) { played.push({ name: name, skipped: 'no-audio' }); return false; }
        if (c.state === 'suspended') {
          if (!unlocked) { played.push({ name: name, skipped: 'locked' }); return false; }
          unlock();
        }
        applyGain();
        PATCH[name](c, master);
        played.push({ name: name, skipped: null });
        return true;
      } catch (e) {
        return false;
      }
    }

    function setMuted(on) { muted = !!on; applyGain(); return muted; }
    function setVolume(v) {
      if (VOL[v] != null) volume = v;
      else if (typeof v === 'number') volume = v < 0.34 ? 'low' : v < 0.67 ? 'med' : 'high';
      applyGain();
      return volume;
    }

    return {
      play: play,
      unlock: unlock,
      setMuted: setMuted,
      setVolume: setVolume,
      muted: function () { return muted; },
      volume: function () { return volume; },
      gain: gainValue,
      available: function () { return !!Ctor; },
      context: function () { return ctx; },
      log: function () { return played.slice(); },
      STEP_MS: STEP_MS,
      names: Object.keys(PATCH),
    };
  }

  var Sfx = { create: create, VOL: VOL, STEP_MS: STEP_MS, PATCH: PATCH };
  root.Sfx = Sfx;
  if (typeof module !== 'undefined' && module.exports) module.exports = Sfx;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
