// The Battlefield: the live battle, drawn from the event stream.
(function () {
  var t = G.t, el = G.el;
  if (!window.Juice) window.Juice = { popupDamage: function (n) { return '-' + n; }, popupHeal: function (n) { return '+' + n; } };

  /** The moonlit battlefield, drawn to fill a canvas. The victory clip shares it, under a clear sky. */
  G.paintField = function (field, zoom, clear) {
    var ctx = field.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    var W = field.width, H = field.height, z = zoom || 1;
    var horizon = Math.round(H * 0.52);
    var INK = ['#08081c', '#1a1428', '#3a3450', '#6a6488'];
    var NIGHT = ['#0a1148', '#142070', '#2a3c9c', '#6a80e0'];
    var STEEL = ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'];
    var UMBER = ['#6c4428', '#a06840', '#c89068', '#e8b890'];
    var FOREST = ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'];
    var GOLD = ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'];
    var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    function px(x, y, c) { if (x < 0 || y < 0 || x >= W || y >= H) return; ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); }
    function dith(x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; }
    ctx.clearRect(0, 0, W, H);
    for (var sy = 0; sy < horizon + 8; sy++) for (var sx = 0; sx < W; sx++) {
      var sky = sy < Math.round(H * 0.16) ? INK[0] : sy < Math.round(H * 0.34) ? NIGHT[0] : NIGHT[1];
      if (sy > horizon - 28 && dith(sx, sy, (sy - (horizon - 28)) / 28)) sky = NIGHT[2];
      px(sx, sy, sky);
    }
    var moonX = Math.round(34 / z), moonY = Math.round(H * 0.12);
    for (var my = moonY - 6; my <= moonY + 6; my++) for (var mx = moonX - 6; mx <= moonX + 6; mx++) {
      var md = Math.hypot(mx - moonX, my - moonY);
      if (md <= 6.2) px(mx, my, md > 5.2 ? STEEL[1] : (mx + my < moonX + moonY - 2 ? STEEL[3] : STEEL[2]));
    }
    var starN = Math.round(14 / z);
    for (var st = 0; st < starN; st++) px((st * 29 + 12) % (W - 2), (st * 17 + 4) % Math.max(8, horizon - 18), STEEL[3]);
    for (var mote = 0; mote < Math.round(36 / z); mote++) {
      var mx2 = (mote * 29 + 11) % (W - 2), my2 = (mote * 17 + 5) % Math.max(6, horizon - 6);
      px(mx2, my2, mote % 3 ? STEEL[2] : GOLD[2]);
    }
    // Soft pixel clouds so a zoomed-out sky still reads as open air, not a cropped box.
    (clear ? [] : [[48, 18, 22], [130, 12, 28], [220, 20, 18], [300, 14, 24], [360, 22, 16]]).forEach(function (cl, i) {
      var cx = Math.round((cl[0] / z + i * 18) % (W + 20)) - 8, cy = Math.round(cl[1] * Math.min(1.2, H / 90)), cw = Math.round(cl[2] / Math.max(0.7, z));
      for (var cy2 = 0; cy2 < 5; cy2++) for (var cx2 = 0; cx2 < cw; cx2++) {
        if (dith(cx + cx2, cy + cy2, 0.55 - Math.abs(cx2 - cw / 2) / cw)) px(cx + cx2, cy + cy2, cy2 < 2 ? STEEL[2] : STEEL[1]);
      }
    });
    for (var x = 0; x < W; x++) {
      var far = Math.round(horizon - 28 + Math.sin(x * 0.02 / z) * 7 + Math.sin(x * 0.07 / z) * 3);
      for (var y = far; y < horizon + 4; y++) px(x, y, dith(x, y, (y - far) / 22) ? NIGHT[0] : INK[0]);
      px(x, far, NIGHT[2]);
      var hy = Math.round(horizon - 16 + Math.sin(x * 0.04 / z) * 6 + Math.sin(x * 0.11 / z) * 2);
      for (var y2 = hy; y2 < horizon + 2; y2++) {
        var hc = dith(x, y2, (y2 - hy) / 16) ? INK[2] : INK[1];
        if (y2 - hy < 2) hc = STEEL[0];
        px(x, y2, hc);
      }
      px(x, hy, STEEL[1]);
    }
    var keepX = Math.round(W * 0.82);
    ctx.fillStyle = INK[1]; ctx.fillRect(keepX, horizon - 32, 28, 22);
    ctx.fillRect(keepX + 4, horizon - 44, 6, 14); ctx.fillRect(keepX + 14, horizon - 40, 6, 12); ctx.fillRect(keepX + 22, horizon - 46, 5, 16);
    px(keepX + 6, horizon - 38, GOLD[2]); px(keepX + 16, horizon - 34, GOLD[1]); px(keepX + 24, horizon - 40, GOLD[2]); px(keepX + 23, horizon - 48, GOLD[3]);
    for (var y3 = horizon; y3 < H; y3++) {
      var depth = (y3 - horizon) / Math.max(1, H - horizon);
      var tileH = Math.max(2, Math.round((4 + depth * 5) * z));
      var tileW = Math.max(4, Math.round((8 + depth * 10) * z));
      for (var x3 = 0; x3 < W; x3++) {
        var row = Math.floor((y3 - horizon) / tileH);
        var shift = (row % 2) * (tileW >> 1);
        var colx = Math.floor((x3 + shift) / tileW);
        var lx = (x3 + shift) % tileW, ly = (y3 - horizon) % tileH;
        var mortar = lx === 0 || ly === 0;
        var base = mortar ? INK[0] : (dith(x3, y3, 0.32 + depth * 0.18) ? STEEL[0] : INK[2]);
        if (!mortar && depth > 0.45 && dith(x3 + 2, y3, 0.28)) base = UMBER[1];
        if (!mortar && lx === 1 && ly > 0) base = STEEL[1];
        if (!mortar && (x3 * 5 + y3 * 3 + colx) % 23 === 0) base = FOREST[0];
        if (!mortar && (x3 + y3 * 7) % 31 === 0) base = FOREST[1];
        if (depth > 0.72 && dith(x3, y3, (depth - 0.72) / 0.3)) base = mortar ? INK[0] : INK[1];
        px(x3, y3, base);
      }
    }
    for (var x4 = 0; x4 < W; x4++) { px(x4, horizon, STEEL[1]); px(x4, horizon + 1, INK[2]); }
    var parapet = Math.max(8, Math.round(12 * z));
    for (var px0 = 0; px0 < W; px0 += parapet) {
      ctx.fillStyle = INK[1]; ctx.fillRect(px0, horizon - 5, Math.max(4, parapet - 5), 6);
      px(px0, horizon - 5, STEEL[0]); px(px0 + 1, horizon - 4, STEEL[1]);
    }
  };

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
    function paintField(zoom) { G.paintField(field, zoom); }
    paintField(1);
    var battleLayer = el('div', 'battle-layer');
    battleLayer.style.top = FIELD_TOP + 'px';
    battleLayer.style.height = FIELD_H + 'px';
    battleLayer.setAttribute('data-zoom', '1');
    battleLayer.appendChild(field);
    root.appendChild(battleLayer);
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
      paintField(zoom);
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
    var skip = null; // the button that goes on without packages
    var VIT_HP = 5;   // a hero's HP: tries left this battle (a Gatekeeper block or an error costs one)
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
      banner.textContent = text; banner.style.opacity = 1;
      if (juice) { banner.classList.remove('banner-juice'); void banner.offsetWidth; banner.classList.add('banner-juice'); }
      clearTimeout(bt); bt = setTimeout(function () { banner.style.opacity = 0; banner.classList.remove('banner-juice'); }, pace(1800));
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
    function showResult(outcome, xp, goldSpent) {
      if (disposed || G.current() !== 'battle') return;
      if (result) result.remove();
      result = G.win(0, 156, 560, null, 'scroll');
      result.classList.add('battle-result');
      var heading = outcome === 'victory' ? t('victory') : outcome === 'retreat' ? t('retreat') : outcome === 'critical' ? t('critical') : t('defeat');
      result.appendChild(el('div', 'h2', heading));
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
      var won = outcome === 'victory' && G.clipBattles().filter(function (x) { return b && x.id === b.id; })[0];
      if (won) {
        var film = el('button', 'tinybtn', t('clip.make')); film.type = 'button';
        film.addEventListener('click', function () { G.go('clip', { id: won.id, from: won.review === 'pending' ? 'vault' : 'town' }); });
        result.appendChild(film);
      }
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
      quest.children[1].textContent = q ? G.type(q.type || q.questType) + ' · ' + G.kind(q.kind) + ' · Lv ' + q.level + ' · ATK ' + (q.atk || 1) + ' · DEF ' + (q.def || 1) + ' · ' + t('stage') + ' ' + (q.stage || 0) + (q.rage ? ' · ' + t('enragedBuff') : '') : '';
      var liveQ = q && G.quest(q.id);
      quest.children[3].innerHTML = '';
      ((liveQ && liveQ.affinities) || []).forEach(function (a) { var w = traitWords(a), badge = el('span', 'badge', w.label); badge.title = w.text; quest.children[3].appendChild(badge); });
      drawHpBar(hp, maxHp);
      foeHolder.innerHTML = ''; foeEl = null;
      if (q) {
        var live = G.quest(q.id);
        if (live && live.stage != null) q.stage = live.stage;
        if (live && live.fleet) q.fleet = live.fleet;
        var fleet = fleetOf(q);
        fleet.forEach(function (m) { if ((m.role || 'boss') === 'boss') m.stage = Math.max(m.stage || 0, q.stage || 0); });
        var placed = enemySlots(fleet, zoom);
        placed.forEach(function (slot) {
          var m = slot.m;
          var foe = el('div', 'foe fleet-' + (m.role || 'boss'));
          var scale = m.role === 'boss' ? foeScale(m, 8, zoom) : Math.max(1, foeScale(m, 8, zoom) - 1);
          var cv = G.foeCanvas(m, scale);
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
      formationSlots(list, zoom).forEach(function (slot) {
        var c = slot.c;
        var w = el('div', 'hero');
        w.style.left = slot.x + 'px'; w.style.top = slot.y + 'px';
        var cv = G.battleHeroCanvas(c, lastPose || 'idle', heroScale);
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
    function setPose(id, pose) {
      var h = heroEls[id]; if (!h) return;
      var cv = G.battleHeroCanvas(h.c, pose, heroScale);
      cv.style.position = 'absolute'; cv.style.left = '50%'; cv.style.bottom = '0';
      cv.style.transform = 'translateX(-50%) scale(' + zoom + ')';
      cv.style.transformOrigin = 'bottom center';
      h.w.replaceChild(cv, h.cv); h.cv = cv;
    }
    function heroXY(id) { var h = heroEls[id]; if (!h) return [900, 260]; var r = h.w.getBoundingClientRect(), rr = root.getBoundingClientRect(), k = rr.width / 1152; return [(r.left - rr.left) / k + 20, (r.top - rr.top) / k + 10]; }
    function foeXY() { return [210 + Math.random() * 60, 230 + Math.random() * 60]; }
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
    function hurtHero(id, live) {
      var v = vit(id); v.hp = Math.max(0, v.hp - 1); drawVitals(id);
      if (live) { var xy = heroXY(id); pop(Juice.popupDamage(1), 'hurt', xy[0], xy[1]); anim(heroEls[id] && heroEls[id].w, 'knock', 450); anim(heroEls[id] && heroEls[id].w, 'hitflash', 180); anim(rows[id] && rows[id].row, 'blink', 600); sfx('slash'); }
    }
    drawQuest(null, 0, 0); drawParty();

    var off = G.onEvent(function (e) {
      var live = !e.replay;
      if (skip) { skip.remove(); skip = null; }
      if (e.type === 'battle_start') {
        b = { id: e.battle, q: e.quest, party: e.party, hp: e.quest.hp, maxHp: e.quest.maxHp, copies: {}, vit: {} };
        G.refresh().then(function () { drawParty(); drawHeroes(); });
        drawQuest(e.quest, e.quest.hp, e.quest.maxHp); drawHeroes(); maybeAutoZoom(); if (live) { flash(t('appears', { name: e.quest.name })); anim(foeEl, 'enter', 700); }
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
        if (b) { b.hp = e.hp; b.maxHp = e.maxHp; drawHpBar(e.hp, e.maxHp); }
        if (live) {
          flash(t('enemyCura', { name: (b && b.q && b.q.name) || e.name }), true);
          pop(Juice.popupHeal(e.healed || 1), 'heal', 280, 210);
          anim(foeEl, 'healing', 900);
          spark(280, 210, 'heal');
          sfx('heal');
        }
        say(t('enemyCura', { name: (b && b.q && b.q.name) || e.name }), 'label');
      } else if (e.type === 'enrage') {
        if (b) { b.q.rage = true; b.q.atk = e.atk || b.q.atk; b.q.def = e.def || b.q.def; drawQuest(b.q, b.hp, b.maxHp); }
        if (live) { flash(t('enragePop'), true); anim(foeEl, 'rally', 1200); spark(280, 200); }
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
        if (live) { sfx('combo'); flash(t('comboPop') + ' ' + comboLabel, true); pop(t('comboPop'), 'combo', 520, 200); }
        say('⚡ ' + comboLabel, 'gold');
      } else if (e.type === 'telegraph') {
        hud.children[2].textContent = t('telegraph') + (G.lang() === 'ja' ? '：' : ': ') + t('telegraphLine', { files: e.files || 0, fanIn: e.callers || 0, tests: e.tests || 0, risk: riskWord(e.risk) });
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
      } else if (e.type === 'turn_limit') {
        b.maxTurns = e.maxTurns; Object.keys(b.vit).forEach(function (id) { b.vit[id].mp = Math.min(b.vit[id].mp, e.maxTurns); }); b.party.forEach(function (id) { vit(id).mp = e.maxTurns; drawVitals(id); });
      } else if (e.type === 'turn') {
        think(e.hero, true); var c = G.hero(e.hero); if (c) say(t('acts', { who: c.name }));
      } else if (e.type === 'action') {
        var h = G.hero(e.hero), who = h ? h.name : e.hero;
        var v = vit(e.hero); v.mp = Math.max(0, v.mp - 1); drawVitals(e.hero);
        if (e.allowed === false) {
          if (live) { sfx('cancel'); flash(t('blocks', { who: who })); var hx = heroXY(e.hero); spark(hx[0] + 30, hx[1] + 60, 'shield'); }
          say('🛡 ' + who + ': ' + (e.reason || ''), 'gold'); hurtHero(e.hero, live); return;
        }
        var line = G.say(who, e.move, e.target); if (live) flash(line); say(line);
        if (live) sfx(e.move === 'FORGE' || e.move === 'CAST' || e.move === 'SUMMON' || e.move === 'INVOKE' ? 'spell' : 'slash');
        if (live && heroEls[e.hero]) {
          setPose(e.hero, 'attack'); anim(heroEls[e.hero].w, 'lunge', 520); setTimeout(function () { setPose(e.hero, 'idle'); }, motion() ? pace(520) : 0);
          setTimeout(function () { var f = foeXY(); spark(f[0], f[1], e.move === 'SCAN' || e.move === 'SCRY' ? 'scan' : ''); anim(foeEl, e.move === 'SCAN' || e.move === 'SCRY' ? 'peek' : 'hit', 360); anim(foeEl, 'hitflash', 160); }, motion() ? pace(220) : 0);
        }
      } else if (e.type === 'ask') {
        think(e.hero, true, true); var ah = G.hero(e.hero); if (live) flash('🛡 ' + t('asks', { who: ah ? ah.name : e.hero }));
      } else if (e.type === 'answer') {
        think(e.hero, true, false);
        if (e.decision === 'deny' || e.expired) hurtHero(e.hero, live); // a refused or unanswered ask is a blocked try
      } else if (e.type === 'turn_end') {
        think(e.hero, false);
      } else if (e.type === 'save_point') {
        say('💾 ' + t('savePoint') + ' ' + e.sha, 'label');
        if (live) { var sx = heroXY(e.hero); pop('💾', 'save', sx[0] + 10, sx[1] - 20); }
      } else if (e.type === 'progress') {
        // The enemy's HP is the best copy's: in a Pincer, whichever approach is ahead.
        b.copies[e.copy] = e.hp;
        var best = Math.min.apply(null, Object.keys(b.copies).map(function (k) { return b.copies[k]; }));
        var d = best - b.hp; b.hp = best; drawHpBar(best, e.maxHp);
        if (d < 0) { if (live) { var crit = -d >= 2; pop(Juice.popupDamage(-d), crit ? 'crit' : 'dmg', 280, 210); anim(foeEl, 'hurt', 600); anim(foeEl, 'hitflash', 180); sfx(crit ? 'crit' : 'slash'); } say(t('dmg', { name: b.q.name, n: -d }), 'gold'); }
        else if (d > 0) { if (live) { pop(Juice.popupHeal(d), 'heal', 280, 210); anim(foeEl, 'healing', 900); flash(t('heals', { name: b.q.name })); sfx('heal'); } say(t('healsWhy', { name: b.q.name, n: d }), 'label'); }
      } else if (e.type === 'rally') {
        // The helper the Council called joins the field and the party panel.
        if (e.hero && b.party.indexOf(e.hero) < 0) { b.party.push(e.hero); drawHeroes(); drawParty(); maybeAutoZoom(); }
        if (live) { anim(foeEl, 'rally', 1200); flash(t('rally', { name: b.q.name })); }
        say(t('rally', { name: b.q.name }), 'label');
      } else if (e.type === 'verdict') {
        var dmg = b.hp - e.hp; b.hp = e.hp; drawHpBar(e.hp, e.maxHp);
        if (live) { if (dmg > 0) { pop(Juice.popupDamage(dmg), dmg >= 2 ? 'crit' : 'dmg', 280, 210); anim(foeEl, 'hurt', 600); anim(foeEl, 'hitflash', 180); sfx(dmg >= 2 ? 'crit' : 'slash'); } else if (e.outcome !== 'victory') pop(t('miss'), 'miss'); }
        say(t('judgedBy', { who: e.judgedBy, outcome: t('outcomes.' + e.outcome) || e.outcome }), e.outcome === 'victory' ? 'gold' : '');
        b.party.forEach(function (id) { think(id, false); });
        if (e.outcome === 'victory') { drawHeroes('victory'); if (live) { sfx('victory'); flash(t('victory')); anim(foeEl, 'defeat', 1600); setTimeout(function () { if (foeEl) foeEl.style.opacity = 0; }, motion() ? pace(1500) : 0); } else if (foeEl) foeEl.style.opacity = 0; }
        else if (live && e.outcome === 'retreat') flash(t('retreat'));
        else if (live && e.outcome === 'critical') { sfx('defeat'); flash(t('critical')); }
        else if (live && e.outcome === 'defeat') { sfx('defeat'); flash(t('defeat')); }
      } else if (e.type === 'battle_end') {
        b.party.forEach(function (id) { think(id, false); });
        Object.keys(e.xp || {}).forEach(function (id) { var c = G.hero(id); if (c && e.xp[id]) say(t('xpGain', { name: c.name, n: e.xp[id] }), 'gold'); });
        (e.promotions || []).forEach(function (id) { var c = G.hero(id); flash(t('promoted', { who: c ? c.name : id })); });
        G.refresh().then(function () {
          if (disposed || G.current() !== 'battle') return;
          var last = (G.state.battles || []).filter(function (x) { return !b || x.quest === (b.q && b.q.id); }).slice(-1)[0];
          showResult(e.outcome, e.xp || (last && last.xp) || {}, last && last.costGold);
          gold.firstChild.textContent = G.state.treasury.gold;
        });
        if (live && e.review === 'pending') setTimeout(function () { if (G.current() === 'battle') G.go('vault'); }, pace(4200));
      } else if (e.type === 'packages_slow') {
        // The choice stands until the next thing happens: by then the packages are there, or left behind.
        skip = el('button', 'log-skip', t('leavePackages')); skip.type = 'button';
        skip.addEventListener('click', function () { this.disabled = true; G.cmd('leavePackages').then(function (r) { G.toast(window.tEngine(r.message)); }); });
        log.appendChild(skip); log.scrollTop = log.scrollHeight;
      } else if (e.type === 'say' && /✖/.test(e.text || '')) {
        say(e.text, 'quiet');
        var m = /^\s*✖/.test(e.text) && b.last; if (m) hurtHero(m, live);
      } else if (e.type === 'say' && /Treasure Vault|thrown away|Not a git|📖|🤝/.test(e.text || '')) {
        say(e.text, 'quiet');
      } else if (e.type === 'say' && /^(🧪|📦 Bringing|📦 Still|⚠ These packages)/.test(e.text || '')) {
        var sign = e.text.split(' ')[0];
        say(sign + ' ' + window.tEngine(e.text.slice(sign.length + 1)), 'quiet');
      }
      if (e.type === 'turn') b.last = e.hero;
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
  var cpEl = null, cpMenu = null;
  G.closeCheckpoint = function () { if (cpEl) { cpEl.remove(); cpEl = null; G.closeModal(cpMenu); } };
  G.showCheckpoint = function (cp) {
    if (!cp) return;
    G.closeCheckpoint();
    var t = G.t, el = G.el;
    var shade = el('div'); shade.style.cssText = 'position:absolute;inset:0;background:rgba(9,13,26,.62);z-index:40';
    var w = el('div', 'win'); w.style.cssText = 'left:216px;top:80px;width:720px;z-index:41';
    w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-label', t('saveCommands'));
    w.appendChild(el('div', 'h1 gold', t('saveCommands')));
    w.appendChild(el('div', 'quiet', t('savePoint') + ' ' + String(cp.sha || '').slice(0, 8) + ' · ' + t('checkpointAsk')));
    var bench = cp.bench || [];
    var items = [];
    function answer(cmd, extra) {
      G.cmd('checkpoint', Object.assign({ id: cp.id, decision: cmd }, extra)).then(function () { G.closeCheckpoint(); }, function () {
        // The answer didn't arrive: keep the window for another try, unless the battle has moved on.
        G.refresh().then(function (s) { if (!(s.checkpoints || []).some(function (c) { return c.id === cp.id; })) G.closeCheckpoint(); }, function () { G.toast(G.t('notSent'), true); });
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
    cpEl = el('div'); cpEl.appendChild(shade); cpEl.appendChild(w); G.stage.appendChild(cpEl);
  };
})();
