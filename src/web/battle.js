// The Battlefield: the live battle, drawn from the event stream.
(function () {
  var t = G.t, el = G.el;
  if (!window.Juice) window.Juice = { popupDamage: function (n) { return '-' + n; }, popupHeal: function (n) { return '+' + n; } };

  G.scenes.battle = function () {
    var root = G.sceneEl;
    // A stone floor and a ridge, instead of an empty grid. Native 384 x 144, scaled with the stage.
    var field = el('canvas', 'px'); field.width = 384; field.height = 144;
    field.style.cssText = 'position:absolute;left:0;top:0;width:1152px;height:432px';
    field.setAttribute('aria-hidden', 'true');
    (function (ctx) {
      var W = 384, horizon = 96;
      function px(x, y, c) { if (x < 0 || y < 0 || x >= W || y >= 144) return; ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); }
      for (var x = 0; x < W; x++) {
        var hy = Math.round(78 + Math.sin(x * 0.04) * 6 + Math.sin(x * 0.11) * 2);
        for (var y = hy; y < horizon; y++) px(x, y, ((x + y) % 5 === 0) ? '#145a2c' : '#0a3a1e');
        px(x, hy, '#7dff9a');
      }
      for (var y2 = horizon; y2 < 144; y2++) for (var x2 = 0; x2 < W; x2++) {
        var depth = (y2 - horizon) / 48;
        var mortar = (x2 + (y2 % 8 < 4 ? 0 : 4)) % 8 === 0 || y2 % 6 === 0;
        var lit = depth < 0.35;
        px(x2, y2, mortar ? '#06140c' : lit ? '#1e3e2c' : (depth > 0.7 ? '#0a2416' : '#122a1e'));
      }
      for (var x3 = 0; x3 < W; x3++) px(x3, horizon, '#7dff9a');
    })(field.getContext('2d'));
    root.appendChild(field);
    var QUEST_TOP = 36, QUEST_H = 104, FOE_TOP = 152, PARTY_TOP = 396, FOE_GAP = 8;
    var foeHolder = el('div', 'foe-holder'); foeHolder.style.cssText = 'position:absolute;left:96px;top:' + FOE_TOP + 'px'; root.appendChild(foeHolder);
    var heroes = el('div'); heroes.style.cssText = 'position:absolute;right:36px;top:198px;display:flex;gap:10px;align-items:flex-end'; root.appendChild(heroes);
    var quest = G.win(12, QUEST_TOP, 500, QUEST_H); quest.classList.add('battle-quest');
    quest.innerHTML = '<div class="h1"></div><div class="quiet"></div><div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap"></div><div class="aff"></div><div class="st"></div>';
    var gold = G.win(1012, QUEST_TOP, 128); gold.innerHTML = '<span class="gold"></span> G'; gold.firstChild.textContent = G.state.treasury.gold;
    var od = G.win(860, QUEST_TOP, 140); od.innerHTML = '<div class="quiet"></div><div class="bar od"><b></b></div>';
    function drawOd(v) { od.children[0].textContent = t('odMeter', { n: v || 0 }); od.querySelector('b').style.width = (v || 0) + '%'; }
    drawOd(G.state.overdrive || 0);
    var hud = G.win(524, QUEST_TOP, 324, QUEST_H, 'scroll'); hud.classList.add('battle-hud');
    hud.innerHTML = '<div class="label"></div><div class="combo"></div><div class="tel quiet"></div>';
    hud.children[0].textContent = t('telegraph');
    var banner = G.win(0, 148, null, null); banner.style.cssText += ';left:50%;transform:translateX(-50%);font-size:24px;opacity:0;transition:opacity .25s;white-space:nowrap';
    banner.classList.add('battle-banner');
    var party = G.win(12, PARTY_TOP, 660, 176); party.classList.add('battle-party');
    var log = G.win(684, PARTY_TOP, 456, 176); log.classList.add('battle-log');
    log.setAttribute('aria-live', 'polite');
    var result = null;
    var hint = el('div', 'battle-hint', t('keys')); G.stage.appendChild(hint);
    G.cleanup(function () { hint.remove(); });

    var b = null; // the battle on screen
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
      if (result) result.remove();
      result = G.win(0, 156, 560, null, 'scroll');
      result.classList.add('battle-result');
      var win = outcome === 'victory';
      result.appendChild(el('div', 'h2', win ? t('victory') : t('defeat')));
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
    function foeScale(q) {
      var spr = G.foeSprite(q);
      var room = PARTY_TOP - FOE_TOP - FOE_GAP;
      var k = 3;
      while (k > 1 && spr.H * k > room) k--;
      return k;
    }
    function drawQuest(q, hp, maxHp) {
      quest.children[0].textContent = q ? q.name : t('noBattle');
      quest.children[1].textContent = q ? G.type(q.type || q.questType) + ' · ' + G.kind(q.kind) + ' · Lv ' + q.level + ' · ' + t('stage') + ' ' + (q.stage || 0) : '';
      var liveQ = q && G.quest(q.id);
      quest.children[3].innerHTML = ((liveQ && liveQ.affinities) || []).map(function (a) { return '<span class="badge" title="' + (a.text || '') + '">' + a.label + '</span>'; }).join('');
      drawHpBar(hp, maxHp);
      foeHolder.innerHTML = ''; foeEl = null;
      if (q) {
        var live = G.quest(q.id);
        if (live && live.stage != null) q.stage = live.stage;
        foeEl = el('div', 'foe'); foeEl.appendChild(G.foeCanvas(q, foeScale(q))); foeHolder.appendChild(foeEl);
      }
    }
    function drawHpBar(hp, maxHp) {
      var bar = quest.children[2]; bar.innerHTML = '';
      for (var i = 0; i < (maxHp || 0); i++) { var s = el('i'); s.style.cssText = 'width:28px;height:12px;border:3px solid #020806;transition:background .4s;background:' + (i < hp ? '#ff9a70' : '#1a1428'); bar.appendChild(s); }
    }
    // Heroes on the field: one element each, so animations don't rebuild the scene.
    var heroEls = {};
    function drawHeroes(pose) {
      heroes.innerHTML = ''; heroEls = {};
      (b ? b.party : []).forEach(function (id) {
        var c = G.hero(id); if (!c) return;
        var w = el('div', 'hero');
        var cv = G.battleHeroCanvas(c, pose || 'idle', 3); w.appendChild(cv);
        var bubble = el('div', 'bubble'); w.appendChild(bubble);
        w.appendChild(el('div', 'tag', c.name)); heroes.appendChild(w);
        heroEls[id] = { w: w, cv: cv, bubble: bubble, c: c };
      });
    }
    function setPose(id, pose) { var h = heroEls[id]; if (!h) return; var cv = G.battleHeroCanvas(h.c, pose, 3); h.w.replaceChild(cv, h.cv); h.cv = cv; }
    function heroXY(id) { var h = heroEls[id]; if (!h) return [900, 260]; var r = h.w.getBoundingClientRect(), rr = root.getBoundingClientRect(), k = rr.width / 1152; return [(r.left - rr.left) / k + 20, (r.top - rr.top) / k + 10]; }
    function foeXY() { return [210 + Math.random() * 60, 230 + Math.random() * 60]; }
    function think(id, on, ask) { var h = heroEls[id]; if (!h) return; h.w.classList.toggle('thinking', !!on); h.w.classList.toggle('asking', !!ask); h.bubble.textContent = ask ? '?' : '…'; }

    // Party panel: HP (tries left) and MP (turns left) for every hero.
    var rows = {};
    function vit(id) { b.vit = b.vit || {}; return b.vit[id] = b.vit[id] || { hp: VIT_HP, mp: b.maxTurns || 20 }; }
    function drawParty() {
      party.innerHTML = ''; rows = {};
      var raw = b ? b.party : G.state.party.slice(0, 4);
      var list = raw.map(function (x) { return typeof x === 'string' ? G.hero(x) : x; }).filter(Boolean);
      party.classList.toggle('compact', list.length >= 3);
      list.forEach(function (c) {
        var row = el('div', 'hero-row');
        row.appendChild(G.portraitCanvas(c));
        var n = el('div', 'who'); n.innerHTML = '<div class="h1"></div><div class="quiet"></div><div class="st"></div>';
        n.children[0].textContent = c.name; n.children[1].textContent = G.title(c.title) + ' · ' + t('level') + ' ' + c.level;
        (c.status || []).forEach(function (st) { n.children[2].appendChild(el('span', 'badge', t(st) || st)); });
        row.appendChild(n);
        var vitals = el('div', 'vitals');
        var hp = el('div'); hp.innerHTML = '<div class="quiet"></div><div class="bar hp"><b></b></div>'; vitals.appendChild(hp);
        var mp = el('div'); mp.innerHTML = '<div class="quiet"></div><div class="bar"><b></b></div>'; vitals.appendChild(mp);
        row.appendChild(vitals);
        party.appendChild(row); rows[c.id] = { hp: hp, mp: mp, row: row };
        drawVitals(c.id);
      });
    }
    function drawVitals(id) {
      var r = rows[id]; if (!r) return;
      var v = b ? vit(id) : { hp: VIT_HP, mp: 20 }, max = b ? (b.maxTurns || 20) : 20;
      r.hp.children[0].textContent = t('hp') + ' ' + v.hp + '/' + VIT_HP; r.hp.querySelector('b').style.width = (100 * v.hp / VIT_HP) + '%';
      r.mp.children[0].textContent = t('mp') + ' ' + v.mp + '/' + max; r.mp.querySelector('b').style.width = (100 * v.mp / max) + '%';
    }
    function hurtHero(id, live) {
      var v = vit(id); v.hp = Math.max(0, v.hp - 1); drawVitals(id);
      if (live) { var xy = heroXY(id); pop(Juice.popupDamage(1), 'hurt', xy[0], xy[1]); anim(heroEls[id] && heroEls[id].w, 'knock', 450); anim(heroEls[id] && heroEls[id].w, 'hitflash', 180); anim(rows[id] && rows[id].row, 'blink', 600); sfx('slash'); }
    }
    drawQuest(null, 0, 0); drawParty();

    var off = G.onEvent(function (e) {
      var live = !e.replay;
      if (e.type === 'battle_start') {
        b = { id: e.battle, q: e.quest, party: e.party, hp: e.quest.hp, maxHp: e.quest.maxHp, copies: {}, vit: {} };
        G.refresh().then(function () { drawParty(); drawHeroes(); });
        drawQuest(e.quest, e.quest.hp, e.quest.maxHp); drawHeroes(); if (live) { flash(t('appears', { name: e.quest.name })); anim(foeEl, 'enter', 700); }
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
        hud.children[1].innerHTML = '<span class="badge combo">⚡ ' + comboLabel + '</span>';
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
        if (e.hero && b.party.indexOf(e.hero) < 0) { b.party.push(e.hero); drawHeroes(); drawParty(); }
        if (live) { anim(foeEl, 'rally', 1200); flash(t('rally', { name: b.q.name })); }
        say(t('rally', { name: b.q.name }), 'label');
      } else if (e.type === 'verdict') {
        var dmg = b.hp - e.hp; b.hp = e.hp; drawHpBar(e.hp, e.maxHp);
        if (live) { if (dmg > 0) { pop(Juice.popupDamage(dmg), dmg >= 2 ? 'crit' : 'dmg', 280, 210); anim(foeEl, 'hurt', 600); anim(foeEl, 'hitflash', 180); sfx(dmg >= 2 ? 'crit' : 'slash'); } else if (e.outcome !== 'victory') pop(t('miss'), 'miss'); }
        say(t('judgedBy', { who: e.judgedBy, outcome: t('outcomes.' + e.outcome) || e.outcome }), e.outcome === 'victory' ? 'gold' : '');
        b.party.forEach(function (id) { think(id, false); });
        if (e.outcome === 'victory') { drawHeroes('victory'); if (live) { sfx('victory'); flash(t('victory')); anim(foeEl, 'defeat', 1600); setTimeout(function () { if (foeEl) foeEl.style.opacity = 0; }, motion() ? pace(1500) : 0); } else if (foeEl) foeEl.style.opacity = 0; }
        else if (live && (e.outcome === 'defeat' || e.outcome === 'critical')) { sfx('defeat'); flash(t('defeat')); }
      } else if (e.type === 'battle_end') {
        b.party.forEach(function (id) { think(id, false); });
        Object.keys(e.xp || {}).forEach(function (id) { var c = G.hero(id); if (c && e.xp[id]) say(t('xpGain', { name: c.name, n: e.xp[id] }), 'gold'); });
        (e.promotions || []).forEach(function (id) { var c = G.hero(id); flash(t('promoted', { who: c ? c.name : id })); });
        G.refresh().then(function () {
          var last = (G.state.battles || []).filter(function (x) { return !b || x.quest === (b.q && b.q.id); }).slice(-1)[0];
          showResult(e.outcome, e.xp || (last && last.xp) || {}, last && last.costGold);
          gold.firstChild.textContent = G.state.treasury.gold;
        });
        if (live && e.review === 'pending') setTimeout(function () { if (G.current() === 'battle') G.go('vault'); }, pace(4200));
      } else if (e.type === 'say' && /✖/.test(e.text || '')) {
        say(e.text, 'quiet');
        var m = /^\s*✖/.test(e.text) && b.last; if (m) hurtHero(m, live);
      } else if (e.type === 'say' && /Treasure Vault|thrown away|Not a git|📖|🤝/.test(e.text || '')) {
        say(e.text, 'quiet');
      }
      if (e.type === 'turn') b.last = e.hero;
    }, true);
    G.cleanup(off);
    // (registered with replay: the latest battle is redrawn when you walk in mid-fight)
    G.onKey(function (e) { if (e.key === 'v' || e.key === 'V') { G.go('vault'); return true; } return false; });
  };

  var cpEl = null;
  G.closeCheckpoint = function () { if (cpEl) { cpEl.remove(); cpEl = null; } };
  G.showCheckpoint = function (cp) {
    if (!cp) return;
    G.closeCheckpoint();
    var shade = G.el('div'); shade.style.cssText = 'position:absolute;inset:0;background:rgba(2,8,6,.55);z-index:40';
    var w = G.el('div', 'win'); w.style.cssText = 'left:216px;top:80px;width:720px;z-index:41';
    w.appendChild(G.el('div', 'h1 gold', G.t('saveCommands')));
    w.appendChild(G.el('div', 'quiet', 'Save ' + (cp.sha || '') + ' · ' + (cp.commands || []).join(', ')));
    var items = [];
    (cp.commands || ['continue']).forEach(function (cmd) {
      var label = { continue: G.t('continueTurn'), 'tag-in': G.t('tagIn'), guard: G.t('guard'), phoenix: G.t('phoenix'), libra: G.t('libra'), esuna: G.t('esuna') }[cmd] || cmd;
      items.push({ label: label, action: function () {
        var extra = { id: cp.id, decision: cmd };
        if (cmd === 'tag-in' && cp.bench && cp.bench[0]) extra.to = cp.bench[0].id;
        if (cmd === 'guard') extra.files = cp.lockable || [];
        G.cmd('checkpoint', extra).then(function (r) { G.toast(r.message); G.closeCheckpoint(); });
      } });
    });
    G.menu(w, items, { small: true });
    cpEl = G.el('div'); cpEl.appendChild(shade); cpEl.appendChild(w); G.stage.appendChild(cpEl);
  };
})();
