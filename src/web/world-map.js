// 16-bit overworld: pan and zoom a growing pixel map, then pick a territory.
// Loaded after scenes.js; registers G.scenes.worldmap and a top-nav shortcut.
(function () {
  var BIOME = {
    town: ['#163853', '#286671', '#659473', '#b7cd75'],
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
    var k = Math.max(1, Math.min(2, Math.round(scale)));
    var drift = Math.round(3 * Math.sin(tick / 11 + y));
    ctx.save(); ctx.translate(x + drift, y); ctx.scale(k, k);
    // Each puff has a lit rim and a cool shadow underneath.
    [[7, 0, 5], [-9, 1, 4], [-4, 0, 6], [2, -2, 6], [0, 3, 4]].forEach(function (b) {
      for (var i = -b[2]; i <= b[2]; i++) {
        var half = Math.round(Math.sqrt(b[2] * b[2] - i * i));
        ctx.fillStyle = i < -b[2] + 2 ? '#ffede2' : i < 0 ? '#b4cce5' : i < 3 ? '#8790bd' : '#625983';
        ctx.fillRect(b[0] - half, b[1] + i, half * 2 + 1, 1);
      }
    });
    ctx.fillStyle = '#a8bad3'; ctx.fillRect(-14, 5, 10, 1); ctx.fillRect(4, 3, 13, 1);
    ctx.restore();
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

  // Rows of turrets share a single foundation. The pennant follows the wind.
  function drawTownMark(ctx, x, y, scale, tick) {
    var k = Math.max(1, Math.min(2, Math.round(scale)));
    ctx.save(); ctx.translate(x, y + 3); ctx.scale(k, k);
    function block(u, v, w, h, color) { ctx.fillStyle = color; ctx.fillRect(u, v, w, h); }
    block(-10, -2, 21, 4, '#182038');
    block(-9, -8, 19, 8, '#655583');
    block(-8, -7, 16, 6, '#ad92a1');
    [-7, 7, 0].forEach(function (tower) {
      var top = tower ? -10 : -14;
      block(tower - 2, top, 5, -top, '#453966');
      block(tower - 2, top, 3, -top, '#c9adac');
      block(tower - 2, top, 1, -top, '#ffdfa3');
      block(tower, top + 1, 1, 3, '#ffdf66');
      for (var i = 0; i <= 3; i++) {
        block(tower - i, top - 7 + i * 2, i * 2 + 1, 2, '#1a214f');
        block(tower - i, top - 7 + i * 2, 1 + i, 1, '#5997cf');
      }
      block(tower, top - 8, 1, 1, '#ffe090');
    });
    block(-2, -4, 5, 5, '#1a1328');
    block(-1, -5, 3, 2, '#1a1328');
    block(-1, -3, 3, 4, '#da7637');
    block(0, -25, 1, 4, '#ffe090');
    block(1, -25, 3, 3, '#bd2449');
    block(3, -25 + Math.round(Math.sin(tick / 3)), 3, 2, '#ff6a50');
    ctx.restore();
  }

  // Keep details in world coordinates so they stay put as the camera pans.
  function landmarks(ctx, t, point, zoom) {
    if (!t.unlocked) return;
    var p = BIOME[t.biome] || BIOME.meadow;
    var trees = ['forest', 'meadow', 'town', 'marsh'].includes(t.biome);
    for (var i = 0; i < 32; i++) {
      var a = 2.4 * i + t.level, d = 24 + (i * 19 % 26);
      var x = Math.round(point.x + Math.cos(a) * d * zoom);
      var y = Math.round(point.y + Math.sin(a) * d * zoom);
      if (x < -10 || y < -10 || x > ctx.canvas.width + 10 || y > ctx.canvas.height + 20) continue;
      var k = Math.max(1, Math.round(zoom * (i % 5 ? 0.9 : 1.3)));
      ctx.fillStyle = p[0]; ctx.fillRect(x - 2 * k, y, 6 * k, k);
      if (i % 3 && t.biome !== 'forest') {
        ctx.fillStyle = p[3]; ctx.fillRect(x, y - k, k, k);
        continue;
      }
      for (var j = 0; j < 6; j++) {
        var offset = (trees ? [0, 1, 2, 1, 2, 3][j] : j) * k;
        ctx.fillStyle = trees ? '#18333a' : p[0];
        ctx.fillRect(x - offset, y - (6 - j) * k, offset * 2 + k, k);
        ctx.fillStyle = trees ? (j < 2 ? '#a5d078' : '#38734b') : (j < 2 ? p[3] : p[1]);
        ctx.fillRect(x - offset, y - (6 - j) * k, offset + k, k);
      }
    }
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

  function paintTerrain(ctx, map, cam, waves) {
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
      // Broken headlands, pale foamy surf, turquoise shallows and deep water.
      var r = hit.dist - reach + 4 * Math.sin(wx / 8) * Math.sin(wy / 6) + 2 * Math.sin((wx - wy) / 3);
      if (!t || r > 4) {
        var sea = Math.sin(wy * 0.75 + Math.sin(wx / 7)) + Math.cos((wx + wy) / 15);
        ctx.fillStyle = r < 6 ? '#b8e5cf' : r < 10 ? '#409aac' : r < 16 ? '#256790'
          : sea > 1.2 ? '#264986' : sea > 0 ? '#18376c' : '#112859';
        if (r > 13 && (Math.floor(wx) * 17 + Math.floor(wy) * 23) % 439 === 0) waves.push([sx, sy]);
        ctx.fillRect(sx, sy, 1, 1);
        continue;
      }
      var pal = BIOME[t.biome] || BIOME.meadow;
      var hills = Math.sin(wx / 7 + wy / 9) + Math.cos(wy / 4 - wx / 10);
      var edge = (hit.dist + hills * 5) / reach;
      var c = pal[1];
      if (edge < 0.45) c = pal[2];
      else if (edge > 0.82) c = pal[0];
      if (p.dith(Math.floor(wx), Math.floor(wy), 0.22 + edge * 0.2)) c = pal[edge < 0.5 ? 2 : 1];
      if (r > 1) c = '#ab8962';
      if (t.fog && !t.unlocked) {
        var mist = Math.sin(wy * 0.32 + Math.sin(wx / 12)) + Math.cos(wy / 7 + wx / 19);
        c = mist > 1.3 ? '#544674' : mist > 0 ? '#3c335e' : mist < -1.4 ? '#221b3e' : '#302747';
      }
      ctx.fillStyle = c;
      ctx.fillRect(sx, sy, 1, 1);
    }
    function toScreen(pt) { return { x: Math.round((pt.x - cam.x) * scale), y: Math.round((pt.y - cam.y) * scale) }; }
    map.territories.forEach(function (t) { landmarks(ctx, t, toScreen(t), scale); });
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
  }

  function paintMap(ctx, map, cam, tick, sprites, cache) {
    if (cache.map !== map || cache.x !== cam.x || cache.y !== cam.y || cache.zoom !== cam.zoom) {
      cache.waves = [];
      paintTerrain(cache.cv.getContext('2d'), map, cam, cache.waves);
      cache.map = map; cache.x = cam.x; cache.y = cam.y; cache.zoom = cam.zoom;
    }
    ctx.drawImage(cache.cv, 0, 0);
    cache.waves.forEach(function (w, i) {
      var a = Math.sin(tick / 6 + i * 13);
      if (a < 0) return;
      ctx.fillStyle = a > 0.94 ? '#89cfde' : '#3c6fa0';
      ctx.fillRect(w[0] + Math.round(a * 2), w[1], 1 + i % 4, 1);
    });
    var W = ctx.canvas.width, H = ctx.canvas.height, scale = cam.zoom;
    function toScreen(pt) { return { x: Math.round((pt.x - cam.x) * scale), y: Math.round((pt.y - cam.y) * scale) }; }
    map.territories.forEach(function (t) {
      var s = toScreen(t);
      if (s.x < -30 || s.y < -30 || s.x > W + 30 || s.y > H + 30) return;
      if (t.fog && !t.unlocked) { drawCloud(ctx, s.x, s.y, tick, scale); return; }
      if (!t.unlocked) return;
      if (t.id === 'guild-town') { drawTownMark(ctx, s.x, s.y, scale, tick); return; }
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
      var bob = Math.round(1.3 * Math.sin(tick / 3));
      if (here.id === 'guild-town') bob += 25 * Math.max(1, Math.min(2, Math.round(scale))) - 17;
      ctx.fillStyle = '#2a1834';
      ctx.fillRect(m.x - 3, m.y - 25 - bob, 7, 6);
      ctx.fillRect(m.x - 1, m.y - 19 - bob, 3, 3);
      ctx.fillStyle = '#ffe090';
      ctx.fillRect(m.x - 2, m.y - 24 - bob, 5, 4);
      ctx.fillRect(m.x - 1, m.y - 20 - bob, 3, 1);
      ctx.fillRect(m.x, m.y - 19 - bob, 1, 2);
      ctx.fillStyle = '#fff6d0';
      ctx.fillRect(m.x - 1, m.y - 23 - bob, 2, 2);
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

    var cache = { cv: el('canvas') };
    cache.cv.width = cv.width; cache.cv.height = cv.height;
    function draw() { paintMap(ctx, map, cam, tick, sprites, cache); }
    G.animateArt(cv, function (_, seconds) { tick = Math.floor(seconds * 8); draw(); }, 8);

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
        var pic = /^(slime|goblin|orc|golem|wyvern|lich|mimic|dragon)$/.test(node.guardianKind)
          ? G.foeCanvas({ kind: node.guardianKind, id: node.id, stage: node.cleared ? 0 : 1 }, 2)
          : G.paint(el('canvas', 'px'), sprites[node.id], 2, false);
        pic.style.margin = '8px 0';
        detail.appendChild(pic);
      }
      var items = [];
      if (node.unlocked) {
        var next = 'mapVenture';
        if (G.guided()) {
          var quest = node.questHook && G.quest(node.questHook);
          next = !quest ? 'sideGuide.newQuest' : !G.isOpen(quest) ? 'sideGuide.showBoard'
            : quest.questions && quest.questions.length ? 'sideGuide.answers' : 'sideGuide.seePlan';
          detail.appendChild(el('div', 'quiet', t('sideGuide.mapHelp')));
        }
        items.push({ label: t(next), action: function () { venture(node); } });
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

  G.scenes.worldmap = openWorldMap;

  addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if ((e.key === 'm' || e.key === 'M') && G.current() && G.current() !== 'title' && G.current() !== 'worldmap' && G.current() !== 'battle') {
      G.go('worldmap', { from: G.current() });
    }
  });
})();
