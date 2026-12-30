// The victory clip: a won battle, told again in about 15 seconds and saved as a video on this computer.
//
// The video is drawn here from what src/clip.ts sends, on a canvas of its own. It is not a recording of the
// screen, so nothing else on the page or the desktop can end up in it, and the browser asks for no permission.
// Nothing is uploaded: the finished file goes to the browser's own downloads.
(function () {
  'use strict';
  var G = window.G, t = G.t, el = G.el;
  var W = 1280, H = 720, FPS = 30, PX = 4;
  var INTRO = 2.4, BEAT = 1.1, FINAL = 2.3, RESULT = 4.6;
  // The first one this browser can write. MP4 with AAC sound is what most sites and players take.
  var TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.640028,opus',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

  function videoType() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return '';
    return TYPES.filter(function (x) { return MediaRecorder.isTypeSupported(x); })[0] || '';
  }
  /** X takes MP4 with AAC sound and nothing else. Chrome and Edge write that on Windows and Mac, not on Linux. */
  function postable() { return /mp4a/.test(videoType()); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- Drawing ----------

  function font(g, size) { g.font = size + 'px DotGothic16, monospace'; }
  function write(g, s, x, y, size, color, align) {
    font(g, size); g.textAlign = align || 'left'; g.textBaseline = 'alphabetic';
    var d = Math.max(2, Math.round(size / 12));
    g.fillStyle = 'rgba(9,13,26,.9)'; g.fillText(s, x + d, y + d);
    g.fillStyle = color; g.fillText(s, x, y);
  }
  function fit(g, s, max, size) {
    font(g, size);
    if (g.measureText(s).width <= max) return s;
    var c = Array.from(s);
    while (c.length > 1 && g.measureText(c.join('') + '…').width > max) c.pop();
    return c.join('') + '…';
  }
  /** Up to `most` lines, broken at spaces where there are any. */
  function lines(g, s, max, size, most) {
    font(g, size);
    var out = [], rest = s;
    while (rest && out.length < most) {
      if (out.length === most - 1 || g.measureText(rest).width <= max) { out.push(fit(g, rest, max, size)); break; }
      var c = Array.from(rest), n = c.length;
      while (n > 1 && g.measureText(c.slice(0, n).join('')).width > max) n--;
      var line = c.slice(0, n).join(''), space = line.lastIndexOf(' ');
      if (space > line.length / 2) line = line.slice(0, space);
      out.push(line); rest = rest.slice(line.length).trim();
    }
    return out;
  }
  /** The game's window: indigo, with an ivory and gold frame. */
  function win(g, x, y, w, h) {
    var a = g.createLinearGradient(0, y, 0, y + h);
    a.addColorStop(0, '#15204a'); a.addColorStop(.48, '#10183a'); a.addColorStop(1, '#0a1026');
    g.fillStyle = '#090d1a'; g.fillRect(x - 9, y - 9, w + 18, h + 18);
    g.fillStyle = '#c8a45c'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
    g.fillStyle = '#e8dcc4'; g.fillRect(x - 4, y - 4, w + 8, h + 8);
    g.fillStyle = '#c8a45c'; g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle = a; g.fillRect(x + 1, y + 1, w - 2, h - 2);
  }
  function white(cv) {
    var c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    var g = c.getContext('2d'); g.drawImage(cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff6d0'; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  /** Everything a clip needs, worked out once: when each moment comes, the pictures, and where they stand. */
  function stageFor(clip) {
    var s = { clip: clip, marks: [], heroes: [], foes: [] };
    var at = INTRO, hp = clip.foe.hp, form = 0;
    clip.beats.forEach(function (b) {
      var long = b.kind === 'final' ? FINAL : BEAT, m = { at: at, long: long, b: b, before: hp, after: b.hp === undefined ? hp : b.hp };
      if (b.kind === 'form') form = b.stage;
      m.form = form; hp = m.after; at += long; s.marks.push(m);
    });
    s.won = s.marks[s.marks.length - 1].at;
    s.result = at; s.long = at + RESULT;

    s.field = document.createElement('canvas'); s.field.width = W / PX; s.field.height = H / PX;
    G.paintField(s.field, 1, true);

    var party = clip.heroes.map(function (id) { return G.hero(id); }).filter(Boolean).slice(0, 8), n = party.length;
    var k = n <= 3 ? 4 : n <= 5 ? 3 : 2, step = Math.min(150, 560 / Math.max(1, n - 1));
    party.forEach(function (c, i) {
      var pose = {}; ['idle', 'attack', 'victory'].forEach(function (p) { pose[p] = G.battleHeroCanvas(c, p, k); });
      s.heroes.push({ c: c, pose: pose, x: W - 130 - i * step, y: 610 - (i % 2) * 44 });
    });
    s.heroes.sort(function (a, b) { return a.y - b.y; });

    var foes = clip.foe.fleet.slice().sort(function (a, b) { return (a.role === 'boss' ? 1 : 0) - (b.role === 'boss' ? 1 : 0); });
    var small = 0;
    foes.forEach(function (f) {
      var boss = f.role === 'boss', spr = G.foeSprite(f), room = boss ? 330 : 170, z = 6;
      while (z > 1 && (spr.H * z > room || spr.W * z > (boss ? 420 : 220))) z--;
      var one = { f: f, boss: boss, k: z, art: {}, x: boss ? 290 : [104, 500, 170, 440][small % 4], y: boss ? 612 : 560 };
      if (!boss) small++;
      s.foes.push(one);
    });
    return s;
  }
  function foeArt(one, form) {
    var stage = one.boss ? Math.max(one.f.stage, form) : one.f.stage;
    if (!one.art[stage]) { var cv = G.foeCanvas(Object.assign({}, one.f, { stage: stage }), one.k); one.art[stage] = { cv: cv, lit: white(cv) }; }
    return one.art[stage];
  }

  function heroName(s, id) { var h = s.heroes.filter(function (x) { return x.c.id === id; })[0]; return h ? h.c.name : ''; }
  /** What a moment says. Only the kind of monster is named: a quest's own name shows once, at the top, if it may. */
  function words(s, m) {
    var b = m.b, foe = cap(G.kind(s.clip.foe.fleet.filter(function (f) { return f.role === 'boss'; }).concat(s.clip.foe.fleet)[0].kind)), who = heroName(s, b.hero);
    if (b.kind === 'move') return who ? t('clip.moves.' + b.move, { who: who }) + (b.file ? t('clip.on', { file: b.file }) : '') : '';
    if (b.kind === 'block') return who ? t('blocks', { who: who }) : '';
    if (b.kind === 'hit') return t('clip.hit', { name: foe, n: b.by });
    if (b.kind === 'heal') return t('heals', { name: foe });
    if (b.kind === 'combo') return t('comboPop') + ' ' + G.comboName('', b.id);
    if (b.kind === 'form') return t('trueForm');
    return b.by ? t('clip.hit', { name: foe, n: b.by }) : '';
  }

  /** Small squares flying out from a point; `p` runs from 0 to 1. */
  function sparks(g, x, y, p, color, n, far) {
    if (p <= 0 || p >= 1) return;
    g.fillStyle = color;
    for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2 + i, r = p * far * (.6 + (i % 3) * .2), z = Math.round(10 * (1 - p)) + 2; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), z, z); }
  }
  function drawn(g, cv, x, y, alpha) { g.globalAlpha = alpha === undefined ? 1 : alpha; g.drawImage(cv, Math.round(x - cv.width / 2), Math.round(y - cv.height)); g.globalAlpha = 1; }

  /** One picture of the clip, `now` seconds in. The same moment always gives the same picture. */
  function draw(g, s, now) {
    var clip = s.clip, mark = null;
    s.marks.forEach(function (m) { if (now >= m.at) mark = m; });
    var into = mark ? now - mark.at : 0, b = mark && mark.b, won = now >= s.won, last = won ? now - s.won : 0;
    var hit = mark && now < s.result && (b.kind === 'hit' || (b.kind === 'final' && b.by > 0)) && into > .3 && into < .62;
    g.imageSmoothingEnabled = false; g.globalAlpha = 1;
    g.save();
    if (hit) g.translate(Math.round(Math.sin(into * 70) * 5), 0);
    g.drawImage(s.field, -8, 0, W + 16, H);
    g.fillStyle = 'rgba(9,13,26,.35)'; [].concat(s.heroes, s.foes).forEach(function (o) { g.beginPath(); g.ellipse(o.x, o.y - 2, o.boss ? 130 : 56, o.boss ? 16 : 9, 0, 0, Math.PI * 2); g.fill(); });

    s.foes.forEach(function (one, i) {
      var art = foeArt(one, mark ? mark.form : 0), a = clamp((now - .15 * i) / .5, 0, 1), x = one.x - (1 - a) * 160, y = one.y + Math.round(Math.sin(now * 2.4 + i) * 3);
      if (won) { var gone = clamp((last - .75) / .9, 0, 1); a = 1 - gone; y += gone * 24; }
      if (a <= 0) return;
      drawn(g, hit && one.boss && into < .44 ? art.lit : art.cv, x + (hit && one.boss ? 10 : 0), y, a);
    });
    var boss = s.foes[s.foes.length - 1];
    if (hit) sparks(g, boss.x + 40, boss.y - 140, (into - .3) / .32, '#ffe090', 12, 150);
    if (won) { sparks(g, boss.x, boss.y - 130, (last - .75) / 1, '#fff6d0', 18, 240); sparks(g, boss.x, boss.y - 130, (last - .95) / 1, '#f2c96b', 14, 190); }

    s.heroes.forEach(function (h, i) {
      var acts = mark && !won && b.hero === h.c.id, x = h.x, y = h.y + (Math.sin(now * 3 + i * 1.7) > .6 ? -PX : 0), pose = 'idle';
      if (acts && (b.kind === 'move' || b.kind === 'hit' || b.kind === 'combo')) { var go = Math.sin(clamp(into / .7, 0, 1) * Math.PI); x -= go * 70; if (go > .15) pose = 'attack'; }
      if (acts && b.kind === 'block') x += Math.sin(clamp(into / .5, 0, 1) * Math.PI) * 26;
      if (won && last < .7) { x -= Math.sin(clamp(last / .7, 0, 1) * Math.PI) * 90; pose = 'attack'; }
      if (last > 1.1) { pose = 'victory'; y -= Math.abs(Math.sin((last - 1.1) * 4 + i)) * (last < 2.6 ? 22 : 0); }
      x = clamp(x, 70, W - 90);
      drawn(g, h.pose[pose], x, y, clamp((now - .4 - i * .12) / .4, 0, 1));
      if (acts && b.kind === 'block' && into < .8) { g.lineWidth = 6; g.strokeStyle = 'rgba(144,216,255,' + (1 - into / .8) + ')'; g.beginPath(); g.arc(x - 60, y - 90, 70, Math.PI * .6, Math.PI * 1.4); g.stroke(); }
      if (acts && b.kind === 'move') sparks(g, x - 70, y - 100, (into - .1) / .5, b.move === 'FORGE' ? '#d0a8ff' : '#90d8ff', 8, 80);
    });
    if (mark && now < s.result && b.by) {
      var up = clamp((into - .3) / .9, 0, 1);
      if (up > 0 && up < 1) write(g, (b.kind === 'heal' ? '+' : '-') + b.by, boss.x + 190, boss.y - 200 - up * 70, b.by > 1 ? 72 : 60, b.kind === 'heal' ? '#80f0a0' : '#ffe090', 'center');
    }
    g.restore();

    // The top: what is fought, its health, and the names the player allowed.
    if (clip.project) write(g, fit(g, clip.project, 520, 28), W - 36, 62, 28, '#f5efe0', 'right');
    if (clip.practice) write(g, t('clip.practice'), W - 36, clip.project ? 100 : 62, 24, '#a8b8d8', 'right');
    if (now >= s.result) { card(g, s, now - s.result); return; }
    var extra = clip.quest ? 1 : 0;
    win(g, 32, 28, 640, 96 + extra * 40);
    write(g, fit(g, cap(G.kind(boss.f.kind)) + '  ' + t('level') + ' ' + clip.foe.level, 600, 36), 52, 72, 36, '#f5efe0');
    if (clip.quest) write(g, fit(g, clip.quest, 600, 26), 52, 110, 26, '#f2c96b');
    var hpNow = clip.foe.hp; if (mark) hpNow = into > .35 ? mark.after : mark.before;
    var y0 = 92 + extra * 40, cell = Math.min(60, 596 / clip.foe.maxHp);
    for (var i = 0; i < clip.foe.maxHp; i++) { g.fillStyle = '#020806'; g.fillRect(52 + i * cell, y0, cell - 4, 18); g.fillStyle = i < hpNow ? '#ff9a70' : '#3a3450'; g.fillRect(55 + i * cell, y0 + 3, cell - 10, 12); }

    // The bottom: what is happening.
    var said = !mark ? t('appears', { name: cap(G.kind(boss.f.kind)) }) : words(s, mark);
    if (!won && !mark && clip.request) {
      var asked = lines(g, '“' + clip.request + '”', 1160, 28, 2);
      win(g, 36, 684 - 40 * asked.length - 12, W - 72, 40 * asked.length + 12);
      asked.forEach(function (line, n) { write(g, line, 60, 684 - 40 * asked.length + 22 + n * 40, 28, '#f5efe0'); });
    } else if (said && !(won && last > .8)) { win(g, 36, 640, W - 72, 52); write(g, fit(g, said, 1160, 30), 60, 677, 30, '#f5efe0'); }

    if (won && last > 1.15) {
      var grow = clamp((last - 1.15) / .25, 0, 1);
      write(g, t('victory'), W / 2, 330 - (1 - grow) * 40, Math.round(60 + grow * 48), '#f2c96b', 'center');
    }
  }

  /** The end card: what the game itself checked and gave, and where the game is. */
  function card(g, s, since) {
    var clip = s.clip, in1 = clamp(since / .35, 0, 1), rows = s.heroes.slice().sort(function (a, b) { return b.x - a.x; }).slice(0, 4);
    g.fillStyle = 'rgba(9,13,26,' + (.45 * in1) + ')'; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 26; i++) { var fall = (since * (60 + i % 5 * 18) + i * 97) % (H + 40); g.fillStyle = i % 3 ? '#f2c96b' : '#fff6d0'; g.globalAlpha = .8 * in1; g.fillRect((i * 211) % W, fall - 20, i % 2 ? 6 : 4, i % 2 ? 6 : 4); }
    g.globalAlpha = 1;
    var h = 122 + rows.length * 74 + (clip.of ? 44 : 0) + (clip.quest ? 40 : 0), y = Math.round((H - 50 - h) / 2) + Math.round((1 - in1) * 40);
    win(g, 250, y, 780, h);
    write(g, t('victory'), W / 2, y + 74, 56, '#f2c96b', 'center');
    var line = y + 120;
    if (clip.quest) { write(g, fit(g, clip.quest, 740, 28), W / 2, line, 28, '#f2c96b', 'center'); line += 40; }
    if (clip.of) { write(g, fit(g, t('clip.met', { n: clip.met, of: clip.of }) + (clip.waits ? t('clip.waits', { n: clip.waits }) : ''), 740, 28), W / 2, line, 28, '#f5efe0', 'center'); line += 44; }
    rows.forEach(function (row, i) {
      if (since < .4 + i * .25) return;
      var c = row.c, face = row.face = row.face || G.portraitCanvas(c), top = line - 18 + i * 74;
      g.drawImage(face, 0, 0, face.width, face.height, 290, top, 62, 62);
      write(g, fit(g, c.name, 330, 30), 372, top + 28, 30, '#f5efe0');
      write(g, fit(g, G.title(c.title) + ' · ' + t('level') + ' ' + c.level, 400, 22), 372, top + 56, 22, '#a8b8d8');
      write(g, t('clip.xp', { n: clip.xp[c.id] || 0 }), 990, top + 28, 30, '#ffe090', 'right');
      if (clip.promotions.indexOf(c.id) >= 0) write(g, t('clip.rankUp'), 990, top + 56, 22, '#80f0a0', 'right');
    });
    write(g, 'Fantasy Code RPG', W / 2, 668, 34, '#f2c96b', 'center');
    write(g, '#fcrpg · npx fantasy-code-rpg', W / 2, 700, 22, '#f5efe0', 'center');
  }

  // ---------- Sound ----------

  /** The game's battle tune until the last blow, then a short fanfare of the game's own. */
  function score(ctx, out, s) {
    var from = ctx.currentTime + .05, th = Bgm.THEMES.battle, long = 60 / th.bpm / 2;
    function note(type, n, at, dur, peak) {
      if (!n) return;
      var o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.value = Bgm.midi(n);
      v.gain.setValueAtTime(.0001, at); v.gain.exponentialRampToValueAtTime(peak, at + .012); v.gain.exponentialRampToValueAtTime(.0001, at + dur);
      o.connect(v); v.connect(out); o.start(at); o.stop(at + dur + .03);
    }
    for (var i = 0; i * long < s.won + .5; i++) {
      note(th.leadType, th.lead[i % th.lead.length], from + i * long, long * .86, th.leadGain * .8);
      note(th.bassType, th.bass[i % th.bass.length], from + i * long, long * .92, th.bassGain * 1.1);
    }
    var a = from + s.won + 1;
    [[67, 0, .16], [72, .18, .16], [76, .36, .16], [79, .54, .4], [77, 1.0, .2], [81, 1.24, .5], [79, 1.9, .2], [83, 2.14, .3], [84, 2.5, 1.1]].forEach(function (n) { note('square', n[0], a + n[1], n[2], .15); });
    [[48, 0, .5], [52, .54, .44], [53, 1.0, .8], [55, 1.9, .55], [48, 2.5, 1.2], [60, 2.5, 1.2]].forEach(function (n) { note('triangle', n[0], a + n[1], n[2], .24); });
  }
  function soundOf(b) {
    return b.kind === 'move' ? (b.move === 'SCAN' || b.move === 'USE' || b.move === 'TRIAL' ? 'slash' : 'spell') : b.kind === 'block' ? 'cancel' : b.kind === 'hit' ? (b.by > 1 ? 'crit' : 'slash')
      : b.kind === 'heal' ? 'heal' : b.kind === 'combo' ? 'combo' : b.kind === 'form' ? 'status' : 'crit';
  }

  // ---------- Playing and recording ----------

  /** Plays a clip on a canvas. The clock stands still while the page is hidden, and never jumps. */
  function play(s, g, opts) {
    var now = 0, before = 0, next = 0, raf = 0, over = false;
    function frame(ms) {
      if (over) return;
      now += before ? Math.min(.25, (ms - before) / 1000) : 0; before = ms;
      if (now >= s.long && !opts.loop) { draw(g, s, s.long); over = true; if (opts.shown) opts.shown(s.long); opts.done(); return; }
      if (now >= s.long) { now = 0; next = 0; }
      while (next < s.marks.length && now >= s.marks[next].at + .25) { if (opts.sound) opts.sound(s.marks[next].b); next++; }
      draw(g, s, now); if (opts.shown) opts.shown(now);
      raf = requestAnimationFrame(frame);
    }
    function look() { before = 0; if (opts.hidden) opts.hidden(document.hidden); }
    document.addEventListener('visibilitychange', look);
    raf = requestAnimationFrame(frame);
    return function () { over = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', look); };
  }

  /** Records one play-through. Answers { done: a promise of the file, stop } */
  function record(s, cv, opts) {
    var type = videoType(), g = cv.getContext('2d'), stream, rec, ctx, halt, chunks = [], ended = false, fail;
    function end() {
      if (ended) return; ended = true;
      if (halt) halt();
      if (stream) stream.getTracks().forEach(function (x) { x.stop(); });
      if (ctx && ctx.close) ctx.close().catch(function () {});
    }
    var done = new Promise(function (resolve, reject) {
      fail = function (e) { end(); reject(e); };
      try {
        draw(g, s, 0);
        stream = cv.captureStream(FPS);
        var out = null;
        if (opts.sound) {
          var Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            ctx = new Ctx(); out = ctx.createGain(); out.gain.value = 1.8;
            // As loud as other videos in a feed, and the limiter keeps a big hit from crackling.
            var level = ctx.createDynamicsCompressor(); level.threshold.value = -12; level.ratio.value = 12; level.attack.value = .002; out.connect(level);
            var tape = ctx.createMediaStreamDestination(); level.connect(tape); stream.addTrack(tape.stream.getAudioTracks()[0]);
            if (opts.aloud) { var room = ctx.createGain(); room.gain.value = .3; level.connect(room); room.connect(ctx.destination); }
          }
        }
        // A browser that keeps sound locked never answers. The clip is then made without sound instead of waiting for ever.
        var awake = ctx && ctx.state !== 'running' ? Promise.race([ctx.resume(), new Promise(function (go) { setTimeout(go, 800); })]) : Promise.resolve();
        awake.then(function () {
          if (ended) return;
          if (ctx && ctx.state !== 'running') { stream.getAudioTracks().forEach(function (x) { stream.removeTrack(x); }); ctx.close().catch(function () {}); ctx = out = null; }
          rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000, audioBitsPerSecond: 160000 });
          rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onerror = function (e) { fail(e.error || new Error('recorder')); };
          rec.onstop = function () { if (ended) return; end(); resolve(new Blob(chunks, { type: type.split(';')[0] })); };
          rec.start(1000);
          if (out) score(ctx, out, s);
          halt = play(s, g, {
            shown: opts.shown,
            sound: out && function (b) { try { Sfx.PATCH[soundOf(b)](ctx, out); } catch (e) { /* a missing blip never spoils a clip */ } },
            // A hidden page draws nothing, so the recording and its music wait with it.
            hidden: function (away) {
              if (rec.state === (away ? 'recording' : 'paused')) rec[away ? 'pause' : 'resume']();
              if (ctx) ctx[away ? 'suspend' : 'resume']();
            },
            done: function () { setTimeout(function () { if (rec.state !== 'inactive') rec.stop(); }, 150); },
          });
        }).catch(fail);
      } catch (e) { fail(e); }
    });
    return { done: done, stop: function () { fail(new Error('stopped')); } };
  }

  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function save(blob) {
    var name = 'fantasy-code-rpg-victory-' + stamp() + (/mp4/.test(blob.type) ? '.mp4' : '.webm'), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    return name;
  }

  // ---------- The screen ----------

  /** Victories that can become a clip, newest first. */
  G.clipBattles = function () { return (G.state.battles || []).filter(function (b) { return b.outcome === 'victory' && b.review !== 'undone'; }).reverse(); };

  G.scenes.clip = function (params) {
    var from = params.from || 'town', back = function () { G.go(from, params.fromParams || {}); };
    var left = G.win(12, 8, 768, 512), right = G.win(796, 8, 344, null);
    left.classList.add('clip-screen'); right.classList.add('clip-side');
    var cv = el('canvas'); cv.width = W; cv.height = H; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', t('clip.preview'));
    left.appendChild(cv);
    var bar = el('div', 'bar clip-bar'), done = el('b'), note = el('div', 'quiet'); bar.appendChild(done); left.appendChild(bar); left.appendChild(note);
    note.setAttribute('role', 'status');
    right.appendChild(el('div', 'h1 gold', t('clip.title')));
    right.appendChild(el('div', 'quiet', t('clip.always')));

    // Every name starts hidden, each time. Nothing here is remembered.
    var show = { project: false, quest: false, request: false, files: false }, sound = true;
    var stage = null, halt = null, taping = null, gone = false, asked = 0, menu, busy = false, ready = false;
    G.cleanup(function () { gone = true; if (halt) halt(); if (taping) taping.stop(); });

    function preview() {
      if (halt) { halt(); halt = null; }
      if (!stage || gone) return;
      var g = cv.getContext('2d');
      done.style.width = '0';
      if (G.reduceMotion()) { draw(g, stage, stage.long - .1); return; }
      halt = play(stage, g, { loop: true, done: function () {} });
    }
    function load() {
      var mine = ++asked;
      return G.cmd('clip', { id: params.id, show: show }).then(function (r) {
        if (gone || mine !== asked) return;
        stage = stageFor(r.clip);
        var said = JSON.stringify(r.clip) + JSON.stringify(t('clip')) + stage.heroes.map(function (h) { return h.c.name; }).join('');
        // The font comes in pieces: ask for the ones this clip needs before the first picture.
        return (document.fonts ? document.fonts.load('24px DotGothic16', said + t('victory') + t('level')).catch(function () {}) : Promise.resolve()).then(function () { if (!gone && mine === asked) { preview(); paint(); } });
      }, function () { if (!gone) back(); });
    }
    function flip(k) { return function () { if (k === 'sound') sound = !sound; else show[k] = !show[k]; paint(); if (k !== 'sound') load(); }; }
    function tick(on, key) { return (on ? '☑ ' : '☐ ') + t(key); }
    function paint() {
      var cur = menu ? [].indexOf.call(menu.el.children, menu.el.querySelector('.sel')) : 0;
      if (menu) menu.el.remove();
      menu = G.menu(right, busy ? [{ label: t('clip.stop'), action: function () { if (taping) taping.stop(); } }] : [
        { label: t('clip.save'), disabled: !stage || !videoType(), action: tape },
        { label: tick(show.quest, 'clip.quest'), action: flip('quest') },
        { label: tick(show.request, 'clip.request'), action: flip('request') },
        { label: tick(show.files, 'clip.files'), action: flip('files') },
        { label: tick(show.project, 'clip.project'), action: flip('project') },
        { label: tick(sound, 'clip.sound'), action: flip('sound') },
        { label: t('back'), action: back },
      ], { small: true, start: busy || !ready ? 0 : Math.max(0, cur) });
      [].forEach.call(menu.el.children, function (b, i) { if (!busy && i > 0 && i < 6) { b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', String(/^☑/.test(b.textContent))); } });
      ready = !!stage;
    }
    function tape() {
      if (busy || !stage) return;
      busy = true; if (halt) { halt(); halt = null; }
      G.bgm.stop();
      var still = G.reduceMotion(), sheet = still ? document.createElement('canvas') : cv;
      sheet.width = W; sheet.height = H;
      if (still) draw(cv.getContext('2d'), stage, stage.long - .1);
      note.textContent = t('clip.making');
      paint();
      taping = record(stage, sheet, { sound: sound, aloud: !G.sfx.muted(), shown: function (now) { done.style.width = (100 * now / stage.long) + '%'; } });
      taping.done.then(function (blob) {
        if (!blob.size) throw new Error('empty');
        note.textContent = t('clip.saved', { file: save(blob) }) + (postable() ? '' : ' ' + t('clip.picky'));
        G.playSfx('trophy');
      }).catch(function (e) { if (!gone) note.textContent = t(e && e.message === 'stopped' ? 'clip.stopped' : 'clip.failed'); })
        .then(function () { taping = null; busy = false; if (gone) return; G.syncBgm('clip'); paint(); preview(); });
    }

    note.textContent = videoType() ? t('clip.local') : t('clip.cannot');
    paint(); load();
    G.onKey(function (e) { if (e.key === 'Escape') { if (busy) { if (taping) taping.stop(); } else back(); e.preventDefault(); return true; } return false; });
  };
  // For the tests: one picture, and what this browser can write.
  G.clipParts = { stageFor: stageFor, draw: draw, videoType: videoType, postable: postable };
})();
