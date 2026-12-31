// Shared plumbing for every scene: the stage, the code rain, the server API,
// the live event stream, sprites from the shared generators, windows, menus and words.
(function () {
  var G = window.G = {};
  var T = new URLSearchParams(location.search).get('t');
  var stage = document.getElementById('stage');
  G.stage = stage;
  G.sceneEl = document.getElementById('scene');

  // ---- Fit the 1152 x 648 stage to the window at any size ----
  function fit() { var k = Math.min(innerWidth / 1152, innerHeight / 648); stage.style.transform = 'translate(-50%, -50%) scale(' + k + ')'; }
  addEventListener('resize', fit); fit();

  // ---- Local preferences (per browser; game settings live on the server) ----
  G.pref = function (k, v) {
    try { if (v === undefined) return localStorage.getItem('fcr.' + k); localStorage.setItem('fcr.' + k, v); } catch (e) { return null; }
  };
  G.applyPrefs = function () {
    document.body.classList.toggle('classic', G.pref('window') === 'classic');
    document.body.classList.toggle('reduce', G.pref('reduce') === 'on' || matchMedia('(prefers-reduced-motion: reduce)').matches);
    document.body.classList.toggle('battle-fast', G.pref('battleSpeed') === 'fast');
    if (G.syncBgm) G.syncBgm(G.current && G.current());
  };
  G.battleFast = function () { return G.pref('battleSpeed') === 'fast'; };
  G.pace = function (ms) { return G.battleFast() ? Math.max(80, Math.round(ms * 0.5)) : ms; };
  G.applyPrefs();

  // ---- Chiptune SFX: lazy AudioContext, mute and volume in localStorage ----
  G.sfx = (window.Sfx && Sfx.create) ? Sfx.create({
    muted: G.pref('sfx') === 'off',
    volume: G.pref('sfxVol') || 'med',
  }) : { play: function () { return false; }, unlock: function () { return false; }, setMuted: function () {}, setVolume: function () {}, muted: function () { return true; }, volume: function () { return 'med'; } };
  G.applySfx = function () {
    G.sfx.setMuted(G.pref('sfx') === 'off');
    G.sfx.setVolume(G.pref('sfxVol') || 'med');
  };
  function unlockSfx() { if (G.sfx && G.sfx.unlock) G.sfx.unlock(); }
  addEventListener('pointerdown', unlockSfx, { once: true });
  addEventListener('keydown', unlockSfx, { once: true });
  function focused() { return !document.hidden && document.hasFocus(); }
  G.playSfx = function (name) {
    if (!Feedback.enabled(G.pref('sfx'), name, focused())) return false;
    if (question && name !== 'prompt') return false;
    if (name === 'trophy' && (quietBattle || current === 'vault')) return false;
    try { return G.sfx.play(name); } catch (e) { return false; }
  };
  var question = null, quietBattle = false;
  function mix() {
    if (!G.bgm || !G.bgm.setMix) return;
    var quietRoom = ['tavern', 'vault', 'chronicle'].indexOf(current) >= 0;
    G.bgm.setMix(!focused() ? 0 : question || quietBattle ? .25 : quietRoom ? .65 : 1);
  }
  G.quietBattle = function (value) { quietBattle = value; mix(); };
  G.question = function (id, live) {
    if (question === id) return;
    question = id;
    mix();
    if (id && live) G.playSfx('prompt');
  };
  addEventListener('blur', mix);
  addEventListener('focus', mix);
  document.addEventListener('visibilitychange', mix);

  // ---- Optional chiptune BGM: default off, unlocks on the first gesture ----
  G.bgm = (window.Bgm && Bgm.create) ? Bgm.create({
    enabled: G.pref('bgm') === 'on',
    volume: G.pref('bgmVolume') || 'med',
  }) : { play: function () { return false; }, stop: function () {}, unlock: function () { return false; }, setEnabled: function () {}, setVolume: function () {}, enabled: function () { return false; }, volume: function () { return 'med'; }, theme: function () { return null; }, playing: function () { return false; } };
  G.applyBgm = function () {
    G.bgm.setEnabled(G.pref('bgm') === 'on');
    G.bgm.setVolume(G.pref('bgmVolume') || 'med');
    G.syncBgm(G.current && G.current());
  };
  G.syncBgm = function (scene) {
    if (!G.bgm) return;
    if (G.reduceMotion() || G.pref('bgm') !== 'on') { G.bgm.stop(); return; }
    var name = scene === 'battle' ? 'battle' : (scene ? 'town' : null);
    if (!name) { G.bgm.stop(); return; }
    mix();
    G.bgm.play(name);
  };
  function unlockBgm() { if (G.bgm && G.bgm.unlock) { G.bgm.unlock(); G.syncBgm(G.current && G.current()); } }
  addEventListener('pointerdown', unlockBgm, { once: true });
  addEventListener('keydown', unlockBgm, { once: true });
  addEventListener('pagehide', function () { if (G.bgm && G.bgm.stop) G.bgm.stop(); });
  addEventListener('beforeunload', function () { if (G.bgm && G.bgm.stop) G.bgm.stop(); });

  // ---- Words ----
  G.lang = function () { return (G.state && G.state.settings && G.state.settings.language) || 'en'; };
  G.guided = function () {
    return !!G.state && (G.state.knowledge === 'beginner' || G.state.knowledge === 'apprentice');
  };
  G.t = function (key, vars) {
    var d = I18N[G.lang()] || I18N.en;
    var s = key.split('.').reduce(function (o, k) { return o && o[k]; }, d);
    if (G.guided()) {
      var simple = key.split('.').reduce(function (o, k) { return o && o[k]; }, d.simple);
      if (typeof simple === 'string') s = simple;
    }
    if (s === undefined) s = key.split('.').reduce(function (o, k) { return o && o[k]; }, I18N.en);
    if (typeof s !== 'string') return s;
    return s.replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] !== undefined ? vars[k] : ''; });
  };
  G.say = function (who, move, target) {
    var m = G.t('moves.' + move) || G.t('moves.USE');
    return G.lang() === 'ja' ? who + m + ' ' + target : who + ' ' + m + ' ' + target;
  };

  // ---- Starlight motes at native resolution: twilight sparks, never Matrix rain ----
  var rc = document.getElementById('rain'), rx = rc.getContext('2d');
  var motes = [];
  for (var i = 0; i < 48; i++) {
    motes.push({ x: Math.random() * 384, y: Math.random() * 216, v: .08 + Math.random() * .22, tw: Math.random() * 6, gold: Math.random() < .35 });
  }
  G.rainPace = 1;
  function rain() {
    rx.clearRect(0, 0, 384, 216);
    motes.forEach(function (c) {
      c.y += c.v * G.rainPace; c.tw += .04;
      if (c.y > 218) { c.y = -2; c.x = Math.random() * 384; }
      var pulse = (Math.sin(c.tw) + 1) / 2;
      rx.fillStyle = c.gold ? (pulse > .55 ? '#f2c96b' : '#c8a45c') : (pulse > .55 ? '#e8dcc4' : '#a8b8d8');
      rx.fillRect(c.x | 0, c.y | 0, 1, 1);
      if (pulse > .82) { rx.fillStyle = '#fff6d0'; rx.fillRect((c.x | 0) + 1, c.y | 0, 1, 1); }
    });
    if (!document.body.classList.contains('reduce')) requestAnimationFrame(rain); else setTimeout(rain, 1000);
  }
  rain();
  G.showRain = function (on) { rc.style.display = on ? 'block' : 'none'; };

  // ---- Server ----
  G.api = function (path, body) {
    var opts = { headers: { 'x-fcrpg-token': T, 'content-type': 'application/json' } };
    if (body) { opts.method = 'POST'; opts.body = JSON.stringify(body); }
    return fetch(path, opts).then(function (r) { return r.json(); });
  };
  /** Fetch a file that needs the key (e.g. card art) as a Blob, or null. */
  G.blob = function (path) { return fetch(path, { headers: { 'x-fcrpg-token': T } }).then(function (r) { return r.ok ? r.blob() : null; }, function () { return null; }); };
  G.cmd = function (cmd, extra) {
    var b = Object.assign({ cmd: cmd }, extra || {});
    return G.api('/api/cmd', b).then(function (r) { if (!r.ok) { G.toast(r.message, true); throw new Error(r.message); } return r; });
  };
  // main.js starts the request while the rooms load. Publish the world only
  // when the scenes, prompt handlers and achievement banners are available.
  var scriptsReady = document.readyState === 'loading' ? new Promise(function (resolve) {
    document.addEventListener('DOMContentLoaded', resolve, { once: true });
  }) : Promise.resolve();
  G.refresh = function () {
    var needQueue = (current === 'vault' && currentParams.kept) || ['town', 'board', 'queue', 'warroom'].indexOf(current) >= 0;
    var request = G.api(needQueue ? '/api/state?queue=1' : '/api/state');
    return Promise.all([request, scriptsReady]).then(function (results) {
      var s = results[0];
      G.state = s;
      document.documentElement.lang = G.lang();
      if (s.achievementsNew && G.showAchievementToast) s.achievementsNew.forEach(G.showAchievementToast);
      return s;
    });
  };
  G.hero = function (id) { return G.state && G.state.party.filter(function (c) { return c.id === id; })[0]; };
  G.quest = function (id) { return G.state && G.state.quests.filter(function (q) { return q.id === id; })[0]; };
  G.queued = function (id) { return G.state && G.state.queue && G.state.queue.rows.find(function (r) { return r.id === id; }); };

  // ---- Live events: every scene can listen ----
  var listeners = [], recent = [];
  /** Listen to live events. With replayLastBattle, first replay everything since the latest battle began. */
  G.onEvent = function (fn, replayLastBattle) {
    if (replayLastBattle) {
      var from = -1; recent.forEach(function (e, i) { if (e.type === 'battle_start') from = i; });
      if (from >= 0) recent.slice(from).forEach(function (e) { fn(Object.assign({}, e, { replay: true })); });
    }
    listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  };
  G.connect = function (onLive) {
    var es = new EventSource('/api/events?t=' + T);
    var replaying = true, recording = false;
    es.onopen = function () { replaying = true; recording = false; recent = []; };
    es.addEventListener('live', function () { replaying = false; onLive(); });
    es.onmessage = function (m) {
      var e; try { e = JSON.parse(m.data); } catch (err) { return; }
      // Keep only the latest battle, from its initial HP through its result.
      if (e.type === 'battle_start') { recent = []; recording = true; }
      if (recording) recent.push(e);
      if (e.type === 'battle_end' || e.type === 'idle') recording = false;
      e.replay = replaying; listeners.forEach(function (f) { f(e); });
    };
  };

  // ---- Sprites ----
  var RACES = ['human', 'elf', 'dwarf', 'beastkin', 'lizardfolk', 'demonkin', 'automaton', 'fae'];
  G.RACES = RACES;
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // Hair and skin are chosen once here, from the hero's id, and given to both the portrait and the sprite.
  var HAIRS = { fae: ['rose', 'ocean', 'arcane', 'forest', 'gold'], dwarf: ['ember', 'earth', 'steel', 'gold'], automaton: ['steel'] };
  var SKINS = { lizardfolk: ['forest', 'ocean'], demonkin: ['demon'], automaton: ['steel'], fae: ['skin'] };
  G.isOpen = function (q) { return q.status !== 'defeated' && q.status !== 'escaped' && q.status !== 'fled'; };
  G.look = function (c) {
    var h = hash(c.id), race = (c.look && c.look.race) || RACES[h % RACES.length];
    var hairs = HAIRS[race] || ['gold', 'ember', 'ink', 'steel', 'rose', 'ocean', 'arcane', 'earth'];
    var skins = SKINS[race] || ['skin', 'skin', 'umber', 'earth'];
    return { race: race, build: (c.look && c.look.build) || ((h >> 3) % 2 ? 'feminine' : 'masculine'),
      hair: hairs[(h >>> 5) % hairs.length], skin: skins[(h >>> 9) % skins.length] };
  };
  G.paint = function (canvas, sprite, k, flip) {
    canvas.width = sprite.W * k; canvas.height = sprite.H * k;
    var x = canvas.getContext('2d');
    for (var y = 0; y < sprite.H; y++) for (var i = 0; i < sprite.W; i++) {
      var col = sprite.grid[y] && sprite.grid[y][i]; if (!col) continue;
      x.fillStyle = col; x.fillRect((flip ? sprite.W - 1 - i : i) * k, y * k, k, k);
    }
    return canvas;
  };
  G.customHero = function (c) {
    var id = (c && (c.custom || (c.look && c.look.custom))) || '';
    return id && G.state && G.state.customArt && G.state.customArt.heroes && G.state.customArt.heroes[id];
  };
  G.heroCanvas = function (c, pose, k, flip) {
    var custom = G.customHero(c);
    if (custom && custom.sprite) return G.paint(G.el('canvas', 'px'), custom.sprite, k || 3, flip);
    var companion = G.companionCanvas(c, pose, k || 3, flip);
    if (companion) return companion;
    var l = G.look(c);
    return G.paint(G.el('canvas', 'px'), hero2({ job: c.job, tier: c.tier, seed: c.id, adapter: c.adapter, race: l.race, build: l.build, hair: l.hair, skin: l.skin, pose: pose || 'idle', cursed: (c.status || []).indexOf('cursed') >= 0 }), k || 3, flip);
  };
  // Baked battle sprites do not share one native facing. Heroes stand on the right, so battle
  // flips only the poses that would otherwise look away from the enemy on the left.
  // true = native art already faces left; false = native art faces right and must be mirrored.
  var NATIVE_FACE_LEFT = {
    fighter: { idle: true, attack: false, victory: false },
    thief: { idle: false, attack: false, victory: false },
    mage: { idle: false, attack: false, victory: false },
    cleric: { idle: true, attack: false, victory: true },
    bard: { idle: true, attack: false, victory: false },
  };
  G.battleFlip = function (c, pose) {
    var job = (c && c.job) || 'fighter';
    var p = pose === 'attack' || pose === 'victory' ? pose : 'idle';
    var table = NATIVE_FACE_LEFT[job] || NATIVE_FACE_LEFT.fighter;
    return !table[p];
  };
  G.battleHeroCanvas = function (c, pose, k) {
    return G.heroCanvas(c, pose, k, G.battleFlip(c, pose));
  };
  G.heroWalkSprite = function (c, dir, frame) {
    var l = G.look(c);
    return hero2.walk({ job: c.job, tier: c.tier, seed: c.id, adapter: c.adapter, race: l.race, build: l.build, hair: l.hair, skin: l.skin, dir: dir || 'down', frame: frame || 0, cursed: (c.status || []).indexOf('cursed') >= 0 });
  };
  G.reduceMotion = function () { return document.body.classList.contains('reduce'); };
  G.portraitCanvas = function (c) {
    var custom = G.customHero(c);
    if (custom && custom.portrait) {
      var pc = G.paint(G.el('canvas', 'px portrait'), custom.portrait, 1);
      pc.setAttribute('aria-label', c.name);
      return pc;
    }
    var companion = G.companionPortrait(c);
    if (companion) return companion;
    var l = G.look(c);
    var cv = G.paint(G.el('canvas', 'px portrait'), portrait({ job: c.job, tier: c.tier, seed: c.id, adapter: c.adapter, race: l.race, build: l.build, hair: l.hair, skin: l.skin, mood: 'determined', age: 'adult', turn: '-1', gaze: 'ahead', facial: 'none', gear: 'none' }), 1);
    cv.setAttribute('aria-label', c.name);
    return cv;
  };
  G.foeSprite = function (q) {
    var id = q && q.custom;
    var pack = id && G.state && G.state.customArt && G.state.customArt.enemies && G.state.customArt.enemies[id];
    if (pack && pack.stages) {
      var st = q && q.stage != null ? q.stage : 0;
      return pack.stages[st] || pack.stages[0];
    }
    return foe2({ kind: q.kind, stage: q && q.stage != null ? q.stage : 0, biome: 'ui', seed: q.id });
  };
  // Built-in foes leave foe2 already facing right. Custom Art Forge enemies use the same convention.
  G.foeCanvas = function (q, k) { return G.animatedFoe(q, G.foeSprite(q), k || 3); };
  /** Which AI a hero runs on, as a name to read. */
  G.company = function (c) { return c.company === 'Simulated' ? G.t('simulated') : c.company === 'A command' ? G.t('ownCommand') : c.company; };
  /** What a hero wears in a slot, by its name instead of its id. */
  G.worn = function (c, slot) {
    var id = (c.gear || {})[slot];
    if (!id) return '—';
    var item = (G.state.inventory || []).concat((G.state.relics || []).map(function (r) { return r.item; })).filter(function (i) { return i.id === id; })[0];
    return item ? gearWords(item).name : id;
  };
  G.kind = function (x) { var d = G.t('kindsMon'); return (d && d[x]) || x; };

  // ---- DOM helpers ----
  G.el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  G.win = function (x, y, w, h, cls) {
    var d = G.el('div', 'win' + (cls ? ' ' + cls : ''));
    var maxH = (G.sceneEl && G.sceneEl.clientHeight) || 648;
    if (h && y + h > maxH - 4) h = Math.max(48, maxH - y - 4);
    d.style.left = x + 'px'; d.style.top = y + 'px'; if (w) d.style.width = w + 'px'; if (h) d.style.height = h + 'px';
    G.sceneEl.appendChild(d); return d;
  };
  var toastTimer;
  G.toast = function (text, bad) {
    var t = document.getElementById('toast'); t.textContent = window.tEngine ? tEngine(text) : text; t.style.color = bad ? 'var(--red)' : 'var(--white)'; t.style.display = 'block';
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.style.display = 'none'; }, 3200);
  };

  /** A classic RPG menu: ▶ cursor, arrow keys, Enter, mouse. Remembers its cursor if given a memory key. */
  var activeMenu = null;
  G.menu = function (parent, items, opts) {
    opts = opts || {};
    var box = G.el('div', 'menu' + (opts.row ? ' row' : '') + (opts.small ? ' small' : ''));
    var buttons = items.map(function (it, i) {
      var b = G.el('button', '', it.label); b.type = 'button';
      if (it.disabled) b.disabled = true;
      b.addEventListener('mousemove', function () { if (!it.disabled && cur !== i && !(G.guided() && box.contains(document.activeElement))) select(i, true); });
      b.addEventListener('click', function () { if (!it.disabled) { select(i); G.playSfx('confirm'); it.action(); } });
      if (G.guided()) b.addEventListener('focus', function () { if (!it.disabled) select(i); });
      box.appendChild(b); return b;
    });
    var cur = 0;
    if (opts.memory && G.pref('cur.' + opts.memory)) cur = Math.min(+G.pref('cur.' + opts.memory), items.length - 1);
    if (opts.start != null) cur = opts.start;
    while (items[cur] && items[cur].disabled && cur < items.length - 1) cur++;
    function select(i, blip) { cur = i; buttons.forEach(function (b, j) { b.classList.toggle('sel', j === i); }); if (opts.memory) G.pref('cur.' + opts.memory, i); if (blip) G.playSfx('blip'); }
    select(cur);
    var m = {
      el: box,
      key: function (e) {
        var next = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if ((current === 'title' || current === 'town') && !e.altKey && !e.ctrlKey && !e.metaKey && /^[wWsS]$/.test(e.key)) next = (e.key === 's' || e.key === 'S') ? 1 : -1;
        if (next) { var j = cur; do { j = (j + next + items.length) % items.length; } while (items[j].disabled && j !== cur); select(j, true); if (G.guided() && box.contains(document.activeElement)) buttons[j].focus(); e.preventDefault(); return true; }
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z') { if (!items[cur].disabled) { G.playSfx('confirm'); items[cur].action(); } e.preventDefault(); return true; }
        return false;
      },
    };
    parent.appendChild(box);
    activeMenu = m;
    return m;
  };
  G.setMenu = function (m) { activeMenu = m; };
  /** A menu in a window that floats above every scene (a hero's question, a save point). It keeps the
   *  keyboard while the player walks between scenes, and the scene's own menu is untouched when it closes. */
  var modalMenu = null;
  G.modalMenu = function (parent, items, opts) {
    G.closeGuide();
    var scene = activeMenu;
    modalMenu = G.menu(parent, items, opts);
    activeMenu = scene;
    return modalMenu;
  };
  G.closeModal = function (m) { if (!m || modalMenu === m) modalMenu = null; };

  // ---- Scenes and keys ----
  G.scenes = {};
  var current = null, sceneKey = null, cleanups = [], trip = 0;
  G.cleanup = function (fn) { cleanups.push(fn); };
  G.go = function (name, params) {
    G.closeGuide();
    cleanups.forEach(function (f) { f(); }); cleanups = [];
    G.sceneEl.innerHTML = ''; activeMenu = null; sceneKey = null;
    current = name; currentParams = params || {}; G.showRain(name !== 'title');
    document.body.classList.toggle('kbar-on', name !== 'title');
    G.pref('scene', name);
    var mine = ++trip;
    // main.js just loaded the world for the first title. Live prompts refresh separately.
    var firstTitle = mine === 1 && name === 'title' && G.state;
    return (firstTitle ? Promise.resolve() : G.refresh()).then(function () {
      if (name === 'title') return; // No party sprites on the title screen.
      var enemies = ['battle','spar','board','warroom','raids','queue','worldmap'].indexOf(name) >= 0;
      return Promise.all([G.loadCompanions(), enemies && G.loadMonsters()]);
    }).then(function () {
      if (mine !== trip) return; // a second key press already went somewhere else; draw only that scene
      G.scenes[name](params || {});
      G.drawBar();
      if (G.syncBgm) G.syncBgm(name);
      if (!G.reduceMotion()) {
        G.sceneEl.classList.remove('scene-in');
        void G.sceneEl.offsetWidth;
        G.sceneEl.classList.add('scene-in');
      } else G.sceneEl.classList.remove('scene-in');
    });
  };
  /** What waits for the player: [counts by place], shown on the bar, over the town's doors and in the next step. */
  G.waiting = function () {
    var s = G.state, open = s.quests.filter(G.isOpen);
    var w = {
      counter: open.filter(function (q) { return q.questions.length; }).length,
      warroom: open.filter(function (q) { return !q.questions.length && !q.approved; }).length,
      vault: s.battles.filter(function (b) { return b.review === 'pending'; }).length + (s.recoveries || []).length,
      gate: s.fighting ? 1 : 0,
      // Came with the project and waits to be read, or a hero carries it and it has started to fail.
      library: (s.spells || []).filter(function (x) { return !x.open || (x.record.light === 'dim' && s.party.some(function (c) { return c.spells && c.spells.ready.indexOf(x.id) >= 0; })); }).length,
    };
    w.board = w.counter + w.warroom;
    return w;
  };
  // Replacement workers and independent judges can come from anywhere in the guild.
  G.simulatedTeam = function (ids) {
    var roster = G.state.party;
    return roster.length > 0 && roster.every(function (c) { return c && c.adapter === 'mock'; }) &&
      (ids || []).every(function (id) { return !!G.hero(id); });
  };
  G.firstPractice = function () {
    var s = G.state;
    return s.practice && !s.fighting && !s.battles.length && !s.recoveries.length && G.newGuild();
  };
  /** The one thing to do next, in the order the main loop runs: ask, approve, depart, judge, keep. */
  G.nextStep = function () {
    var s = G.state, w = G.waiting(), open = s.quests.filter(G.isOpen);
    var blocked = open.filter(function (q) { return (G.queued(q.id) || {}).state === 'blocked'; });
    open = open.filter(function (q) { return blocked.indexOf(q) < 0; });
    function step(n, key, scene, params, q) { return { n: n, text: G.t('next.' + key, { name: q ? q.name : '', n: w.vault }), scene: scene, params: params || {} }; }
    var asked = open.filter(function (q) { return q.questions.length; })[0];
    var unread = open.filter(function (q) { return !q.questions.length && !q.approved; })[0];
    var ready = open.filter(function (q) { return !q.questions.length && q.approved && q.status !== 'review' && q.status !== 'engaged'; })[0];
    if (s.fighting) return step(3, 'fight', 'battle');
    if (w.vault) return step(4, 'vault', 'vault');
    if (!s.party.length) return step(1, 'party', 'setup', { from: 'town' });
    if (s.queue && (s.queue.paused || s.queue.busy || blocked.length && !open.length))
      return { n: 3, text: G.t('queue.title'), scene: 'queue', params: {} };
    if (asked) return step(2, 'answer', 'counter', { id: asked.id }, asked);
    if (unread) return step(3, 'approve', 'warroom', { id: unread.id }, unread);
    if (ready) return step(G.firstPractice() ? 1 : 3, 'depart', 'warroom', { id: ready.id }, ready);
    // A check that failed on GitHub, and isn't a quest yet.
    if ((s.failedChecks || []).some(function (id) { return !s.quests.some(function (q) { return q.id === id; }); })) return step(2, 'checks', 'home', { from: 'town', checks: true });
    return step(2, 'ask', 'counter');
  };
  /** Nobody has finished a quest here yet, so the next step is also a first step. */
  G.newGuild = function () { return !G.state.quests.some(function (q) { return q.status === 'defeated'; }); };

  // The bar on every screen but the title: the main loop first, then the places around it.
  var NAV = [
    { id: 'town', scenes: ['town'] },
    { id: 'board', scenes: ['board', 'counter', 'queue', 'warroom', 'portable', 'returns'] },
    { id: 'party', scenes: ['party', 'card', 'gear', 'tavern', 'table'] },
    { id: 'battle', scenes: ['battle'], when: function () { return G.state.fighting; } },
    { id: 'vault', scenes: ['vault'] },
    { id: 'worldmap', scenes: ['worldmap'] },
    { id: 'trophies', scenes: ['trophies'], aside: true },
    { id: 'raids', scenes: ['raids'], aside: true },
  ];
  G.drawBar = function () {
    var old = document.getElementById('kbar'); if (old) old.remove();
    if (!G.state || G.current() === 'title') { document.body.classList.remove('kbar-on'); return; }
    var bar = G.el('nav', 'kbar'); bar.id = 'kbar'; bar.setAttribute('aria-label', G.t('navLabel'));
    var w = G.waiting();
    NAV.forEach(function (n) {
      if (n.when && !n.when()) return;
      var here = n.scenes.indexOf(G.current()) >= 0, count = n.id === 'battle' ? 0 : w[n.id] || 0;
      var b = G.el('button', (here ? 'sel' : '') + (n.aside ? ' aside' : '') + (count || n.id === 'battle' ? ' waits' : ''), G.t('nav.' + n.id) + (count ? ' ' + count : ''));
      b.type = 'button'; b.dataset.go = n.id;
      if (here) b.setAttribute('aria-current', 'page');
      if (count) b.setAttribute('aria-label', G.t('navWaits', { name: G.t('nav.' + n.id), n: count }));
      b.addEventListener('click', function () {
        G.playSfx('confirm');
        if (n.id === 'party' && current === 'party') return;
        G.go(n.id, n.id === 'party' ? { from: current, fromParams: currentParams } : { from: current });
      });
      bar.appendChild(b);
    });
    if (G.guided()) {
      var help = G.el('button', 'guild-help', G.t('basics.helpOpen'));
      help.type = 'button'; help.setAttribute('aria-haspopup', 'dialog');
      help.addEventListener('click', function () { G.roomHelp(currentParams); });
      bar.appendChild(help);
    }
    G.addJourney(bar, false);
    G.addViewButton(bar);
    G.stage.appendChild(bar);
  };
  var currentParams = {};
  G.current = function () { return current; };
  G.onKey = function (fn) { sceneKey = fn; };
  addEventListener('keydown', function (e) {
    if (!current || G.sceneEl.inert) return;
    if (activeMenu && !activeMenu.el.isConnected) activeMenu = null;
    if (modalMenu && G.guided() && e.key === 'Tab') {
      var alarm = modalMenu.el.closest('[role=alertdialog]');
      if (alarm) {
        var stops = Array.from(alarm.querySelectorAll('[tabindex="0"],button:not(:disabled)'));
        var at = stops.indexOf(document.activeElement);
        var target = stops[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
        if (target) target.focus();
        e.preventDefault();
        return;
      }
    }
    // Activating the button or section you tabbed to must never trigger
    // the last RPG menu selection in a different part of the room.
    if ((G.guided() || e.target.classList?.contains('title-beginner') || e.target.classList?.contains('guild-view') ||
        e.target.classList?.contains('journey-launch')) && (e.key === 'Enter' || e.key === ' ') && e.target.matches &&
        e.target.matches('button,summary,a[href]')) {
      if (modalMenu && !modalMenu.el.contains(e.target)) e.preventDefault();
      if (document.querySelector('[role=alertdialog]') && !e.target.closest('[role=alertdialog]')) e.preventDefault();
      return;
    }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (modalMenu) { modalMenu.key(e); return; }
    if (document.querySelector('[role=alertdialog]')) { if (activeMenu) activeMenu.key(e); return; }
    // Returning from the guide restores keyboard focus. Give control back to
    // the room as soon as the player moves, before Enter can reopen the guide.
    if (e.target.classList?.contains('journey-launch') && !e.ctrlKey && !e.metaKey && !e.altKey &&
        (/^Arrow(Up|Down|Left|Right)$/.test(e.key) || (current === 'town' && /^[wasd]$/i.test(e.key)))) {
      e.target.blur();
    }
    if (sceneKey && sceneKey(e)) return;
    if (activeMenu && activeMenu.key(e)) return;
    if ((e.key === 'Escape' || e.key === 'x' || e.key === 'X') && current !== 'title') { G.playSfx('cancel'); G.go(current === 'town' ? 'title' : 'town'); e.preventDefault(); }
    if ((e.key === 'b' || e.key === 'B') && current !== 'battle') G.go('battle');
    if ((e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && current !== 'title' && current !== 'party' && current !== 'town' && G.state && G.state.party.length) G.go('party', { from: current, fromParams: currentParams });
  });

  // ---- Common bits ----
  G.backButton = function (parent) {
    var m = G.menu(parent, [{ label: G.t('toTown'), action: function () { G.go('town'); } }], { small: true });
    return m;
  };
  /** Rank titles and quest types arrive in English from the engine; show them in the chosen language. */
  G.title = function (x) { var d = G.t('titles'); return (d && d[x]) || x; };
  G.type = function (x) {
    var d = G.t('types');
    if (!x) return x;
    var cap = String(x).charAt(0).toUpperCase() + String(x).slice(1);
    return (d && (d[x] || d[cap])) || x;
  };
  G.comboName = function (name, id) {
    var d = G.t('comboNames');
    return (d && ((id && d[id]) || (name && d[name]))) || name;
  };
  G.stars = function (trust) { var n = Math.round(trust * 5); return '●●●●●'.slice(0, n) + '○○○○○'.slice(0, 5 - n); };
  G.proofWords = function (p) { return G.t(p === 'command' ? 'proofCommand' : p === 'human' ? 'proofHuman' : 'proofJudge'); };
  /** What a knowledge level is called on screen. "adventurer" is only its saved id: that word is a play style. */
  G.levelName = function (lv) { return G.t(lv === 'adventurer' ? 'engineer' : lv); };
  /** Knowledge-level blurbs come from the engine in English; show the matching line in the chosen language. */
  G.knowledgeHelp = function () {
    var lv = (G.state && G.state.knowledge) || 'adventurer';
    var line = G.t('knowledgeHelp.' + lv);
    return (typeof line === 'string' && line !== 'knowledgeHelp.' + lv) ? line : ((G.state && G.state.knowledgeBanner) || '');
  };
})();
