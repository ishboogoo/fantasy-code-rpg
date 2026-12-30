// Zero-dependency 90s-RPG chiptune BGM. Triangle bass + square/pulse lead.
// ES5 so the canvas page can load this file directly. Node tests load the same file.
(function (root) {
  var VOL = { low: 0.045, med: 0.09, high: 0.15 };
  var LOOKAHEAD_MS = 80;
  var SCHEDULE_AHEAD = 0.18;

  function midi(n) {
    if (!n) return 0;
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  function AudioCtor(host) {
    host = host || root;
    return host.AudioContext || host.webkitAudioContext || null;
  }

  // Each step is an eighth note. 0 is a rest. Loops are short on purpose.
  var THEMES = {
    town: {
      bpm: 96,
      leadType: 'square',
      bassType: 'triangle',
      leadGain: 0.11,
      bassGain: 0.16,
      lead: [
        76, 0, 79, 76, 74, 0, 72, 0,
        71, 0, 72, 74, 76, 0, 74, 72,
        69, 0, 72, 76, 79, 0, 76, 0,
        74, 72, 71, 69, 67, 0, 72, 0,
        76, 79, 81, 79, 76, 0, 74, 0,
        72, 74, 76, 74, 72, 0, 71, 0,
        69, 72, 76, 79, 81, 79, 76, 74,
        72, 0, 67, 0, 72, 0, 0, 0,
      ],
      bass: [
        48, 0, 48, 0, 55, 0, 55, 0,
        47, 0, 47, 0, 43, 0, 43, 0,
        45, 0, 45, 0, 52, 0, 52, 0,
        43, 0, 43, 0, 48, 0, 48, 0,
        48, 0, 52, 0, 55, 0, 52, 0,
        45, 0, 48, 0, 52, 0, 47, 0,
        45, 0, 48, 0, 50, 0, 53, 0,
        48, 0, 43, 0, 48, 0, 48, 0,
      ],
    },
    battle: {
      bpm: 148,
      leadType: 'square',
      bassType: 'triangle',
      leadGain: 0.13,
      bassGain: 0.18,
      lead: [
        69, 72, 76, 72, 69, 67, 69, 0,
        71, 74, 77, 74, 71, 69, 71, 0,
        72, 76, 79, 76, 72, 71, 72, 74,
        76, 74, 72, 71, 69, 67, 69, 0,
        81, 79, 76, 79, 81, 84, 81, 79,
        77, 76, 74, 76, 77, 81, 77, 76,
        76, 72, 69, 72, 76, 79, 76, 72,
        71, 74, 77, 74, 69, 0, 69, 0,
      ],
      bass: [
        45, 45, 52, 45, 45, 45, 52, 45,
        43, 43, 50, 43, 43, 43, 50, 43,
        41, 41, 48, 41, 41, 41, 48, 41,
        40, 40, 47, 40, 45, 45, 52, 45,
        45, 45, 52, 45, 48, 48, 55, 48,
        43, 43, 50, 43, 47, 47, 53, 47,
        41, 41, 48, 41, 45, 45, 52, 45,
        40, 40, 47, 40, 45, 45, 45, 0,
      ],
    },
  };

  function envGain(ctx, dest, t0, dur, peak) {
    var g = ctx.createGain();
    var p = Math.max(0.0001, peak);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(p, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.04, dur));
    g.connect(dest);
    return g;
  }

  function tone(ctx, dest, type, freq, t0, dur, peak) {
    if (!freq) return null;
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, freq), t0);
    var g = envGain(ctx, dest, t0, dur, peak);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
    return o;
  }

  function create(opts) {
    opts = opts || {};
    var host = opts.host || root;
    var enabled = !!opts.enabled;
    var volume = VOL[opts.volume] != null ? opts.volume : (opts.volume || 'med');
    if (VOL[volume] == null) volume = 'med';
    var ctx = null;
    var master = null;
    var unlocked = false;
    var theme = null;
    var step = 0;
    var nextTime = 0;
    var timer = null;
    var playing = false;
    var started = 0;
    var Ctor = opts.AudioContext || AudioCtor(host);

    var mix = 1;
    function gainValue() { return enabled ? mix * (VOL[volume] || VOL.med) : 0; }
    // A temporary scene mix never writes the player's volume preference.
    function setMix(value) {
      if (mix === value) return;
      mix = value;
      if (master && master.gain.setTargetAtTime) master.gain.setTargetAtTime(gainValue(), ctx.currentTime, .09);
      else applyGain();
    }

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

    function stepDur(th) { return 60 / th.bpm / 2; }

    function schedule() {
      if (!playing || !ctx || !theme) return;
      var th = THEMES[theme];
      if (!th) return;
      var dur = stepDur(th);
      var horizon = (ctx.currentTime || 0) + SCHEDULE_AHEAD;
      while (nextTime < horizon) {
        var i = step % th.lead.length;
        var t0 = nextTime;
        tone(ctx, master, th.leadType, midi(th.lead[i]), t0, dur * 0.86, th.leadGain);
        tone(ctx, master, th.bassType, midi(th.bass[i]), t0, dur * 0.92, th.bassGain);
        started++;
        step++;
        nextTime += dur;
      }
    }

    function arm() {
      if (timer) return;
      timer = setInterval(schedule, LOOKAHEAD_MS);
      if (timer && typeof timer.unref === 'function') timer.unref();
    }

    function disarm() {
      if (timer) { clearInterval(timer); timer = null; }
    }

    function stop() {
      playing = false;
      disarm();
      theme = null;
      step = 0;
      applyGain();
      return true;
    }

    function play(name) {
      try {
        if (!THEMES[name]) return false;
        if (!enabled) { stop(); return false; }
        var c = ensure();
        if (!c || !master) return false;
        if (c.state === 'suspended') {
          if (!unlocked) return false;
          unlock();
        }
        if (playing && theme === name) { applyGain(); return true; }
        theme = name;
        step = 0;
        nextTime = (c.currentTime || 0) + 0.04;
        playing = true;
        applyGain();
        schedule();
        arm();
        return true;
      } catch (e) {
        return false;
      }
    }

    function setEnabled(on) {
      enabled = !!on;
      applyGain();
      if (!enabled) stop();
      return enabled;
    }

    function setVolume(v) {
      if (VOL[v] != null) volume = v;
      else if (typeof v === 'number') volume = v < 0.34 ? 'low' : v < 0.67 ? 'med' : 'high';
      applyGain();
      return volume;
    }

    return {
      play: play,
      stop: stop,
      unlock: unlock,
      setEnabled: setEnabled,
      setVolume: setVolume,
      setMix: setMix,
      enabled: function () { return enabled; },
      volume: function () { return volume; },
      gain: gainValue,
      theme: function () { return theme; },
      playing: function () { return playing; },
      available: function () { return !!Ctor; },
      context: function () { return ctx; },
      started: function () { return started; },
      themes: Object.keys(THEMES),
      THEMES: THEMES,
    };
  }

  var Bgm = { create: create, VOL: VOL, THEMES: THEMES, midi: midi };
  root.Bgm = Bgm;
  if (typeof module !== 'undefined' && module.exports) module.exports = Bgm;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
