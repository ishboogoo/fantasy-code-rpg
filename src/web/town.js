// Guild Town: a large scrollable 16-bit JRPG town, 960×540 native pixels
// (60×34 tiles). The viewport is 384×216 and the camera follows the hero.
// Palette ramps match assets/style/style.json. Light comes from the top left.
(function () {
  var W = 960, H = 540, VW = 384, VH = 216, TILE = 16;
  var P = {
    ink: ['#08081c', '#1a1428', '#3a3450', '#6a6488'],
    night: ['#0a1148', '#142070', '#2a3c9c', '#6a80e0'],
    steel: ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'],
    ember: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
    forest: ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
    ocean: ['#2458a8', '#4890e0', '#90d0ff', '#d8f0ff'],
    arcane: ['#2a1e44', '#5a38a0', '#9a68e0', '#d0a8ff'],
    earth: ['#4a2a18', '#6c4028', '#a07848', '#c8a070'],
    skin: ['#c07850', '#f0b088', '#ffd8b8', '#fff0e0'],
    umber: ['#6c4428', '#a06840', '#c89068', '#e8b890'],
    rose: ['#a03860', '#e06088', '#ff90b0', '#ffd0e0'],
  };
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  var buildings = [
    { id: 'tavern', x: 40, y: 148, w: 168, h: 112, door: { x: 124, y: 262 }, district: 'tavern' },
    { id: 'forge', x: 48, y: 318, w: 176, h: 108, door: { x: 136, y: 428 }, district: 'smithy' },
    { id: 'guild', x: 708, y: 196, w: 196, h: 128, door: { x: 806, y: 326 }, district: 'guild' },
    { id: 'board', x: 640, y: 248, w: 52, h: 56, door: { x: 666, y: 306 }, district: 'guild' },
    { id: 'gate', x: 412, y: 18, w: 136, h: 86, door: { x: 480, y: 108 }, district: 'boss' },
    { id: 'trophies', x: 724, y: 28, w: 188, h: 118, door: { x: 818, y: 148 }, district: 'trophy' },
    { id: 'airship', x: 528, y: 486, w: 120, h: 42, door: { x: 588, y: 484 }, district: 'wharf' },
    { id: 'raids', x: 368, y: 492, w: 44, h: 40, door: { x: 390, y: 488 }, district: 'wharf' },
  ];

  var npcs = [
    { id: 'crier', x: 430, y: 292, name: 'crier', job: 'bard' },
    { id: 'barkeep', x: 168, y: 268, name: 'barkeep', job: 'fighter' },
    { id: 'smith', x: 188, y: 430, name: 'smith', job: 'fighter' },
    { id: 'captain', x: 500, y: 500, name: 'captain', job: 'thief' },
    { id: 'archivist', x: 760, y: 156, name: 'archivist', job: 'cleric' },
    { id: 'bard', x: 560, y: 318, name: 'bard', job: 'bard' },
  ];

  var inspect = [
    { id: 'fountain', x: 480, y: 268, r: 22 },
    { id: 'dummy', x: 868, y: 348, r: 14 },
    { id: 'sign-west', x: 250, y: 268, r: 12 },
    { id: 'sign-south', x: 500, y: 430, r: 12 },
  ];

  var trees = [
    [28, 140], [230, 140], [250, 200], [28, 300], [250, 310], [300, 200],
    [620, 180], [680, 170], [920, 180], [930, 340], [680, 360], [300, 400],
    [250, 450], [700, 430], [860, 430], [200, 500], [740, 510], [80, 500],
    [400, 150], [560, 150], [340, 340], [600, 360],
  ];

  var lanterns = [
    [300, 250], [400, 250], [560, 250], [640, 250], [480, 180], [480, 340],
    [200, 280], [760, 340], [480, 430], [360, 500], [620, 500],
  ];

  var districts = [
    { id: 'boss', x0: 340, y0: 0, x1: 660, y1: 150 },
    { id: 'trophy', x0: 660, y0: 0, x1: 960, y1: 190 },
    { id: 'tavern', x0: 0, y0: 120, x1: 280, y1: 300 },
    { id: 'smithy', x0: 0, y0: 300, x1: 300, y1: 450 },
    { id: 'guild', x0: 620, y0: 180, x1: 960, y1: 430 },
    { id: 'wharf', x0: 280, y0: 450, x1: 720, y1: 540 },
    { id: 'plaza', x0: 300, y0: 180, x1: 640, y1: 400 },
  ];

  var bridges = [
    { x: 176, y: 438, w: 48, h: 42 },
    { x: 456, y: 438, w: 52, h: 42 },
    { x: 724, y: 438, w: 48, h: 42 },
  ];

  function dith(x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; }
  function px(ctx, x, y, c) { if (x < 0 || y < 0 || x >= W || y >= H) return; ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); }
  function rect(ctx, x0, y0, x1, y1, c) { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); }

  function inRoad(x, y) {
    if (y >= 248 && y <= 286 && x >= 40 && x <= 920) return true;
    if (x >= 456 && x <= 504 && y >= 90 && y <= 500) return true;
    if (x >= 176 && x <= 220 && y >= 250 && y <= 480) return true;
    if (x >= 724 && x <= 768 && y >= 140 && y <= 480) return true;
    if (y >= 400 && y <= 436 && x >= 80 && x <= 880) return true;
    return false;
  }
  function inPlaza(x, y) {
    var dx = x - 480, dy = y - 268;
    return dx * dx + dy * dy < 78 * 78;
  }
  function inWater(x, y) {
    if (y < 438 || y > 478) return false;
    for (var i = 0; i < bridges.length; i++) {
      var b = bridges[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return false;
    }
    return true;
  }
  function onBridge(x, y) {
    for (var i = 0; i < bridges.length; i++) {
      var b = bridges[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }

  function districtAt(x, y) {
    for (var i = 0; i < districts.length; i++) {
      var d = districts[i];
      if (x >= d.x0 && x <= d.x1 && y >= d.y0 && y <= d.y1) return d.id;
    }
    return 'plaza';
  }

  function solids() {
    var out = buildings.map(function (b) {
      if (b.id === 'airship' || b.id === 'raids' || b.id === 'board') return { x: b.x, y: b.y, w: b.w, h: Math.max(8, b.h - 10) };
      return { x: b.x + 4, y: b.y + 10, w: b.w - 8, h: b.h - 14 };
    });
    out.push({ x: 462, y: 250, w: 36, h: 28 }); // fountain
    trees.forEach(function (t) { out.push({ x: t[0] - 3, y: t[1] - 6, w: 8, h: 8 }); });
    npcs.forEach(function (n) { out.push({ x: n.x - 5, y: n.y - 8, w: 10, h: 8 }); });
    // canal banks except bridges
    for (var x = 0; x < W; x += 8) {
      if (!onBridge(x + 4, 458)) out.push({ x: x, y: 440, w: 8, h: 36 });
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

  function paintGround(ctx) {
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var c;
      if (y < 36) c = y < 18 ? P.ink[0] : P.night[0];
      else if (inWater(x, y)) c = P.ocean[1];
      else if (onBridge(x, y)) c = ((x + y) % 5 === 0) ? P.earth[0] : P.umber[1];
      else if (inPlaza(x, y) || inRoad(x, y)) {
        var row = Math.floor(y / 4), off = row % 2 ? 3 : 0;
        var cob = ((x + off) % 6 === 0) || y % 4 === 3;
        c = cob ? P.ink[1] : (dith(x, y, 0.35) ? P.umber[1] : P.earth[2]);
        if (!cob && x < 200) c = dith(x, y, 0.3) ? P.umber[2] : P.earth[2];
      } else if (y > 478) {
        c = ((x + y) % 7 === 0) ? P.earth[0] : (dith(x, y, 0.3) ? P.umber[1] : P.earth[1]);
      } else {
        c = dith(x, y, 0.28) ? P.forest[0] : P.forest[1];
        if ((x * 13 + y * 7) % 29 === 0) c = P.forest[2];
      }
      px(ctx, x, y, c);
    }
    // north cliff face
    for (var x2 = 0; x2 < W; x2++) {
      var hy = 36 + Math.round(Math.sin(x2 * 0.04) * 4);
      for (var y2 = 18; y2 < hy + 10; y2++) px(ctx, x2, y2, y2 < hy ? P.ink[1] : P.steel[0]);
    }
    // flowerbeds
    [[300, 230], [620, 230], [300, 310], [620, 310], [200, 300], [700, 300]].forEach(function (f) {
      for (var oy = 0; oy < 8; oy++) for (var ox = 0; ox < 16; ox++) {
        px(ctx, f[0] + ox, f[1] + oy, (ox + oy) % 3 ? P.forest[1] : P.rose[1]);
      }
    });
  }

  function stoneWall(ctx, x0, y0, x1, y1, warm) {
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var row = Math.floor((y - y0) / 4), off = row % 2 ? 3 : 0;
      var mortar = (y - y0) % 4 === 3 || ((x - x0 + off) % 7 === 6);
      var shade = (x - x0) / Math.max(1, x1 - x0);
      var c = mortar ? P.ink[0] : (shade < 0.45 ? (dith(x, y, 0.35) ? P.steel[0] : P.ink[2]) : (dith(x, y, 0.4) ? P.ink[2] : P.ink[1]));
      if (warm && !mortar) c = shade < 0.45 ? P.umber[1] : P.earth[1];
      if (!mortar && y === y0 + 1 && shade < 0.5) c = warm ? P.umber[2] : P.steel[1];
      if (x === x0 || y === y0) c = warm ? P.umber[2] : P.steel[0];
      px(ctx, x, y, c);
    }
  }

  function roof(ctx, x0, x1, top, base, warm) {
    var mid = (x0 + x1) / 2;
    for (var y = top; y <= base; y++) {
      var t = (y - top) / Math.max(1, base - top);
      var xl = Math.round(mid - t * (mid - x0 + 4));
      var xr = Math.round(mid + t * (x1 - mid + 4));
      for (var x = xl; x <= xr; x++) {
        var c = x < mid ? (warm ? P.earth[1] : P.ink[1]) : (warm ? P.earth[0] : P.ink[0]);
        if ((y - top) % 3 === 0) c = warm ? P.umber[1] : P.ink[2];
        px(ctx, x, y, c);
      }
      px(ctx, xl, y, warm ? P.umber[2] : P.steel[0]);
    }
  }

  function windowLit(ctx, x, y, w, h, glow) {
    rect(ctx, x - 1, y - 1, x + w, y + h, P.ink[0]);
    rect(ctx, x, y, x + w - 1, y + h - 1, glow ? P.gold[2] : P.gold[1]);
    rect(ctx, x, y, x + w - 1, y, P.gold[3]);
    if (w >= 4) rect(ctx, x + (w >> 1), y, x + (w >> 1), y + h - 1, P.ink[0]);
  }

  function door(ctx, x, base, w, h) {
    rect(ctx, x, base - h, x + w - 1, base - 1, P.earth[0]);
    rect(ctx, x + 1, base - h + 1, x + w - 2, base - 2, P.earth[1]);
    rect(ctx, x, base - h, x + w - 1, base - h, P.umber[2]);
    px(ctx, x + w - 2, base - (h >> 1), P.gold[2]);
  }

  function drawTavern(ctx, b, tick) {
    stoneWall(ctx, b.x, b.y + 34, b.x + b.w, b.y + b.h, true);
    for (var tx = b.x; tx <= b.x + b.w; tx += 14) rect(ctx, tx, b.y + 34, tx + 2, b.y + b.h, P.earth[0]);
    roof(ctx, b.x - 4, b.x + b.w + 4, b.y, b.y + 36, true);
    windowLit(ctx, b.x + 18, b.y + 48, 16, 14, true);
    windowLit(ctx, b.x + b.w - 36, b.y + 48, 16, 14, true);
    windowLit(ctx, b.x + 18, b.y + 74, 16, 14, ((tick / 8) | 0) % 2 === 0);
    windowLit(ctx, b.x + b.w - 36, b.y + 74, 16, 14, true);
    door(ctx, b.door.x - 9, b.y + b.h + 1, 18, 20);
    rect(ctx, b.x + 6, b.y + b.h - 10, b.x + b.w - 6, b.y + b.h + 2, P.umber[1]);
    rect(ctx, b.x + 4, b.y + b.h + 2, b.x + b.w - 4, b.y + b.h + 6, P.earth[1]);
    rect(ctx, b.x + b.w + 2, b.y + 40, b.x + b.w + 18, b.y + 42, P.earth[1]);
    rect(ctx, b.x + b.w + 8, b.y + 44, b.x + b.w + 18, b.y + 56, P.gold[1]);
    rect(ctx, b.x + b.w + 8, b.y + 44, b.x + b.w + 18, b.y + 46, P.gold[3]);
    px(ctx, b.x + b.w + 18, b.y + 48, P.gold[2]);
    rect(ctx, b.x - 12, b.y + b.h - 16, b.x - 2, b.y + b.h, P.earth[1]);
    rect(ctx, b.x - 11, b.y + b.h - 14, b.x - 3, b.y + b.h - 12, P.umber[2]);
    rect(ctx, b.x + b.w + 8, b.y + b.h - 14, b.x + b.w + 20, b.y + b.h, P.umber[1]);
    rect(ctx, b.x + 22, b.y + b.h + 8, b.x + 50, b.y + b.h + 12, P.earth[2]);
    rect(ctx, b.x + 28, b.y + b.h + 12, b.x + 32, b.y + b.h + 18, P.earth[0]);
    rect(ctx, b.x + 42, b.y + b.h + 12, b.x + 46, b.y + b.h + 18, P.earth[0]);
  }

  function drawForge(ctx, b, tick) {
    stoneWall(ctx, b.x, b.y + 30, b.x + b.w, b.y + b.h, false);
    roof(ctx, b.x - 2, b.x + b.w + 2, b.y + 2, b.y + 32, false);
    rect(ctx, b.x + b.w - 30, b.y - 16, b.x + b.w - 14, b.y + 22, P.steel[0]);
    rect(ctx, b.x + b.w - 28, b.y - 16, b.x + b.w - 22, b.y + 22, P.steel[1]);
    var smoke = ((tick / 4) | 0) % 8;
    px(ctx, b.x + b.w - 22, b.y - 20 - smoke, P.steel[1]);
    px(ctx, b.x + b.w - 20, b.y - 24 - smoke, P.steel[2]);
    px(ctx, b.x + b.w - 24, b.y - 22 - smoke, P.ink[3]);
    px(ctx, b.x + b.w - 18, b.y - 26 - smoke, P.steel[1]);
    rect(ctx, b.x + 16, b.y + 46, b.x + 48, b.y + 82, P.ink[0]);
    rect(ctx, b.x + 18, b.y + 50, b.x + 46, b.y + 80, ((tick / 3) | 0) % 2 ? P.ember[1] : P.ember[2]);
    rect(ctx, b.x + 22, b.y + 56, b.x + 42, b.y + 74, P.ember[0]);
    px(ctx, b.x + 32, b.y + 60, P.gold[3]);
    px(ctx, b.x + 28, b.y + 66, P.gold[2]);
    rect(ctx, b.x + 68, b.y + 72, b.x + 100, b.y + 80, P.steel[0]);
    rect(ctx, b.x + 74, b.y + 64, b.x + 94, b.y + 72, P.steel[1]);
    rect(ctx, b.x + 78, b.y + 62, b.x + 90, b.y + 64, P.steel[2]);
    door(ctx, b.door.x - 8, b.y + b.h + 1, 16, 18);
    rect(ctx, b.x + b.w - 22, b.y + 42, b.x + b.w - 8, b.y + 84, P.earth[1]);
    rect(ctx, b.x + b.w - 18, b.y + 46, b.x + b.w - 16, b.y + 70, P.steel[2]);
    px(ctx, b.x + b.w - 17, b.y + 44, P.gold[2]);
    rect(ctx, b.x + b.w - 14, b.y + 50, b.x + b.w - 12, b.y + 68, P.steel[1]);
    rect(ctx, b.x + 74, b.y + 8, b.x + 108, b.y + 22, P.gold[0]);
    rect(ctx, b.x + 76, b.y + 10, b.x + 106, b.y + 20, P.gold[1]);
    px(ctx, b.x + 84, b.y + 14, P.steel[3]);
    px(ctx, b.x + 96, b.y + 15, P.ember[2]);
    windowLit(ctx, b.x + 54, b.y + 44, 12, 12, true);
  }

  function drawGuild(ctx, b, tick) {
    stoneWall(ctx, b.x, b.y + 24, b.x + b.w, b.y + b.h, false);
    for (var kx = b.x; kx <= b.x + b.w - 8; kx += 12) stoneWall(ctx, kx, b.y + 12, kx + 6, b.y + 24, false);
    windowLit(ctx, b.x + 24, b.y + 44, 10, 16, true);
    windowLit(ctx, b.x + b.w - 36, b.y + 44, 10, 16, true);
    windowLit(ctx, b.x + 86, b.y + 70, 16, 14, false);
    door(ctx, b.door.x - 9, b.y + b.h + 1, 18, 20);
    rect(ctx, b.x + 92, b.y - 8, b.x + 92, b.y + 16, P.steel[1]);
    for (var fy = 0; fy < 12; fy++) rect(ctx, b.x + 93, b.y - 8 + fy, b.x + 93 + 16 - fy, b.y - 8 + fy, fy < 3 ? P.gold[2] : P.night[2]);
    if (((tick / 6) | 0) % 2) px(ctx, b.x + 100, b.y - 4, P.gold[3]);
  }

  function drawBoard(ctx, b) {
    rect(ctx, b.x + 6, b.y + 10, b.x + 10, b.y + b.h, P.earth[1]);
    rect(ctx, b.x + b.w - 10, b.y + 10, b.x + b.w - 6, b.y + b.h, P.earth[0]);
    rect(ctx, b.x, b.y, b.x + b.w, b.y + 36, P.earth[2]);
    rect(ctx, b.x + 2, b.y + 2, b.x + b.w - 2, b.y + 34, P.earth[1]);
    for (var n = 0; n < 4; n++) {
      var nx = b.x + 6 + (n % 2) * 20, ny = b.y + 6 + Math.floor(n / 2) * 14;
      rect(ctx, nx, ny, nx + 14, ny + 10, P.gold[3]);
      rect(ctx, nx + 2, ny + 3, nx + 12, ny + 3, P.ember[0]);
    }
  }

  function drawGate(ctx, b, tick) {
    stoneWall(ctx, b.x, b.y + 30, b.x + 28, b.y + b.h, false);
    stoneWall(ctx, b.x + b.w - 28, b.y + 30, b.x + b.w, b.y + b.h, false);
    stoneWall(ctx, b.x, b.y + 18, b.x + b.w, b.y + 34, false);
    var cx = b.x + b.w / 2, cy = b.y + 52;
    for (var y = b.y + 34; y < b.y + b.h; y++) for (var x = b.x + 28; x < b.x + b.w - 28; x++) {
      var d = Math.hypot(x - cx, y - cy);
      if (d < 22) {
        var spin = ((d * 0.6 + tick * 0.4) | 0) % 5;
        px(ctx, x, y, spin === 0 ? P.arcane[3] : spin === 1 ? P.arcane[2] : spin < 3 ? P.arcane[1] : P.ink[0]);
      }
    }
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * Math.PI * 2 + tick * 0.05;
      px(ctx, cx + Math.cos(a) * 26, cy + Math.sin(a) * 18, P.gold[2]);
    }
    // braziers
    [[b.x + 16, b.y + 28], [b.x + b.w - 16, b.y + 28]].forEach(function (f) {
      rect(ctx, f[0] - 3, f[1], f[0] + 3, f[1] + 8, P.steel[0]);
      px(ctx, f[0], f[1] - 2 - (((tick / 3) | 0) % 2), P.ember[2]);
      px(ctx, f[0], f[1] - 1, P.gold[2]);
    });
    // cracked flags
    for (var s = 0; s < 8; s++) px(ctx, b.x + 40 + s * 8, b.y + b.h - 2, P.ink[2]);
  }

  function drawTrophy(ctx, b, tick) {
    stoneWall(ctx, b.x + 8, b.y + 40, b.x + b.w - 8, b.y + b.h, false);
    rect(ctx, b.x + 8, b.y + 36, b.x + b.w - 8, b.y + 42, P.gold[1]);
    rect(ctx, b.x + 8, b.y + 36, b.x + b.w - 8, b.y + 37, P.gold[3]);
    for (var i = 0; i < 5; i++) {
      var cx = b.x + 26 + i * 32;
      rect(ctx, cx, b.y + 42, cx + 10, b.y + b.h, P.steel[2]);
      rect(ctx, cx + 1, b.y + 42, cx + 4, b.y + b.h, P.steel[3]);
      rect(ctx, cx - 2, b.y + 40, cx + 12, b.y + 44, P.gold[1]);
      rect(ctx, cx - 2, b.y + b.h - 4, cx + 12, b.y + b.h, P.steel[1]);
    }
    for (var dy = 0; dy < 26; dy++) {
      var half = Math.round(Math.sqrt(Math.max(0, 26 * 26 - (26 - dy) * (26 - dy))) * 2.1);
      var dc = dy < 5 ? P.gold[2] : dy < 12 ? P.gold[1] : P.steel[2];
      rect(ctx, b.x + b.w / 2 - half, b.y + 6 + dy, b.x + b.w / 2 + half, b.y + 6 + dy, dc);
      px(ctx, b.x + b.w / 2 - half, b.y + 6 + dy, P.gold[3]);
    }
    door(ctx, b.door.x - 8, b.y + b.h + 1, 16, 16);
    rect(ctx, b.x + 18, b.y + b.h - 18, b.x + 28, b.y + b.h - 8, P.steel[1]);
    rect(ctx, b.x + 20, b.y + b.h - 28, b.x + 26, b.y + b.h - 18, P.gold[2]);
    rect(ctx, b.x + b.w - 30, b.y + b.h - 18, b.x + b.w - 20, b.y + b.h - 8, P.steel[1]);
    rect(ctx, b.x + b.w - 28, b.y + b.h - 28, b.x + b.w - 22, b.y + b.h - 18, P.arcane[2]);
    if (((tick / 8) | 0) % 2) px(ctx, b.x + b.w / 2, b.y + 4, P.gold[3]);
  }

  function drawAirship(ctx, b, tick) {
    var bob = Math.round(Math.sin(tick * 0.08) * 2);
    var x = b.x, y = b.y + bob;
    for (var oy = 0; oy < 20; oy++) for (var ox = 8; ox < b.w - 8; ox++) {
      var nx = (ox - b.w / 2) / (b.w / 2 - 8), ny = (oy - 10) / 10;
      if (nx * nx + ny * ny > 1) continue;
      px(ctx, x + ox, y + oy, ox < b.w / 2 ? P.steel[2] : P.steel[1]);
    }
    rect(ctx, x + 10, y + 18, x + b.w - 10, y + 34, P.umber[1]);
    rect(ctx, x + 14, y + 20, x + b.w - 14, y + 30, P.earth[2]);
    rect(ctx, x + 18, y + 22, x + 28, y + 28, P.gold[2]);
    rect(ctx, x + 36, y + 22, x + 46, y + 28, P.ocean[2]);
    rect(ctx, x + b.w - 28, y + 14, x + b.w - 8, y + 22, P.steel[0]);
    px(ctx, x + b.w - 6, y + 24, P.ember[2]);
    rect(ctx, x + 16, y + 34, x + 26, y + 40, P.steel[0]);
    rect(ctx, x + b.w - 26, y + 34, x + b.w - 16, y + 40, P.steel[0]);
    rect(ctx, x + 4, y + 20, x + 12, y + 26, P.gold[1]);
  }

  function drawRaidBoard(ctx, b) {
    rect(ctx, b.x + 8, b.y + 16, b.x + 12, b.y + b.h, P.earth[1]);
    rect(ctx, b.x + b.w - 12, b.y + 16, b.x + b.w - 8, b.y + b.h, P.earth[0]);
    rect(ctx, b.x, b.y, b.x + b.w, b.y + 28, P.ember[0]);
    rect(ctx, b.x + 2, b.y + 2, b.x + b.w - 2, b.y + 26, P.gold[3]);
    rect(ctx, b.x + 6, b.y + 8, b.x + b.w - 6, b.y + 10, P.ember[1]);
    rect(ctx, b.x + 6, b.y + 14, b.x + b.w - 10, b.y + 16, P.ink[2]);
  }

  function drawBuilding(ctx, b, tick) {
    if (b.id === 'tavern') drawTavern(ctx, b, tick);
    else if (b.id === 'forge') drawForge(ctx, b, tick);
    else if (b.id === 'guild') drawGuild(ctx, b, tick);
    else if (b.id === 'board') drawBoard(ctx, b);
    else if (b.id === 'gate') drawGate(ctx, b, tick);
    else if (b.id === 'trophies') drawTrophy(ctx, b, tick);
    else if (b.id === 'airship') drawAirship(ctx, b, tick);
    else if (b.id === 'raids') drawRaidBoard(ctx, b);
  }

  function drawTree(ctx, x, base) {
    rect(ctx, x, base - 18, x + 3, base - 1, P.earth[1]);
    rect(ctx, x, base - 18, x + 1, base - 1, P.umber[2]);
    var blobs = [[1, -26, 11], [-6, -20, 8], [8, -20, 8], [1, -16, 9]];
    blobs.forEach(function (bl) {
      for (var oy = -bl[2]; oy <= bl[2]; oy++) for (var ox = -bl[2]; ox <= bl[2]; ox++) {
        if (ox * ox + oy * oy * 1.15 > bl[2] * bl[2]) continue;
        var lit = ox < 0 && oy < 0;
        px(ctx, x + bl[0] + ox, base + bl[1] + oy, lit ? P.forest[2] : (ox + oy > bl[2] - 1 ? P.forest[0] : P.forest[1]));
      }
    });
    px(ctx, x - 3, base - 28, P.forest[3]);
    px(ctx, x + 2, base - 26, P.forest[3]);
  }

  function drawFountain(ctx, tick) {
    var cx = 480, cy = 262;
    for (var y = cy - 10; y <= cy + 16; y++) for (var x = cx - 22; x <= cx + 22; x++) {
      var d = Math.hypot(x - cx, (y - cy) * 1.3);
      if (d > 22) continue;
      px(ctx, x, y, d > 18 ? P.steel[0] : P.ocean[1]);
    }
    rect(ctx, cx - 4, cy - 18, cx + 4, cy + 4, P.steel[1]);
    var jet = ((tick / 3) | 0) % 4;
    px(ctx, cx, cy - 20 - jet, P.ocean[3]);
    px(ctx, cx - 2, cy - 16, P.arcane[3]);
    px(ctx, cx + 2, cy - 16, P.gold[2]);
    px(ctx, cx, cy - 22, P.steel[3]);
  }

  function drawLantern(ctx, x, y, tick) {
    rect(ctx, x, y - 16, x, y, P.steel[0]);
    rect(ctx, x - 2, y - 20, x + 2, y - 16, P.ink[0]);
    rect(ctx, x - 1, y - 19, x + 1, y - 17, ((tick / 7) | 0) % 2 ? P.gold[2] : P.gold[1]);
    px(ctx, x, y - 21, P.ember[2]);
  }

  function drawBanner(ctx, x, y, tick, col) {
    rect(ctx, x, y, x, y + 18, P.steel[1]);
    var wave = ((tick / 5) | 0) % 3;
    for (var i = 0; i < 10; i++) rect(ctx, x + 1, y + 1 + i, x + 10 - (i === wave ? 1 : 0), y + 1 + i, i < 3 ? P.gold[2] : col);
  }

  function drawNpc(ctx, n, tick) {
    var x = n.x, y = n.y;
    var bob = n.id === 'bard' ? ((tick / 10) | 0) % 2 : 0;
    y -= bob;
    // outline
    rect(ctx, x - 6, y - 24, x + 6, y, P.ink[1]);
    rect(ctx, x - 5, y - 23, x + 5, y - 1, P.skin[1]);
    rect(ctx, x - 5, y - 23, x - 2, y - 15, P.skin[2]);
    rect(ctx, x - 5, y - 15, x + 5, y - 2, n.job === 'bard' ? P.rose[1] : n.id === 'smith' ? P.earth[1] : n.id === 'captain' ? P.night[2] : P.umber[1]);
    rect(ctx, x - 4, y - 26, x + 4, y - 21, n.id === 'archivist' ? P.steel[1] : n.id === 'captain' ? P.night[1] : P.earth[0]);
    px(ctx, x - 2, y - 19, P.ink[0]); px(ctx, x + 2, y - 19, P.ink[0]);
    px(ctx, x - 2, y - 18, P.skin[3]);
    if (n.id === 'smith') rect(ctx, x + 5, y - 12, x + 8, y - 8, P.steel[1]);
    if (n.id === 'bard') { px(ctx, x + 6, y - 10, P.gold[2]); px(ctx, x + 7, y - 12, P.gold[1]); }
  }

  function drawWater(ctx, tick) {
    for (var y = 438; y <= 478; y++) for (var x = 0; x < W; x++) {
      if (!inWater(x, y)) continue;
      var wave = Math.sin((x + tick * 1.4) * 0.11) + Math.sin((y + tick * 0.4) * 0.2);
      var c = y < 448 ? P.ocean[1] : y < 466 ? P.ocean[0] : P.night[1];
      if (wave > 0.6) c = P.ocean[2];
      if (wave > 1.3) c = P.ocean[3];
      if ((x + ((tick / 3) | 0)) % 18 === 0 && y % 5 === 0) c = P.ocean[3];
      px(ctx, x, y, c);
    }
  }

  var ground = null;
  function ensureGround() {
    if (ground) return ground;
    ground = document.createElement('canvas');
    ground.width = W; ground.height = H;
    paintGround(ground.getContext('2d'));
    return ground;
  }

  function camera(x, y) {
    return {
      x: Math.max(0, Math.min(W - VW, Math.round(x - VW / 2))),
      y: Math.max(0, Math.min(H - VH, Math.round(y - VH / 2))),
    };
  }

  function paint(view, state) {
    var ctx = view.getContext('2d');
    var cam = camera(state.x, state.y);
    var tick = state.tick || 0;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, VW, VH);
    ctx.drawImage(ensureGround(), cam.x, cam.y, VW, VH, 0, 0, VW, VH);

    // animated water in view
    var water = document.createElement('canvas');
    water.width = W; water.height = H;
    var wx = water.getContext('2d');
    drawWater(wx, tick);
    ctx.drawImage(water, cam.x, cam.y, VW, VH, 0, 0, VW, VH);

    var layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    var lx = layer.getContext('2d');
    drawFountain(lx, tick);
    lanterns.forEach(function (L) { drawLantern(lx, L[0], L[1], tick); });
    drawBanner(lx, 430, 200, tick, P.night[2]);
    drawBanner(lx, 530, 200, tick, P.gold[1]);
    drawBanner(lx, 760, 40, tick, P.gold[1]);
    inspect.forEach(function (o) {
      if (o.id.indexOf('sign') === 0) {
        rect(lx, o.x, o.y - 16, o.x + 2, o.y, P.earth[1]);
        rect(lx, o.x - 6, o.y - 20, o.x + 10, o.y - 12, P.umber[2]);
      }
      if (o.id === 'dummy') {
        rect(lx, o.x - 2, o.y - 18, o.x + 2, o.y, P.earth[1]);
        rect(lx, o.x - 6, o.y - 16, o.x + 6, o.y - 8, P.umber[1]);
        px(lx, o.x, o.y - 20, P.earth[2]);
      }
    });
    // crates on the wharf
    rect(lx, 340, 500, 356, 514, P.earth[1]);
    rect(lx, 620, 504, 638, 518, P.umber[1]);

    var draws = [];
    trees.forEach(function (t) { draws.push({ y: t[1], kind: 'tree', t: t }); });
    buildings.forEach(function (b) { draws.push({ y: b.y + b.h, kind: 'b', b: b }); });
    npcs.forEach(function (n) { draws.push({ y: n.y, kind: 'npc', n: n }); });
    (state.actors || []).forEach(function (a) { draws.push({ y: a.y, kind: 'actor', a: a }); });
    draws.sort(function (a, b) { return a.y - b.y; });
    draws.forEach(function (d) {
      if (d.kind === 'tree') drawTree(lx, d.t[0], d.t[1]);
      else if (d.kind === 'b') drawBuilding(lx, d.b, tick);
      else if (d.kind === 'npc') drawNpc(lx, d.n, tick);
      else if (d.kind === 'actor' && d.a.sprite) {
        var spr = d.a.sprite, px0 = Math.round(d.a.x - spr.W / 2), py0 = Math.round(d.a.y - spr.H);
        for (var yy = 0; yy < spr.H; yy++) for (var xx = 0; xx < spr.W; xx++) {
          var col = spr.grid[yy] && spr.grid[yy][xx]; if (!col) continue;
          px(lx, px0 + xx, py0 + yy, col);
        }
      }
    });
    ctx.drawImage(layer, cam.x, cam.y, VW, VH, 0, 0, VW, VH);
    return cam;
  }

  function paintMinimap(cv, hero) {
    var ctx = cv.getContext('2d');
    var mw = cv.width, mh = cv.height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = P.ink[0]; ctx.fillRect(0, 0, mw, mh);
    ctx.drawImage(ensureGround(), 0, 0, W, H, 0, 0, mw, mh);
    buildings.forEach(function (b) {
      ctx.fillStyle = P.gold[2];
      ctx.fillRect(Math.round(b.door.x / W * mw), Math.round(b.door.y / H * mh), 2, 2);
    });
    ctx.fillStyle = P.ember[2];
    ctx.fillRect(Math.round(hero.x / W * mw) - 1, Math.round(hero.y / H * mh) - 1, 3, 3);
  }

  function hitBuilding(x, y) {
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 6) return b;
    }
    return null;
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
    spawn: { x: 480, y: 300 },
    walkSpec: walkSpec, paint: paint, paintMinimap: paintMinimap, camera: camera,
    districtAt: districtAt, hitBuilding: hitBuilding, nearNpc: nearNpc, nearInspect: nearInspect,
    doors: doors,
  };
})();
