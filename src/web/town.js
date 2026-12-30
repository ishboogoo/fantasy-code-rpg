// Guild Town: the handcrafted 960×540 map, scrolled by a 480×270 camera.
// Landmarks, collisions, bridges and NPC posts match town-map.webp.
(function () {
  var W = 960, H = 540, VW = 480, VH = 270, TILE = 16;
  var P = {
    ink: ['#08081c', '#1a1428', '#3a3450', '#6a6488'],
    ember: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
  };

  var buildings = [
    { id: 'gate', x: 145, y: 30, w: 225, h: 105, door: { x: 266, y: 128 }, district: 'boss' },
    { id: 'trophies', x: 545, y: 12, w: 173, h: 128, door: { x: 602, y: 148 }, district: 'trophy' },
    { id: 'tavern', x: 50, y: 125, w: 198, h: 120, door: { x: 195, y: 255 }, district: 'tavern' },
    { id: 'forge', x: 62, y: 305, w: 138, h: 103, door: { x: 198, y: 378 }, district: 'smithy' },
    { id: 'guild', x: 682, y: 128, w: 214, h: 160, door: { x: 748, y: 292 }, district: 'guild' },
    { id: 'library', x: 787, y: 233, w: 50, h: 103, door: { x: 802, y: 343 }, district: 'guild' },
    { id: 'board', x: 690, y: 220, w: 40, h: 50, door: { x: 710, y: 275 }, district: 'guild' },
    { id: 'airship', x: 430, y: 470, w: 120, h: 50, door: { x: 488, y: 495 }, district: 'wharf' },
    { id: 'raids', x: 640, y: 468, w: 44, h: 40, door: { x: 662, y: 488 }, district: 'wharf' },
  ];

  var npcs = [
    { id: 'crier', x: 410, y: 265, sprite: 'npc-crier' },
    { id: 'barkeep', x: 162, y: 262, sprite: 'npc-barkeep' },
    { id: 'smith', x: 216, y: 368, sprite: 'npc-blacksmith' },
    { id: 'captain', x: 442, y: 498, sprite: 'npc-captain' },
    { id: 'archivist', x: 562, y: 152, sprite: 'npc-archivist' },
    { id: 'bard', x: 548, y: 268, sprite: 'npc-bard' },
  ];

  var inspect = [
    { id: 'fountain', x: 478, y: 276, r: 22 },
    { id: 'dummy', x: 876, y: 305, r: 16 },
    { id: 'sign-west', x: 250, y: 268, r: 12 },
    { id: 'sign-south', x: 500, y: 430, r: 12 },
  ];

  var districts = [
    { id: 'boss', x0: 100, y0: 0, x1: 430, y1: 175 },
    { id: 'trophy', x0: 500, y0: 0, x1: 760, y1: 185 },
    { id: 'tavern', x0: 0, y0: 100, x1: 270, y1: 285 },
    { id: 'smithy', x0: 0, y0: 285, x1: 260, y1: 430 },
    { id: 'guild', x0: 660, y0: 110, x1: 960, y1: 340 },
    { id: 'wharf', x0: 250, y0: 430, x1: 750, y1: 540 },
    { id: 'plaza', x0: 300, y0: 160, x1: 660, y1: 350 },
  ];

  var bridges = [
    { x: 278, y: 345, w: 90, h: 110 },
    { x: 625, y: 345, w: 90, h: 110 },
  ];

  var mapImg = typeof Image !== 'undefined' ? new Image() : { complete: false, naturalWidth: 0 };
  if (mapImg.src !== undefined) mapImg.src = '/scenes/town-map.webp';
  // The wizard's tower stands in front of the Guild Hall. It isn't part of the map, so a hero can walk behind it.
  var towerImg = typeof Image !== 'undefined' ? new Image() : { complete: false, naturalWidth: 0 };
  if (towerImg.src !== undefined) towerImg.src = '/sprites/town-library.png';
  var npcImgs = {};
  npcs.forEach(function (n) {
    var img = typeof Image !== 'undefined' ? new Image() : { complete: false, naturalWidth: 0 };
    if (img.src !== undefined) img.src = '/sprites/npcs/' + n.sprite + '.png';
    npcImgs[n.id] = img;
  });

  function onBridge(x, y) {
    for (var i = 0; i < bridges.length; i++) {
      var b = bridges[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }
  function inCanal(x, y) {
    return y >= 355 && y <= 452 && !onBridge(x, y);
  }

  function districtAt(x, y) {
    for (var i = 0; i < districts.length; i++) {
      var d = districts[i];
      if (x >= d.x0 && x <= d.x1 && y >= d.y0 && y <= d.y1) return d.id;
    }
    return 'plaza';
  }

  function solids() {
    var out = [
      { x: 145, y: 30, w: 95, h: 105 },
      { x: 295, y: 30, w: 75, h: 100 },
      { x: 418, y: 185, w: 120, h: 81 },
      { x: 50, y: 125, w: 198, h: 120 },
      { x: 62, y: 305, w: 138, h: 103 },
      { x: 545, y: 12, w: 173, h: 128 },
      { x: 682, y: 128, w: 214, h: 160 },
      { x: 690, y: 220, w: 40, h: 42 },
      { x: 787, y: 300, w: 50, h: 35 },
      { x: 430, y: 470, w: 120, h: 28 },
      { x: 640, y: 468, w: 44, h: 28 },
      { x: 868, y: 292, w: 16, h: 16 },
    ];
    npcs.forEach(function (n) { out.push({ x: n.x - 8, y: n.y - 10, w: 16, h: 10 }); });
    for (var x = 0; x < W; x += 8) {
      if (!onBridge(x + 4, 400)) out.push({ x: x, y: 355, w: 8, h: 97 });
    }
    return out;
  }

  function doors() {
    return buildings.map(function (b) {
      return { id: b.id, x: b.door.x, y: b.door.y, side: 'south', building: b };
    });
  }

  function walkSpec() {
    return { minX: 10, maxX: W - 10, minY: 12, maxY: H - 10, solids: solids(), doors: doors() };
  }

  function camera(x, y) {
    return {
      x: Math.max(0, Math.min(W - VW, Math.round(x - VW / 2))),
      y: Math.max(0, Math.min(H - VH, Math.round(y - VH / 2))),
    };
  }

  // The scene loop sends tick=0 on every draw for reduced motion. Anchor to
  // elapsed time so gestures and splashes run at the same speed on 60/144Hz.
  var clocks = new WeakMap();
  function seconds(view, tick) {
    var now = performance.now();
    if (!tick || !clocks.has(view)) clocks.set(view, now);
    return Math.floor((now - clocks.get(view)) * .015) / 15;
  }

  function paint(view, state) {
    var ctx = view.getContext('2d');
    var cam = camera(state.x, state.y);
    var t = seconds(view, state.tick);
    var street = window.Street;
    var map = mapImg.complete && mapImg.naturalWidth ? street.backdrop(mapImg) : null;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, VW, VH);
    if (map) ctx.drawImage(map, cam.x, cam.y, VW, VH, 0, 0, VW, VH);
    else { ctx.fillStyle = P.ink[0]; ctx.fillRect(0, 0, VW, VH); }
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    if (map) street.paint(ctx, cam, t);

    var draws = [{ y: 335, kind: 'tower' }, { y: 322, kind: 'cat' }, { y: 185, kind: 'crystal' }];
    npcs.forEach(function (n) { draws.push({ y: n.y, kind: 'npc', n: n }); });
    var actors = state.actors || [];
    actors.forEach(function (a) { draws.push({ y: a.y, kind: 'actor', a: a }); });
    draws.sort(function (a, b) { return a.y - b.y; });
    draws.forEach(function (d) {
      if (d.y < cam.y || d.y > cam.y + VH + 110) return;
      if (d.kind === 'tower') {
        if (towerImg.complete && towerImg.naturalWidth) {
          // Soften the tower only if a party member would vanish behind its roof.
          ctx.save();
          if (actors.some(function (a) { return a.x > 783 && a.x < 841 && a.y > 235 && a.y < 335; })) ctx.globalAlpha = .53;
          ctx.drawImage(towerImg, 787, 233);
          ctx.restore();
        }
      } else if (d.kind === 'crystal') {
        // Repaint the crystal tip in front of passers-by on the north path.
        if (map && actors.some(function (a) { return a.x > 463 && a.x < 498 && a.y > 160 && a.y < 185; })) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(480, 158); ctx.lineTo(491, 179); ctx.lineTo(490, 185);
          ctx.lineTo(470, 185); ctx.lineTo(470, 179); ctx.closePath();
          ctx.clip();
          ctx.globalAlpha = .65;
          ctx.drawImage(map, 469, 158, 24, 28, 469, 158, 24, 28);
          ctx.restore();
        }
      } else if (d.kind === 'cat') street.cat(ctx, t, actors);
      else if (d.kind === 'npc') street.person(ctx, npcImgs[d.n.id], d.n, t, state);
      else if (d.kind === 'actor' && d.a.sprite) {
        var spr = d.a.sprite;
        street.shadow(ctx, d.a.x, d.a.y, 8);
        ctx.drawImage(spr, Math.round(d.a.x - spr.width / 2), Math.round(d.a.y - spr.height));
      }
    });
    ctx.restore();
    if (state.marks) buildings.concat(inspect).forEach(function (b) {
      if (!state.marks[b.id]) return;
      var a = MARK_AT[b.id] || { x: b.door.x, y: b.door.y - 60 };
      drawMark(ctx, a.x - cam.x, a.y - cam.y - Math.round(1.5 * Math.sin(t * 3)));
    });
    return cam;
  }

  // Something waits behind this door: a gold "!" over it.
  var MARK_AT = { guild: { x: 767, y: 194 }, board: { x: 705, y: 192 }, library: { x: 812, y: 206 }, dummy: { x: 876, y: 250 } };
  var MARK = ['.kkkkk.', 'kgggggk', 'kghhhgk', 'kghhhgk', 'kgghggk', 'kgghggk', 'kgggggk', 'kgghggk', 'kgggggk', '.kkgkk.', '..kgk..', '...k...'];
  function drawMark(ctx, x, y) {
    MARK.forEach(function (row, yy) {
      for (var xx = 0; xx < row.length; xx++) {
        var c = row[xx]; if (c === '.') continue;
        ctx.fillStyle = c === 'k' ? P.ink[0] : c === 'h' ? P.ember[0] : P.gold[2];
        ctx.fillRect(Math.round(x) - 7 + xx * 2, Math.round(y) + yy * 2, 2, 2);
      }
    });
  }

  function paintMinimap(cv, hero, marks) {
    var ctx = cv.getContext('2d');
    var mw = cv.width, mh = cv.height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = P.ink[0]; ctx.fillRect(0, 0, mw, mh);
    if (mapImg.complete && mapImg.naturalWidth) ctx.drawImage(mapImg, 0, 0, W, H, 0, 0, mw, mh);
    if (towerImg.complete && towerImg.naturalWidth) ctx.drawImage(towerImg, 787 / W * mw, 233 / H * mh, 50 / W * mw, 103 / H * mh);
    buildings.forEach(function (b) {
      var on = marks && marks[b.id];
      ctx.fillStyle = on ? P.ember[2] : P.gold[2];
      ctx.fillRect(Math.round(b.door.x / W * mw) - (on ? 1 : 0), Math.round(b.door.y / H * mh) - (on ? 1 : 0), on ? 4 : 2, on ? 4 : 2);
    });
    ctx.fillStyle = P.ember[2];
    ctx.fillRect(Math.round(hero.x / W * mw) - 1, Math.round(hero.y / H * mh) - 1, 3, 3);
    ctx.fillStyle = P.gold[3];
    ctx.fillRect(Math.round(hero.x / W * mw), Math.round(hero.y / H * mh), 1, 1);
  }

  function hitBuilding(x, y) {
    var best = null;
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 6) {
        // The tower stands in front of the Guild Hall, so a click on the overlap opens the Library.
        if (!best || b.y + b.h > best.y + best.h) best = b;
      }
    }
    return best;
  }
  function nearNpc(x, y, reach) {
    reach = reach || 20;
    var best = null, bestD = reach;
    npcs.forEach(function (n) {
      var d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { bestD = d; best = n; }
    });
    return best;
  }
  function nearInspect(x, y, reach) {
    reach = reach || 18;
    var best = null, bestD = reach;
    inspect.forEach(function (o) {
      var d = Math.hypot(o.x - x, o.y - y);
      if (d < bestD) { bestD = d; best = o; }
    });
    return best;
  }

  window.Town = {
    W: W, H: H, VW: VW, VH: VH, TILE: TILE,
    buildings: buildings, npcs: npcs, inspect: inspect, districts: districts,
    spawn: { x: 478, y: 295 },
    walkSpec: walkSpec, paint: paint, paintMinimap: paintMinimap, camera: camera,
    districtAt: districtAt, hitBuilding: hitBuilding, nearNpc: nearNpc, nearInspect: nearInspect,
    doors: doors, mapImage: mapImg, inCanal: inCanal,
  };
})();
