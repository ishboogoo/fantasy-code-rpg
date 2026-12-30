// The Battlefield: the live battle, drawn from the event stream.
(function () {
  var t = G.t, el = G.el;
  if (!window.Juice) window.Juice = { popupDamage: function (n) { return '-' + n; }, popupHeal: function (n) { return '+' + n; } };

  // Hand-drawn 14px props, shared by the field and its caption.
  var props = {
    search: [
      '     gggg', '    g    g', '    g gg g', '   oGGGGGGo', '  oGGggggGGo',
      '  gggggggggg', '   g yyYY g', '   g yWWY g', '   g yWWWyg', '   g YYWYyg',
      '   g yyyY g', '  ogGGGGGGgo', '   gggggggg'
    ],
    forge: [
      '      g', '  c   y   y', '   W  W  g', '          y', '      g',
      'cWWWWWWWWWWWWc', ' cccbbcccccbb', '   bbbccbbb', '     bccb', '     bccb',
      '    bcWccb', '   cccccccb', '  bbbbbbbbbb'
    ],
    trial: [
      '  g', '  gygg', '   cgGGg', '    c  Gg', '     c  Gy W', '  yc  c  Gy W',
      '   WWWWWWWWWWW', '  yc  c  Gy W', '     c  Gy W', '    c  Gg', '   cgGGg', '  gygg', '  g'
    ],
    ward: [
      '      GG', '    gGWWGg', 'gGGGWWccWWGGGg', 'gWccbbWWbbccWg', 'gWcbbbWWbbbcWg',
      ' gcbWWWWWWbcg', ' gcbbbWWbbbcg', ' gcbbbWWbbbcg', '  GcbbWWbbcG', '  gGcbWWbcGg',
      '   gGccccGg', '    gGccGg', '      GG'
    ],
    thinking: [
      '            g', ' ggg ggg  ggG', 'gYYYgGyYggYYg', 'gYyyGYyYGyyYG', 'gYggGYyYGYgYG',
      'gYyyGYgYGYyYG', 'gYgyGygYGorYG', 'gYYgGyYgrryYG', 'gYyyGYyYGYyYG', 'GYYgGyYgGyyYG',
      'Ggg yYg gYYGG', '       g gg'
    ],
    spell: [
      '        W', '      y c y', '       cWc', '    G cWWWc G', '      bcWcb', '      ggcgg',
      '     gggg','    GGg', '   GGg', '  GGg', ' GGg', 'gGg','g'
    ],
    portal: [
      '     cWWWc', '   ccbbbbWc', '  cWb    bWc', ' cb    c   bc', ' cb   cWc  bc',
      'Wb     c    bW', 'Wb  c    c  bW', 'cb cWc     bc', ' cb c      bc', '  cWb    bWc',
      '   ccbbbbWc','     cWWWc'
    ],
    relay: [
      '        W', '         W', '   cccccccW', '  bbbbbbbbbW','          W', '   g     W',
      '  G', ' Gyyyyyyyyg', '  Gggggggg', '   g'
    ],
    hit: [
      '     y    W', '  W  Y   W', '   W Y  Wy  g', '    WY WW yg', '   yWWWWyy', 'gYYWWWWWWYYg',
      '  yyWWWWYy', '  yWW Y W y', '  WW  Y  W g', ' W    y   W','W'
    ]
  };
  function prop(kind) {
    var palette = { g: '#ae602e', G: '#f6af39', y: '#ffda74', Y: '#fff2b4', c: '#69dfef', b: '#3872bd', W: '#fffff8', o: '#ed8429', r: '#d94136' };
    var cv = el('canvas', 'work-icon px');
    cv.width = cv.height = 14;
    cv.setAttribute('aria-hidden', 'true');
    var ctx = cv.getContext('2d');
    var rows = props[kind] || props.thinking;
    rows.forEach(function (row, y) {
      for (var i = 0; i < row.length; i++) if (palette[row[i]]) {
        ctx.fillStyle = palette[row[i]];
        ctx.fillRect(i, y, 1, 1);
      }
    });
    return cv;
  }

  G.scenes.battle = function () {
    var root = G.sceneEl;
    var Cam = window.BattleCamera;
    var VIEW_W = 1152;
    var QUEST_TOP = 36, QUEST_H = 112, HUD_BOTTOM = QUEST_TOP + QUEST_H;
    var BANNER_TOP = HUD_BOTTOM + 2, BANNER_H = 34;
    var FIELD_TOP = HUD_BOTTOM, PARTY_TOP = 418, FIELD_H = PARTY_TOP - FIELD_TOP;
    var SPRITE_TOP = BANNER_TOP + BANNER_H + 4, SPRITE_H = PARTY_TOP - SPRITE_TOP - 26;
    var NATIVE_W = 384, NATIVE_H = Math.max(72, Math.round(NATIVE_W * FIELD_H / VIEW_W));
    // Full-bleed battlefield: the canvas always fills the arena between the HUD and the party windows.
    var field = el('canvas', 'px battle-field'); field.width = NATIVE_W; field.height = NATIVE_H;
    field.style.cssText = 'position:absolute;left:0;top:0;width:' + VIEW_W + 'px;height:' + FIELD_H + 'px';
    field.setAttribute('aria-hidden', 'true');
    var battleLayer = el('div', 'battle-layer');
    battleLayer.style.top = FIELD_TOP + 'px';
    battleLayer.style.height = FIELD_H + 'px';
    battleLayer.setAttribute('data-zoom', '1');
    battleLayer.appendChild(field);
    root.appendChild(battleLayer);
    var arena = G.arena(field, 0.55);
    var foeHolder = el('div', 'foe-holder fleet-holder');
    foeHolder.style.cssText = 'position:absolute;left:0;top:' + (SPRITE_TOP - FIELD_TOP) + 'px;width:' + VIEW_W + 'px;height:' + SPRITE_H + 'px';
    battleLayer.appendChild(foeHolder);
    var heroes = el('div', 'heroes-field');
    heroes.style.cssText = 'position:absolute;left:0;top:' + (SPRITE_TOP - FIELD_TOP) + 'px;width:' + VIEW_W + 'px;height:' + SPRITE_H + 'px';
    battleLayer.appendChild(heroes);
    var zoom = 1, targetZoom = 1, zoomTick = 0;
    var phaseBar = el('div', 'phase-bar');
    function questId() {
      return (b && b.q && b.q.id) || (G.state.quests.filter(function (q) { return G.isOpen(q); })[0] || {}).id;
    }
    function phaseBtn(label, cmd) {
      var btn = el('button', 'tinybtn', t(label)); btn.type = 'button';
      btn.addEventListener('click', function () {
        var qid = questId(); if (!qid) return;
        G.cmd(cmd, { id: qid }).then(function () { return G.refresh(); }).then(function () {
          if (!b) return;
          var live = G.quest(b.q.id);
          if (live) {
            b.q = live; b.hp = live.hp; b.maxHp = live.maxHp;
            drawQuest(b.q, b.hp, b.maxHp);
          }
        });
      });
      phaseBar.appendChild(btn);
    }
    phaseBtn('callReinforcements', 'reinforce');
    phaseBtn('callEvolve', 'evolve');
    phaseBtn('callHeal', 'healBoss');
    phaseBtn('callEnrage', 'enrage');
    // Only the practice guild stages boss changes; real bosses change when the task grows or a check fails.
    if (G.state.practice) root.appendChild(phaseBar);
    function viewport() { return { w: VIEW_W, h: SPRITE_H }; }
    function fleetOf(q) {
      if (!q) return [];
      return (q.fleet && q.fleet.length) ? q.fleet : [{ id: q.id, name: q.name, kind: q.kind, stage: q.stage || 0, role: 'boss' }];
    }
    function applyZoom(z, relayout) {
      zoom = Cam.clamp(z);
      arena.zoom(zoom);
      battleLayer.setAttribute('data-zoom', String(Math.round(zoom * 100) / 100));
      if (relayout !== false) {
        if (b && b.q) drawQuest(b.q, b.hp, b.maxHp, true);
        drawHeroes(lastPose, true);
      }
    }
    function tickZoom() {
      zoomTick = 0;
      if (Math.abs(targetZoom - zoom) < 0.004) { if (zoom !== targetZoom) applyZoom(targetZoom); return; }
      applyZoom(Cam.ease(zoom, targetZoom, motion() ? 0.22 : 1));
      if (zoom !== targetZoom) zoomTick = requestAnimationFrame(tickZoom);
    }
    function setTargetZoom(z) {
      targetZoom = Cam.clamp(z);
      if (!motion()) { applyZoom(targetZoom); return; }
      if (!zoomTick) zoomTick = requestAnimationFrame(tickZoom);
    }
    function classicBounds() {
      var rects = [];
      var fleet = fleetOf(b && b.q);
      enemySlots(fleet, 1).forEach(function (slot) {
        rects.push({ x: slot.x, y: slot.y, w: slot.w, h: slot.h });
      });
      var list = (b ? b.party : []).map(function (id) { return G.hero(id); }).filter(Boolean);
      formationSlots(list, 1).forEach(function (slot) {
        rects.push({ x: slot.x, y: Math.max(0, slot.y - 32), w: slot.w, h: slot.h + 32 });
      });
      return Cam.unionBounds(rects);
    }
    function maybeAutoZoom() {
      var partyN = (b && b.party && b.party.length) || 0;
      var fleetN = fleetOf(b && b.q).length || 1;
      setTargetZoom(Cam.idealZoom({
        partyCount: partyN,
        enemyCount: fleetN,
        viewport: viewport(),
        bounds: classicBounds(),
      }));
    }
    var lastPose = 'idle';
    var quest = G.win(12, QUEST_TOP, 500, QUEST_H); quest.classList.add('battle-quest');
    quest.innerHTML = '<div class="h1"></div><div class="quiet"></div><div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap"></div><div class="aff"></div><div class="st"></div>';
    var gold = G.win(1012, QUEST_TOP, 128); gold.innerHTML = '<span class="gold"></span> G'; gold.firstChild.textContent = G.state.treasury.gold;
    var od = G.win(860, QUEST_TOP, 140); od.innerHTML = '<div class="quiet"></div><div class="bar od"><b></b></div>';
    function drawOd(v) { od.children[0].textContent = t('odMeter', { n: v || 0 }); od.querySelector('b').style.width = (v || 0) + '%'; }
    drawOd(G.state.overdrive || 0);
    var hud = G.win(524, QUEST_TOP, 324, QUEST_H, 'scroll'); hud.classList.add('battle-hud');
    hud.innerHTML = '<div class="label"></div><div class="combo"></div><div class="tel quiet"></div>';
    hud.children[0].textContent = t('telegraph');
    var banner = G.win(0, BANNER_TOP, null, null); banner.style.cssText += ';left:50%;transform:translateX(-50%);font-size:22px;opacity:0;transition:opacity .25s;white-space:nowrap;z-index:14';
    banner.classList.add('battle-banner');
    var party = G.win(12, PARTY_TOP, 660, 154); party.classList.add('battle-party');
    var log = G.win(684, PARTY_TOP, 456, 154); log.classList.add('battle-log');
    log.setAttribute('aria-live', 'polite');
    var result = null;
    var disposed = false;
    G.cleanup(function () { disposed = true; if (result) { result.remove(); result = null; } });
    var hint = el('div', 'battle-hint', t('keys')); G.stage.appendChild(hint);
    G.cleanup(function () { hint.remove(); });

    var b = null; // the battle on screen
    var VIT_HP = 5;
    function say(text, cls) {
      var d = el('div', cls || '', window.tBattle ? tBattle(text) : text);
      log.appendChild(d);
      while (log.children.length > 12) log.removeChild(log.firstChild);
      log.scrollTop = log.scrollHeight;
    }
    var bt;
    function pace(ms) { return G.pace ? G.pace(ms) : ms; }
    function motion() { return !(G.reduceMotion && G.reduceMotion()); }
    function flash(text, juice) {
      if (!motion()) return;
      caption.style.visibility = 'hidden';
      banner.textContent = text; banner.style.opacity = 1;
      if (juice) { banner.classList.remove('banner-juice'); void banner.offsetWidth; banner.classList.add('banner-juice'); }
      clearTimeout(bt); bt = setTimeout(function () { caption.style.visibility = ''; banner.style.opacity = 0; banner.classList.remove('banner-juice'); }, pace(1800));
    }
    function pop(text, cls, x, y) {
      if (!motion()) return;
      var p = el('div', 'pop' + (cls ? ' ' + cls : ''), text); p.style.left = (x || 300) + 'px'; p.style.top = (y || 200) + 'px'; root.appendChild(p); setTimeout(function () { p.remove(); }, pace(1500));
    }
    function anim(node, cls, ms) { if (!node || !motion()) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(function () { node.classList.remove(cls); }, pace(ms || 500)); }
    function spark(x, y, cls) {
      if (!motion()) return;
      for (var i = 0; i < 8; i++) {
        var s = el('i', 'spark' + (cls ? ' ' + cls : '')); var a = i / 8 * Math.PI * 2;
        s.style.left = x + 'px'; s.style.top = y + 'px';
        s.style.setProperty('--dx', Math.round(Math.cos(a) * (28 + (i % 3) * 10)) + 'px'); s.style.setProperty('--dy', Math.round(Math.sin(a) * (28 + (i % 3) * 10)) + 'px');
        root.appendChild(s); setTimeout(function (n) { return function () { n.remove(); }; }(s), pace(600));
      }
    }
    function showResult(outcome, xp, goldSpent, pending) {
      if (disposed || G.current() !== 'battle') return;
      if (result) result.remove();
      result = G.win(0, 156, 560, null, 'scroll');
      result.classList.add('battle-result');
      var heading = pending ? t('cue.pending') : outcome === 'victory' ? t('cue.judged') : outcome === 'retreat' ? t('retreat') : outcome === 'critical' ? t('critical') : t('defeat');
      result.appendChild(el('div', 'h2', heading));
      if (pending) result.appendChild(el('div', 'label', t('cue.pendingHelp')));
      result.appendChild(el('div', 'label', t('battleRewards')));
      var xpRow = el('div', 'xp');
      var ids = (b && b.party && b.party.length) ? b.party : Object.keys(xp || {});
      ids.forEach(function (id) {
        var c = G.hero(id);
        if (c) xpRow.appendChild(el('div', 'gold', t('xpGain', { name: c.name, n: (xp && xp[id]) || 0 })));
      });
      result.appendChild(xpRow);
      if (goldSpent != null) result.appendChild(el('div', 'quiet', t('goldSpent', { n: goldSpent })));
      else result.appendChild(el('div', 'quiet', t('gold') + ' ' + ((G.state.treasury && G.state.treasury.gold) || 0)));
    }
    function sfx(name) { if (name && G.playSfx) G.playSfx(name); }
    var foeEl = null;
    function riskWord(risk) {
      var key = { contained: 'contained', 'high fan-in': 'highFanIn', 'fragile tests': 'fragileTests', 'large surface': 'largeSurface' }[risk];
      return key ? t('risks.' + key) : (risk || '');
    }
    function foeScale(q, slotY, z) {
      var spr = G.foeSprite(q);
      var room = SPRITE_H - (slotY || 0) - 4;
      var k = 3;
      while (k > 1 && spr.H * k > room) k--;
      if ((z || zoom) < 0.8 && k > 2) k--;
      return k;
    }
    function drawQuest(q, hp, maxHp, skipZoom) {
      quest.children[0].textContent = q ? q.name : t('noBattle');
      quest.children[1].textContent = q ? G.type(q.type || q.questType) + ' · ' + G.speciesName(q) + ' · Lv ' + q.level + ' · ATK ' + (q.atk || 1) + ' · DEF ' + (q.def || 1) + ' · ' + t('stage') + ' ' + (q.stage || 0) + (q.rage ? ' · ' + t('enragedBuff') : '') : '';
      var liveQ = q && G.quest(q.id);
      quest.children[3].innerHTML = '';
      ((liveQ && liveQ.affinities) || []).forEach(function (a) { var w = traitWords(a), badge = el('span', 'badge', w.label); badge.title = w.text; quest.children[3].appendChild(badge); });
      drawHpBar(hp, maxHp);
      foeHolder.innerHTML = ''; foeEl = null;
      if (q) {
        var live = G.quest(q.id);
        if (live && live.stage != null) q.stage = Math.max(q.stage || 0, live.stage);
        if (live && live.fleet) q.fleet = live.fleet;
        var fleet = fleetOf(q);
        fleet.forEach(function (m) { if ((m.role || 'boss') === 'boss') m.stage = Math.max(m.stage || 0, q.stage || 0); });
        var placed = enemySlots(fleet, zoom);
        placed.forEach(function (slot, i) {
          var m = slot.m;
          var foe = el('div', 'foe fleet-' + (m.role || 'boss'));
          var scale = m.role === 'boss' ? foeScale(m, 8, zoom) : Math.max(1, foeScale(m, 8, zoom) - 1);
          var identity = (m.role || 'boss') === 'boss'
            ? Object.assign({}, m, { name: q.name, custom: q.custom || (live && live.custom) || m.custom }) : m;
          var cv = G.foeCanvas(identity, scale);
          if (!cv.dataset.species) arena.actor(cv, /wyvern|dragon|lich/.test(m.kind) ? 'flying' : 'foe', i);
          cv.style.position = 'absolute'; cv.style.left = '0'; cv.style.bottom = '0';
          cv.style.transform = 'scale(' + zoom + ')';
          cv.style.transformOrigin = 'bottom left';
          foe.appendChild(cv);
          var fh = Math.round(cv.height * zoom);
          foe.style.left = slot.x + 'px';
          foe.style.top = slot.y + 'px';
          foe.style.width = Math.round(cv.width * zoom) + 'px';
          foe.style.height = fh + 'px';
          if (q.rage) foe.classList.add('enraged');
          foeHolder.appendChild(foe);
          if ((m.role || 'boss') === 'boss') foeEl = foe;
        });
        if (!skipZoom) maybeAutoZoom();
      }
    }
    function enemySlots(fleet, z) {
      var zz = z || 1;
      var ordered = fleet.slice().sort(function (a, b) {
        return ((a.role || 'boss') === 'boss' ? 0 : 1) - ((b.role || 'boss') === 'boss' ? 0 : 1);
      });
      var members = ordered.map(function (m) {
        var spr = G.foeSprite(m);
        var scale = m.role === 'boss' ? foeScale(m, 8, zz) : Math.max(1, foeScale(m, 8, zz) - 1);
        return { m: m, w: Math.round(spr.W * scale * zz), h: Math.round(spr.H * scale * zz) };
      });
      var Form = window.BattleFormation;
      if (Form && Form.enemySlots) return Form.enemySlots(members, { zoom: zz, viewW: VIEW_W, viewH: SPRITE_H });
      return members.map(function (slot, i) {
        return { m: slot.m, x: 20 + i * 90, y: Math.max(2, SPRITE_H - slot.h - 10), w: slot.w, h: slot.h };
      });
    }
    function drawHpBar(hp, maxHp) {
      var bar = quest.children[2]; bar.innerHTML = '';
      for (var i = 0; i < (maxHp || 0); i++) { var s = el('i'); s.style.cssText = 'width:28px;height:12px;border:3px solid #020806;transition:background .4s;background:' + (i < hp ? '#ff9a70' : '#1a1428'); bar.appendChild(s); }
    }
    // Heroes on the field: one element each, so animations don't rebuild the scene.
    var heroEls = {}, heroScale = 2;
    var FRONT_JOBS = { fighter: 1, thief: 1 };
    function formationSlots(list, z) {
      var ordered = list.slice().sort(function (a, b) {
        return (FRONT_JOBS[b.job] ? 1 : 0) - (FRONT_JOBS[a.job] ? 1 : 0);
      });
      var n = ordered.length;
      heroScale = 2;
      var Form = window.BattleFormation;
      if (Form && Form.heroSlots) return Form.heroSlots(ordered, { zoom: z || 1, viewW: VIEW_W, viewH: SPRITE_H });
      return ordered.map(function (c, i) {
        return { c: c, x: VIEW_W - 180 - i * 28, y: 20 + i * 26, w: 96, h: 130, scale: heroScale };
      });
    }
    function drawHeroes(pose, skipZoom) {
      lastPose = pose || lastPose || 'idle';
      heroes.innerHTML = ''; heroEls = {};
      var list = (b ? b.party : []).map(function (id) { return G.hero(id); }).filter(Boolean);
      formationSlots(list, zoom).forEach(function (slot, i) {
        var c = slot.c;
        var w = el('div', 'hero');
        w.style.left = slot.x + 'px'; w.style.top = slot.y + 'px';
        var cv = arena.actor(G.battleHeroCanvas(c, lastPose, heroScale), lastPose, i);
        cv.style.position = 'absolute'; cv.style.left = '50%'; cv.style.bottom = '0';
        cv.style.transform = 'translateX(-50%) scale(' + zoom + ')';
        cv.style.transformOrigin = 'bottom center';
        w.style.width = Math.round(cv.width * zoom) + 'px';
        w.style.height = Math.round(cv.height * zoom) + 'px';
        w.appendChild(cv);
        var bubble = el('div', 'bubble'); w.appendChild(bubble);
        w.appendChild(el('div', 'tag', c.name)); heroes.appendChild(w);
        heroEls[c.id] = { w: w, cv: cv, bubble: bubble, c: c };
      });
      if (!skipZoom) maybeAutoZoom();
    }
    function heroXY(id) { var h = heroEls[id]; if (!h) return [900, 260]; var r = h.w.getBoundingClientRect(), rr = root.getBoundingClientRect(), k = rr.width / 1152; return [(r.left - rr.left) / k + 20, (r.top - rr.top) / k + 10]; }
    function foeXY() {
      if (!foeEl) return [240, 260];
      return [foeEl.offsetLeft + foeEl.offsetWidth / 2, SPRITE_TOP + foeEl.offsetTop + foeEl.offsetHeight / 2];
    }
    function think(id, on, ask) { var h = heroEls[id]; if (!h) return; h.w.classList.toggle('thinking', !!on); h.w.classList.toggle('asking', !!ask); h.bubble.textContent = ask ? '?' : '…'; }

    // Party panel: HP (tries left) and turns left (MP is the plan's quota, shown at the Tavern) for every hero.
    var rows = {};
    function vit(id) { b.vit = b.vit || {}; return b.vit[id] = b.vit[id] || { hp: VIT_HP, mp: b.maxTurns || 20 }; }
    function drawParty() {
      party.innerHTML = ''; rows = {};
      var raw = b ? b.party : G.state.party;
      var list = raw.map(function (x) { return typeof x === 'string' ? G.hero(x) : x; }).filter(Boolean);
      party.classList.toggle('compact', list.length >= 3 && list.length <= 4);
      party.classList.toggle('many', list.length > 4);
      list.forEach(function (c) {
        var row = el('div', 'hero-row');
        row.appendChild(G.portraitCanvas(c));
        var n = el('div', 'who'); n.innerHTML = '<div class="h1"></div><div class="quiet"></div><div class="st"></div>';
        n.children[0].textContent = c.name; n.children[1].textContent = G.title(c.title) + ' · ' + t('level') + ' ' + c.level;
        (c.status || []).forEach(function (st) { n.children[2].appendChild(el('span', 'badge', t(st) || st)); });
        row.appendChild(n);
        var vitals = el('div', 'vitals');
        var hp = el('div'); hp.innerHTML = '<div class="quiet"></div><div class="bar hp"><b></b></div>'; vitals.appendChild(hp);
        var mp = el('div'); mp.innerHTML = '<div class="quiet"></div><div class="bar mp"><b></b></div>'; vitals.appendChild(mp);
        row.appendChild(vitals);
        party.appendChild(row); rows[c.id] = { hp: hp, mp: mp, row: row };
        drawVitals(c.id);
      });
    }
    function drawVitals(id) {
      var r = rows[id]; if (!r) return;
      var v = b ? vit(id) : { hp: VIT_HP, mp: 20 }, max = b ? (b.maxTurns || 20) : 20;
      r.hp.children[0].textContent = t('hp') + ' ' + v.hp + '/' + VIT_HP; r.hp.querySelector('b').style.width = (100 * v.hp / VIT_HP) + '%';
      r.mp.children[0].textContent = t('turnsLeft') + ' ' + v.mp + '/' + max; r.mp.querySelector('b').style.width = (100 * v.mp / max) + '%';
    }
    var caption = G.win(0, BANNER_TOP, null, null, 'work-cue');
    caption.hidden = true;
    caption.setAttribute('role', 'status');
    var feedback = Feedback.create(present, sfx, Date.now);
    G.cleanup(function () { clearTimeout(bt); feedback.stop(); G.quietBattle(false); });
    function heroName(id) { var c = G.hero(id); return c ? c.name : id; }
    function captionText(note) {
      var key = note.expired ? 'expired' : note.kind === 'relay' && !note.from ? 'received' : note.kind;
      var text = t('cue.' + key, { who: heroName(note.hero), from: heroName(note.from), n: Math.abs(note.delta) });
      if (key === 'thinking' && note.last) text += ' · ' + t('cue.last') + ' — ' + captionText(note.last);
      return text;
    }
    function present(note) {
      var kind = note && note.kind;
      G.quietBattle(kind === 'thinking' || kind === 'pending');
      caption.hidden = !note;
      heroes.querySelectorAll('.work-prop').forEach(function (p) { p.remove(); });
      if (!note) { delete caption.dataset.cue; return; }
      clearTimeout(bt);
      banner.style.opacity = 0;
      caption.style.visibility = '';
      caption.dataset.cue = kind;
      caption.replaceChildren(prop(kind), el('span', '', captionText(note)));
      var actor = heroEls[note.hero];
      if (!actor || !props[kind] || kind === 'hit') return;
      var item = prop(kind);
      item.classList.add('work-prop');
      actor.w.appendChild(item);
      if (!note.live || !motion()) return;
      if (kind === 'relay' && heroEls[note.from]) {
        var start = heroXY(note.from), end = heroXY(note.hero);
        item.animate([{ transform: 'translate(' + (start[0] - end[0]) + 'px,' + (start[1] - end[1]) + 'px)' },
          { transform: 'translateY(-18px)', offset: .8 }, { transform: 'none' }], pace(720));
      } else if (kind === 'search') item.classList.add('sweep');
      else if (kind === 'forge' || kind === 'spell' || kind === 'ward') {
        var xy = heroXY(note.hero);
        spark(xy[0] - 16, xy[1] + 36, kind === 'forge' ? '' : 'shield');
      }
    }
    function changeArmor(update, live) {
      if (!update) return;
      var d = update.delta;
      b.hp = update.hp;
      drawHpBar(b.hp, b.maxHp);
      if (!d) return;
      say(d < 0 ? t('dmg', { name: b.q.name, n: -d }) : t('healsWhy', { name: b.q.name, n: d }), d < 0 ? 'gold' : 'label');
      if (!live) return;
      var f = foeXY();
      if (motion()) arena.strike(foeEl, foeEl, d < 0 ? 'hit' : 'heal', pace(600));
      if (d > 0) {
        pop(Juice.popupHeal(d), 'heal', f[0], f[1]); anim(foeEl, 'healing', 900);
        return;
      }
      pop(Juice.popupDamage(-d), d < -1 ? 'crit' : 'dmg', f[0], f[1]);
      if (!motion()) return;
      G.foeCue(foeEl, 'hurt', pace(600)); anim(foeEl, 'hurt', 600); anim(foeEl, 'hitflash', 180);
      for (var i = 0; i < Math.min(6, -d); i++) {
        var scale = el('i', 'armor-scale');
        scale.style.left = f[0] + 'px'; scale.style.top = f[1] + 'px';
        scale.style.setProperty('--drift', ((i % 2 ? 1 : -1) * (32 + i * 14)) + 'px');
        root.appendChild(scale);
        setTimeout(function (n) { n.remove(); }, 850, scale);
      }
    }
    drawQuest(null, 0, 0); drawParty();

    var off = G.onEvent(function (e) {
      // The scene can replay a finished battle before the next one starts.
      // Scope deferred effects to this exact fight, even on a retry of the same quest.
      var live = !e.replay, source = b;
      if (e.type !== 'battle_start' && b && ((e.battle && e.battle !== b.id) ||
          (typeof e.quest === 'string' && e.quest !== b.q.id))) return;
      var update = feedback.observe(e);
      if (e.type === 'battle_start') {
        if (result) { result.remove(); result = null; }
        log.replaceChildren();
        var pair = G.synergyText(e.synergy), tactic = pair || G.tacticText(e.tactic);
        hud.children[0].className = pair ? 'gold battle-synergy' : tactic ? 'gold battle-tactic' : 'label';
        hud.children[0].textContent = tactic ? tactic.name : t('telegraph');
        hud.children[0].title = pair ? pair.first + ' ' + pair.second : tactic ? tactic.help : '';
        hud.children[1].replaceChildren();
        hud.children[2].replaceChildren();
        clearTimeout(bt);
        banner.style.opacity = 0;
        lastPose = 'idle';
        // A replay may use a different language than the original practice battle.
        var poster = G.state.practice && G.quest(e.quest.id);
        var entering = poster ? Object.assign({}, e.quest, { name: poster.name }) : e.quest;
        b = { id: e.battle, pair: pair, q: entering, party: e.party, hp: e.quest.hp, maxHp: e.quest.maxHp, vit: {} };
        var started = b;
        G.refresh().then(function () { if (!disposed && b === started) { drawParty(); drawHeroes(); } });
        drawQuest(entering, entering.hp, entering.maxHp); drawHeroes(); maybeAutoZoom(); if (live) { flash(t('appears', { name: entering.name })); anim(foeEl, 'enter', 700); }
      } else if (e.type === 'reinforcements') {
        if (b) {
          b.q.fleet = e.fleet || b.q.fleet;
          drawQuest(b.q, b.hp, b.maxHp);
        }
        if (live) { flash(t('reinforcements'), true); say(t('reinforcements'), 'gold'); }
        maybeAutoZoom();
      } else if (e.type === 'evolution') {
        if (b) {
          b.q.stage = e.stage != null ? e.stage : e.to;
          if (e.fleet) b.q.fleet = e.fleet;
          if (e.atk) b.q.atk = e.atk;
          drawQuest(b.q, b.hp, b.maxHp);
        }
        if (live) { flash(t('trueForm'), true); say(t('trueForm'), 'gold'); anim(foeEl, 'evolve', 900); spark(280, 210); }
      } else if (e.type === 'enemy_heal') {
        if (b && update) { b.maxHp = e.maxHp; changeArmor(update, live); }
      } else if (e.type === 'enrage') {
        if (b) { b.q.rage = true; b.q.atk = e.atk || b.q.atk; b.q.def = e.def || b.q.def; drawQuest(b.q, b.hp, b.maxHp); }
        if (live) { G.foeCue(foeEl, 'attack', pace(720)); flash(t('enragePop'), true); anim(foeEl, 'rally', 1200); spark(280, 200); }
        say(t('enragePop'), 'warn');
      } else if (e.type === 'overdrive') {
        drawOd(e.value);
        if (live && e.spent) {
          sfx('overdrive');
          flash(t('overdrivePop'), true);
          pop(t('overdrivePop'), 'overdrive', 500, 180);
        } else if (live && (e.value || 0) >= 100) sfx('overdrive');
      } else if (e.type === 'affinities') {
        var aq = G.quest(e.quest); if (aq) aq.affinities = (e.affinities || []).map(function (a) { return a; });
        if (b) drawQuest(b.q, b.hp, b.maxHp);
      } else if (e.type === 'combo_ready' || e.type === 'combo') {
        var comboLabel = G.comboName(e.name || e.id, e.id);
        hud.children[1].innerHTML = ''; hud.children[1].appendChild(el('span', 'badge combo', '⚡ ' + comboLabel));
        if (live && e.type === 'combo') { sfx('combo'); flash(t('comboPop') + ' ' + comboLabel, true); pop(t('comboPop'), 'combo', 520, 200); }
        say((e.type === 'combo_ready' ? t('cue.ready') + ' · ' : '⚡ ') + comboLabel, 'gold');
      } else if (e.type === 'telegraph') {
        hud.children[2].textContent = G.guided()
          ? (G.lang() === 'ja' ? 'ファイル' + (e.files || 0) + '件 · 確認' + (e.tests || 0) + '件'
            : (e.files || 0) + (e.files === 1 ? ' file' : ' files') + ' · ' + (e.tests || 0) + (e.tests === 1 ? ' check' : ' checks')) + ' · ' + riskWord(e.risk)
          : t('telegraphLine', { files: e.files || 0, fanIn: e.callers || 0, tests: e.tests || 0, risk: riskWord(e.risk) });
      } else if (e.type === 'status') {
        var st = quest.children[4];
        if (![].some.call(st.children, function (n) { return n.dataset.id === e.id; })) {
          var badge = el('span', 'badge smell', e.label); badge.dataset.id = e.id; st.appendChild(badge);
        }
        if (live) { sfx('status'); pop(e.label, 'hurt', 240, 180); }
        say('✦ ' + e.label, 'warn');
      } else if (e.type === 'libra') {
        say('🔮 ' + t('libra') + ': ' + e.predict + ' · ' + (e.detail || ''), 'label');
      } else if (e.type === 'esuna') {
        quest.children[4].innerHTML = '';
        if (live) { sfx('heal'); pop(t('cleansedPop'), 'cleanse', 260, 170); flash(t('cleansedPop'), true); }
        say('✚ ' + t('esuna'), 'gold');
      } else if (!b) {
        return;
      } else if (e.type === 'coordination') {
        b.routes = b.routes || {};
        e.team.requests.forEach(function (r) {
          if (b.routes[r.id] === r.status) return;
          b.routes[r.id] = r.status;
          say(r.from + ' → ' + r.to + ' [' + r.condition + '] · ' + t('team.' + r.status), 'gold');
        });
        e.team.assignments.forEach(function (a) {
          if (b.routes[a.part] === a.state) return;
          b.routes[a.part] = a.state;
          say(a.part + ' · ' + a.hero + ' · ' + t('team.' + a.state) + (a.blockedBy ? ' ← ' + a.blockedBy : ''), 'label');
        });
      } else if (e.type === 'turn_limit') {
        b.maxTurns = e.maxTurns; Object.keys(b.vit).forEach(function (id) { b.vit[id].mp = Math.min(b.vit[id].mp, e.maxTurns); }); b.party.forEach(function (id) { vit(id).mp = e.maxTurns; drawVitals(id); });
      } else if (e.type === 'turn') {
        think(e.hero, true); var c = G.hero(e.hero);
        var lesson = b.pair && G.tacticText(e.tactic);
        if (b.pair) hud.children[0].textContent = lesson ? lesson.name : b.pair.name;
        if (e.transfer) say(G.transferText(e.transfer), 'gold');
        if (lesson) say((c ? c.name : e.hero) + ' · ' + (e.transfer ? b.pair.second : b.pair.first), 'gold');
        else if (c) say(t('acts', { who: c.name }));
      } else if (e.type === 'action') {
        var h = G.hero(e.hero), who = h ? h.name : e.hero;
        if (e.allowed === false) {
          say(t('cue.ward') + ' ' + who + ' · ' + (e.reason || ''), 'gold');
          return;
        }
        var v = vit(e.hero); v.mp = Math.max(0, v.mp - 1); drawVitals(e.hero);
        // Keep the exact target in the log. Trying a tool never strikes the enemy.
        var action = G.guided() && t('battleGuide.move.' + e.move, { who: who });
        say(action ? action + ' · ' + e.target : G.say(who, e.move, e.target));
      } else if (e.type === 'ask') {
        think(e.hero, true, true);
      } else if (e.type === 'answer') {
        think(e.hero, true, false);
        if (e.decision === 'deny' || e.expired) say(t(e.expired ? 'cue.expired' : 'cue.ward'), 'gold');
      } else if (e.type === 'turn_end') {
        think(e.hero, false);
      } else if (e.type === 'save_point') {
        say('💾 ' + t('savePoint') + ' ' + e.sha, 'label');
        if (live) { var sx = heroXY(e.hero); pop('💾', 'save', sx[0] + 10, sx[1] - 20); }
      } else if (e.type === 'progress') {
        b.maxHp = e.maxHp;
        changeArmor(update, live);
        if (update && !update.delta) say(t('cue.steady'), 'quiet');
      } else if (e.type === 'rally') {
        // The helper the Council called joins the field and the party panel.
        if (e.hero && b.party.indexOf(e.hero) < 0) { b.party.push(e.hero); drawHeroes(); drawParty(); maybeAutoZoom(); }
        if (live) { anim(foeEl, 'rally', 1200); flash(t('rally', { name: b.q.name })); }
        say(t('rally', { name: b.q.name }), 'label');
      } else if (e.type === 'verdict') {
        b.maxHp = e.maxHp;
        changeArmor(update, live);
        say(t('judgedBy', { who: e.judgedBy, outcome: e.outcome === 'victory' ? t('cue.judged') : t('outcomes.' + e.outcome) || e.outcome }));
        b.party.forEach(function (id) { think(id, false); });
        if (live && e.outcome === 'retreat') flash(t('retreat'));
        else if (live && e.outcome === 'critical') { sfx('defeat'); flash(t('critical')); }
        else if (live && e.outcome === 'defeat') { sfx('defeat'); flash(t('defeat')); }
      } else if (e.type === 'battle_end') {
        b.party.forEach(function (id) { think(id, false); });
        Object.keys(e.xp || {}).forEach(function (id) { var c = G.hero(id); if (c && e.xp[id]) say(t('xpGain', { name: c.name, n: e.xp[id] }), 'gold'); });
        if (live) (e.promotions || []).forEach(function (id) { var c = G.hero(id); flash(t('promoted', { who: c ? c.name : id })); });
        G.refresh().then(function () {
          if (disposed || b !== source || G.current() !== 'battle') return;
          var last = (G.state.battles || []).filter(function (x) { return x.id === source.id; }).slice(-1)[0];
          var pending = (last ? last.review : e.review) === 'pending';
          if (!pending) present(null);
          showResult(e.outcome, e.xp || (last && last.xp) || {}, last && last.costGold, pending);
          gold.firstChild.textContent = G.state.treasury.gold;
        });
        if (live && e.review === 'pending') setTimeout(function () {
          if (!disposed && b === source && G.current() === 'battle' &&
              (G.state.battles || []).some(function (x) { return x.id === source.id && x.review === 'pending'; })) {
            G.go('vault', { reviews: true, review: source.id });
          }
        }, pace(4200));
      } else if (e.type === 'say' && /✖/.test(e.text || '')) {
        say(e.text, 'quiet');
      } else if (e.type === 'say' && /Treasure Vault|thrown away|Not a git|📖|🤝/.test(e.text || '')) {
        say(e.text, 'quiet');
      }
    }, true);
    G.cleanup(off);
    G.cleanup(function () { if (zoomTick) cancelAnimationFrame(zoomTick); });
    // (registered with replay: the latest battle is redrawn when you walk in mid-fight)
    G.onKey(function (e) {
      if (e.key === 'v' || e.key === 'V') { G.go('vault'); return true; }
      return false;
    });
  };

  // ---- Save-point commands: a pause that floats over any scene until it's answered ----
  var CP_LABEL = { continue: 'continueTurn', 'tag-in': 'tagIn', guard: 'guard', phoenix: 'phoenix', libra: 'libra', esuna: 'esuna' };
  var cpEl = null, cpMenu = null, cpId = null;
  G.closeCheckpoint = function (id) {
    if (cpEl && (!id || id === cpId)) { cpEl.remove(); cpEl = cpId = null; G.closeModal(cpMenu); G.question(null); }
  };
  G.showCheckpoint = function (cp, live) {
    if (!cp || cp.id === cpId) return;
    G.closeCheckpoint();
    var t = G.t, el = G.el;
    var shade = el('div'); shade.style.cssText = 'position:absolute;inset:0;background:rgba(9,13,26,.62);z-index:40';
    var w = el('div', 'win'); w.style.cssText = 'left:216px;top:80px;width:720px;z-index:41';
    w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-label', t('saveCommands'));
    w.appendChild(el('div', 'h1 gold', t('saveCommands')));
    if (G.guided()) {
      w.style.maxHeight = '480px';
      w.classList.add('scroll');
    }
    w.appendChild(el('div', 'quiet', t('savePoint') + ' ' + String(cp.sha || '').slice(0, 8) + ' · ' + t('checkpointAsk')));
    var bench = cp.bench || [];
    var items = [];
    function answer(cmd, extra) {
      G.cmd('checkpoint', Object.assign({ id: cp.id, decision: cmd }, extra)).then(function () { G.closeCheckpoint(cp.id); }, function () {
        // The answer didn't arrive: keep the window for another try, unless the battle has moved on.
        G.refresh().then(function (s) { if (!(s.checkpoints || []).some(function (c) { return c.id === cp.id; })) G.closeCheckpoint(cp.id); }, function () { G.toast(G.t('notSent'), true); });
      });
    }
    (cp.commands || ['continue']).forEach(function (cmd) {
      var label = CP_LABEL[cmd] ? t(CP_LABEL[cmd]) : cmd, help = t('checkpointHelp.' + cmd) || '';
      if (cmd === 'tag-in') {
        bench.slice(0, 4).forEach(function (h) {
          items.push({ label: label + ' · ' + h.name, help: help, action: function () { answer(cmd, { to: h.id }); } });
        });
        return;
      }
      items.push({ label: label, help: help, action: function () { answer(cmd, cmd === 'guard' ? { files: cp.lockable || [] } : {}); } });
    });
    var m = cpMenu = G.modalMenu(w, items, { small: true });
    var help = el('div', 'quiet'); help.style.cssText = 'margin-top:8px;min-height:48px'; w.appendChild(help);
    // Say what the highlighted command does before it's chosen.
    function explain() { var i = [].indexOf.call(m.el.children, m.el.querySelector('.sel')); help.textContent = (items[i] || items[0]).help; }
    var key = m.key; m.key = function (e) { var r = key(e); explain(); return r; };
    m.el.addEventListener('mousemove', explain); explain();
    if (G.guided()) m.el.addEventListener('focusin', function (e) {
      var i = [].indexOf.call(m.el.children, e.target);
      if (items[i]) help.textContent = items[i].help;
    });
    cpEl = el('div'); cpEl.appendChild(shade); cpEl.appendChild(w); G.stage.appendChild(cpEl);
    cpId = cp.id; G.question(cpId, live);
    if (G.guided() || document.activeElement?.classList.contains('journey-launch')) m.el.querySelector('.sel')?.focus();
  };
})();
