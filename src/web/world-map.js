// 16-bit overworld: pan and zoom a growing pixel map, then pick a territory.
// Loaded after scenes.js; registers G.scenes.worldmap and a top-nav shortcut.
(function () {
  var BIOME = {
    town: ['#1c2c68', '#2a3c9c', '#c8a45c', '#f2c96b'],
    meadow: ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'],
    forest: ['#1a3a18', '#2c5020', '#4c8038', '#80b060'],
    marsh: ['#1a3a38', '#245858', '#3a7870', '#80b0a0'],
    stronghold: ['#4a2a18', '#6c4028', '#a07848', '#c8a070'],
    crags: ['#3a3450', '#6a6488', '#a8b4c8', '#e0e8f0'],
    quarry: ['#3a3450', '#6c7890', '#a8b4c8', '#e0e8f0'],
    catacombs: ['#1a1428', '#2a1e44', '#5a38a0', '#9a68e0'],
    vault: ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'],
    caldera: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
    frontier: ['#2a1e44', '#2458a8', '#9a68e0', '#90d0ff'],
  };
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  function painter(ctx) {
    var px = function (x, y, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); };
    var dith = function (x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; };
    return { px: px, dith: dith };
  }

  function visibleNode(t) { return t && (t.unlocked || t.fog); }

  function biomeAt(map, x, y) {
    var best = null, bestD = 1e9;
    map.territories.forEach(function (t) {
      if (!visibleNode(t)) return;
      var dx = x - t.x, dy = y - t.y, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = t; }
    });
    return { node: best, dist: Math.sqrt(bestD) };
  }

  function drawCloud(ctx, x, y, tick, scale) {
    var ox = ((tick / 6) | 0) % 8;
    var s = Math.max(2, Math.round(2.4 * scale));
    var blobs = [[-10, -2, 8, 4], [-4, -6, 10, 5], [4, -3, 9, 4], [-7, 1, 12, 4], [2, 2, 8, 3]];
    blobs.forEach(function (b, i) {
      ctx.fillStyle = i % 2 ? '#e0e8f0' : '#c5d0dc';
      ctx.fillRect(x + (b[0] + (ox % 3) - 1) * s / 2, y + b[1] * s / 2, b[2] * s / 2, b[3] * s / 2);
      ctx.fillStyle = '#6c7890';
      ctx.fillRect(x + (b[0] + (ox % 3) - 1) * s / 2, y + (b[1] + b[3] - 1) * s / 2, b[2] * s / 2, Math.max(1, s / 2));
    });
  }

  function drawRoad(ctx, a, b, scale) {
    var steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    var dot = Math.max(1, Math.round(scale));
    for (var i = 0; i <= steps; i += 4) {
      var x = Math.round(a.x + (b.x - a.x) * i / steps);
      var y = Math.round(a.y + (b.y - a.y) * i / steps);
      ctx.fillStyle = '#c8a070';
      ctx.fillRect(x, y, dot + 1, dot);
      ctx.fillStyle = '#ffe090';
      ctx.fillRect(x, y, dot, 1);
    }
  }

  function drawTownMark(ctx, x, y, scale) {
    var s = Math.max(2, Math.round(2 * scale));
    ctx.fillStyle = '#1c2c68'; ctx.fillRect(x - 3 * s, y - 2 * s, 6 * s, 4 * s);
    ctx.fillStyle = '#e8dcc4'; ctx.fillRect(x - 3 * s, y - 2 * s, 6 * s, s);
    ctx.fillStyle = '#f2c96b'; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
    ctx.fillStyle = '#ffe090'; ctx.fillRect(x - 1, y - 3 * s, 2, s);
  }

  function blitGuardian(ctx, spr, x, y, scale) {
    var target = Math.max(22, Math.round(28 * Math.max(scale, 0.85)));
    var step = Math.max(1, Math.round(spr.H / target));
    var dw = Math.ceil(spr.W / step), dh = Math.ceil(spr.H / step);
    var ox = Math.round(x - dw / 2), oy = Math.round(y - dh);
    for (var yy = 0; yy < spr.H; yy += step) for (var xx = 0; xx < spr.W; xx += step) {
      var col = spr.grid[yy] && spr.grid[yy][xx]; if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + Math.floor(xx / step), oy + Math.floor(yy / step), 1, 1);
    }
  }

  function paintMap(ctx, map, cam, tick, sprites) {
    var p = painter(ctx);
    var W = ctx.canvas.width, H = ctx.canvas.height;
    var scale = cam.zoom;
    ctx.fillStyle = '#0a1148';
    ctx.fillRect(0, 0, W, H);
    for (var sy = 0; sy < H; sy++) for (var sx = 0; sx < W; sx++) {
      var wx = cam.x + sx / scale, wy = cam.y + sy / scale;
      var hit = biomeAt(map, wx, wy);
      var t = hit.node;
      var reach = 52 + (t && t.level ? t.level * 1.6 : 0);
      if (!t || hit.dist > reach + 18) {
        ctx.fillStyle = p.dith(sx, sy, 0.35) ? '#142070' : '#0a1148';
        ctx.fillRect(sx, sy, 1, 1);
        continue;
      }
      var pal = BIOME[t.biome] || BIOME.meadow;
      var edge = hit.dist / reach;
      var c = pal[1];
      if (edge < 0.45) c = pal[2];
      else if (edge > 0.82) c = pal[0];
      if (p.dith(Math.floor(wx), Math.floor(wy), 0.22 + edge * 0.2)) c = pal[edge < 0.5 ? 2 : 1];
      if (t.fog && !t.unlocked) c = p.dith(sx, sy, 0.5) ? '#3a3450' : '#1a1428';
      ctx.fillStyle = c;
      ctx.fillRect(sx, sy, 1, 1);
    }
    function toScreen(pt) { return { x: Math.round((pt.x - cam.x) * scale), y: Math.round((pt.y - cam.y) * scale) }; }
    var drawn = {};
    map.territories.forEach(function (t) {
      (t.connectedTo || []).forEach(function (id) {
        var key = [t.id, id].sort().join('|');
        if (drawn[key]) return;
        drawn[key] = 1;
        var o = map.territories.filter(function (x) { return x.id === id; })[0];
        if (!o || !visibleNode(t) || !visibleNode(o)) return;
        drawRoad(ctx, toScreen(t), toScreen(o), scale);
      });
    });
    map.territories.forEach(function (t) {
      var s = toScreen(t);
      if (s.x < -30 || s.y < -30 || s.x > W + 30 || s.y > H + 30) return;
      if (t.fog && !t.unlocked) { drawCloud(ctx, s.x, s.y, tick, scale); return; }
      if (!t.unlocked) return;
      if (t.id === 'guild-town') { drawTownMark(ctx, s.x, s.y, scale); return; }
      var spr = sprites[t.id];
      if (spr) blitGuardian(ctx, spr, s.x, s.y + 2, scale);
      else { ctx.fillStyle = '#ffe090'; ctx.fillRect(s.x - 2, s.y - 2, 4, 4); }
      ctx.fillStyle = '#08081c';
      ctx.fillRect(s.x - 7, s.y + 3, 14, 7);
      ctx.fillStyle = '#ffe090';
      ctx.font = '6px monospace';
      ctx.fillText('L' + t.level, s.x - 5, s.y + 9);
      if (t.cleared) { ctx.fillStyle = '#fff6d0'; ctx.fillRect(s.x + 8, s.y - 16, 3, 3); }
    });
    var here = map.territories.filter(function (t) { return t.id === map.current; })[0];
    if (here) {
      var m = toScreen(here);
      var bob = (tick % 20 < 10) ? 0 : 1;
      ctx.fillStyle = '#ffe090';
      ctx.fillRect(m.x - 1, m.y - 22 - bob, 3, 5);
      ctx.fillStyle = '#fff6d0';
      ctx.fillRect(m.x, m.y - 23 - bob, 1, 2);
    }
  }

  function fitCamera(map, cv) {
    var nodes = map.territories.filter(visibleNode);
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y);
    });
    var pad = 56;
    var zoom = Math.min(cv.width / (maxX - minX + pad * 2), cv.height / (maxY - minY + pad * 2));
    zoom = Math.max(0.32, Math.min(1.8, zoom));
    return {
      zoom: zoom,
      x: (minX + maxX) / 2 - cv.width / (2 * zoom),
      y: (minY + maxY) / 2 - cv.height / (2 * zoom),
    };
  }

  function territoryName(t) {
    var key = 'territories.' + t.id;
    var named = G.t(key);
    if (named && named !== key) return named;
    if (t.custom) return t.name;
    return t.name;
  }

  function biomeName(b) {
    var key = 'biomes.' + b;
    var named = G.t(key);
    return (named && named !== key) ? named : b;
  }

  function spriteFor(t) {
    if (!t || !t.guardianKind || t.id === 'guild-town') return null;
    var kind = t.guardianKind;
    if (kind.indexOf('custom:') === 0) {
      var id = kind.slice(7);
      var pack = G.state && G.state.customArt && G.state.customArt.enemies && G.state.customArt.enemies[id];
      if (pack && pack.stages) return pack.stages[t.cleared ? 0 : 1] || pack.stages[0];
    }
    if (kind.indexOf('custom:') === 0 || kind.indexOf('forged:') === 0 || !/^(slime|goblin|orc|golem|wyvern|lich|mimic|dragon)$/.test(kind)) kind = 'dragon';
    try { return foe2({ kind: kind, stage: t.cleared ? 0 : 1, biome: 'ui', seed: t.id }); } catch (e) { return null; }
  }

  function openWorldMap(params) {
    params = params || {};
    var from = params.from || 'town';
    G.api('/api/world-map').then(function (map) {
      if (G.current() !== 'worldmap') return; // the player already walked on
      if (!map || !map.territories) { G.toast(G.t('mapLoadFail'), true); G.go(from); return; }
      paintScene(map, from, params);
    }).catch(function () { G.toast(G.t('mapLoadFail'), true); G.go(from); });
  }

  function paintScene(map, from, params) {
    var t = G.t, el = G.el;
    var head = G.win(12, 8, 780);
    head.innerHTML = '<span class="h1"></span> <span class="quiet"></span>';
    head.children[0].textContent = t('worldMap');
    head.children[1].textContent = '· ' + t('mapKeys');

    var wrap = el('div');
    wrap.style.cssText = 'position:absolute;left:12px;top:68px;width:780px;height:460px;overflow:hidden;border:3px solid #e8dcc4;border-radius:3px;box-shadow:0 0 0 2px #c8a45c, 0 0 0 5px #090d1a;background:#0a1026';
    G.sceneEl.appendChild(wrap);
    var cv = el('canvas', 'px');
    cv.width = 384; cv.height = 226;
    cv.style.cssText = 'width:780px;height:458px;display:block;cursor:grab';
    cv.setAttribute('aria-label', t('worldMap'));
    wrap.appendChild(cv);
    var ctx = cv.getContext('2d');

    var detail = G.win(804, 8, 336, 520, 'scroll world-detail');
    var foot = G.win(12, 538, 1128);
    var cam = fitCamera(map, cv);
    var selected = map.territories.filter(function (x) { return x.id === (params.id || map.current); })[0] || map.territories[0];
    var sprites = {};
    map.territories.forEach(function (n) { sprites[n.id] = spriteFor(n); });
    var tick = 0, dragging = false, lx = 0, ly = 0;

    function focus(node) {
      cam.x = node.x - cv.width / (2 * cam.zoom);
      cam.y = node.y - cv.height / (2 * cam.zoom);
    }

    function draw() { paintMap(ctx, map, cam, tick++, sprites); }
    draw();
    var timer = setInterval(draw, G.reduceMotion() ? 800 : 120);
    G.cleanup(function () { clearInterval(timer); });

    function fillDetail(node) {
      selected = node;
      detail.innerHTML = '';
      detail.appendChild(el('div', 'h1 gold', territoryName(node)));
      detail.appendChild(el('div', 'label', t('level') + ' ' + node.level));
      detail.appendChild(el('div', '', t('mapBiome') + ': ' + biomeName(node.biome)));
      var guard = node.guardianKind ? (G.kind(node.guardianKind.indexOf(':') >= 0 ? 'dragon' : node.guardianKind) || node.guardianName) : t('mapNoGuardian');
      if (node.custom && node.guardianName) guard = node.guardianName;
      detail.appendChild(el('div', '', t('mapGuardian') + ': ' + guard));
      detail.appendChild(el('div', '', t('mapQuests') + ': ' + node.questsCleared + '/' + node.questsTotal));
      detail.appendChild(el('div', node.cleared ? 'gold' : 'quiet', node.cleared ? t('mapCleared') : node.unlocked ? t('mapExplored') : t('mapFogged')));
      if (node.unlocked && sprites[node.id]) {
        var pic = G.paint(el('canvas', 'px'), sprites[node.id], 2, false);
        pic.style.margin = '8px 0';
        detail.appendChild(pic);
      }
      var items = [];
      if (node.unlocked) {
        items.push({ label: t('mapVenture'), action: function () { venture(node); } });
        items.push({ label: t('mapSetMarker'), action: function () {
          G.api('/api/world-map/select', { id: node.id }).then(function (next) {
            map = next; G.toast(t('mapMarkerSet', { name: territoryName(node) })); fillDetail(node); draw();
          });
        } });
      }
      if (G.state.practice) items.push({ label: t('mapExpand'), action: function () {
        G.api('/api/world-map/expand', { frontier: true }).then(function (next) {
          map = next; map.territories.forEach(function (n) { sprites[n.id] = spriteFor(n); });
          cam = fitCamera(map, cv);
          G.toast(t('mapExpanded')); fillDetail(selected); draw();
        });
      } });
      items.push({ label: t('back'), action: function () { G.go(from); } });
      G.menu(detail, items, { small: true });
    }

    function venture(node) {
      G.api('/api/world-map/select', { id: node.id }).then(function () {
        var q = node.questHook && G.quest(node.questHook);
        if (q && G.isOpen(q)) G.go(q.questions && q.questions.length ? 'counter' : 'warroom', { id: q.id });
        else if (q) G.go('board');
        else G.go('counter');
      });
    }

    function hit(ev) {
      var r = cv.getBoundingClientRect();
      var sx = (ev.clientX - r.left) / r.width * cv.width;
      var sy = (ev.clientY - r.top) / r.height * cv.height;
      var wx = cam.x + sx / cam.zoom, wy = cam.y + sy / cam.zoom;
      var best = null, bestD = 18;
      map.territories.forEach(function (n) {
        if (!n.unlocked && !n.fog) return;
        var d = Math.hypot(n.x - wx, n.y - wy);
        if (d < bestD) { bestD = d; best = n; }
      });
      return best;
    }

    cv.addEventListener('mousedown', function (e) { dragging = true; lx = e.clientX; ly = e.clientY; cv.style.cursor = 'grabbing'; });
    function drop() { dragging = false; cv.style.cursor = 'grab'; }
    addEventListener('mouseup', drop);
    G.cleanup(function () { removeEventListener('mouseup', drop); });
    cv.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      cam.x -= (e.clientX - lx) / 3 / cam.zoom;
      cam.y -= (e.clientY - ly) / 3 / cam.zoom;
      lx = e.clientX; ly = e.clientY; draw();
    });
    cv.addEventListener('click', function (e) {
      var n = hit(e); if (!n) return;
      if (!n.unlocked) { G.toast(t('mapFogged')); return; }
      fillDetail(n); focus(n); draw();
    });
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.zoom = Math.max(0.32, Math.min(2.4, cam.zoom + (e.deltaY < 0 ? 0.15 : -0.15)));
      draw();
    }, { passive: false });

    fillDetail(selected);
    G.menu(foot, [
      { label: t('mapZoomIn'), action: function () { cam.zoom = Math.min(2.4, cam.zoom + 0.2); draw(); } },
      { label: t('mapZoomOut'), action: function () { cam.zoom = Math.max(0.32, cam.zoom - 0.2); draw(); } },
      { label: t('worldMap'), action: function () { cam = fitCamera(map, cv); draw(); } },
      { label: t('toTown'), action: function () { G.go('town'); } },
    ], { row: true, small: true });

    G.onKey(function (e) {
      var step = 12 / cam.zoom;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { cam.x -= step; draw(); return true; }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { cam.x += step; draw(); return true; }
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { cam.y -= step; draw(); return true; }
      if (e.key === 'ArrowDown') { cam.y += step; draw(); return true; }
      if (e.key === '+' || e.key === '=') { cam.zoom = Math.min(2.4, cam.zoom + 0.2); draw(); return true; }
      if (e.key === '-' || e.key === '_') { cam.zoom = Math.max(0.32, cam.zoom - 0.2); draw(); return true; }
      if (e.key === 'Enter' || e.key === 'z' || e.key === 'Z') { if (selected && selected.unlocked) venture(selected); return true; }
      return false;
    });

    if (map.pendingUnlocks && map.pendingUnlocks.length) {
      var u = map.pendingUnlocks[map.pendingUnlocks.length - 1];
      showBanner(t('mapUnlockBanner', { n: u.level, name: territoryName(u) }));
      G.api('/api/world-map/expand', { ack: true }).then(function (next) { map.pendingUnlocks = next.pendingUnlocks || []; });
    }
  }

  function showBanner(text) {
    var b = G.el('div', 'win map-banner', text);
    b.setAttribute('role', 'status');
    G.sceneEl.appendChild(b);
    G.playSfx('confirm');
    setTimeout(function () { if (b.parentNode) b.remove(); }, 4200);
  }

  function addNav() {
    if (!G.state || G.current() === 'title') return;
    var bar = document.getElementById('kbar');
    if (!bar) return;
    var b = document.getElementById('mapnav');
    if (!b) {
      b = G.el('button', G.current() === 'worldmap' ? 'sel' : '', G.t('worldMap'));
      b.id = 'mapnav'; b.type = 'button';
      b.addEventListener('click', function () { G.playSfx('confirm'); G.go('worldmap', { from: G.current() }); });
    }
    var trophy = [...bar.children].filter(function (n) { return n.textContent === G.t('trophyHall'); })[0];
    if (trophy) bar.insertBefore(b, trophy);
    else bar.appendChild(b);
  }

  G.scenes.worldmap = openWorldMap;

  var draw = G.drawKnowledge;
  G.drawKnowledge = function () {
    draw();
    addNav();
  };

  var origGo = G.go;
  G.go = function (name, params) {
    var old = document.getElementById('mapnav'); if (old) old.remove();
    return origGo(name, params).then(function () { addNav(); setTimeout(addNav, 0); });
  };

  addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if ((e.key === 'm' || e.key === 'M') && G.current() && G.current() !== 'title' && G.current() !== 'worldmap' && G.current() !== 'battle') {
      G.go('worldmap', { from: G.current() });
    }
  });
})();
