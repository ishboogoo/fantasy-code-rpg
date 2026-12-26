// Guild Town: a walled citadel at night under falling code. The main street
// follows the quest loop: Guild Counter → Quest Board → War Room → Battle Gate,
// then back through the Treasure Vault and the Library. Drawn at the native
// 384 x 216 and scaled ×3. A building glows green when something waits there.
(function () {
  var W = 384, H = 216;
  var P = {
    ink: ['#08081c', '#1a1428', '#3a3450', '#6a6488'],
    night: ['#0a1148', '#142070', '#2a3c9c', '#6a80e0'],
    steel: ['#6c7890', '#a8b4c8', '#e0e8f0', '#ffffff'],
    ember: ['#9a2a20', '#e05a38', '#ff9a70', '#ffd0b0'],
    forest: ['#2c5020', '#4c8038', '#80b060', '#c8e8a0'],
    gold: ['#9a7018', '#e0b040', '#ffe090', '#fff6d0'],
    earth: ['#4a2a18', '#6c4028', '#a07848', '#c8a070'],
    umber: ['#6c4428', '#a06840', '#c89068', '#e8b890'],
    code: ['#0a3a1e', '#1f8a3c', '#7dff9a', '#e8ffe8'],
    rose: ['#a03860', '#e06088', '#ff90b0', '#ffd0e0'],
  };
  var C = {
    ink: P.ink[0], stone0: P.ink[1], stone1: P.ink[2], stone2: P.steel[0], stone3: P.steel[1],
    rim: P.code[2], rim2: P.code[1], wood0: P.earth[0], wood1: P.earth[1], wood2: P.earth[2],
    amber: P.gold[2], amber2: P.gold[1], green: P.code[2], white: P.code[3], parch: P.gold[3],
    red: P.ember[0], gold: P.gold[1], steel: P.steel[1],
  };
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

  /** Building hotspots (native pixels) in quest-loop order, then the side streets. */
  var B = [
    { id: 'counter', x: 16, y: 78, w: 64, h: 44, plate: 'below' },
    { id: 'board', x: 92, y: 88, w: 36, h: 34, plate: 'below' },
    { id: 'warroom', x: 140, y: 46, w: 60, h: 76, plate: 'below' },
    { id: 'gate', x: 318, y: 72, w: 56, h: 52, plate: 'below' },
    { id: 'vault', x: 262, y: 168, w: 58, h: 46, plate: 'above' },
    { id: 'library', x: 188, y: 160, w: 62, h: 54, plate: 'above' },
    { id: 'tavern', x: 104, y: 166, w: 66, h: 48, plate: 'above' },
    { id: 'inn', x: 18, y: 162, w: 70, h: 52, plate: 'above' },
  ];

  function painter(ctx) {
    var px = function (x, y, c) { if (x < 0 || y < 0 || x >= W || y >= H) return; ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); };
    var rect = function (x0, y0, x1, y1, c) { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); };
    var dith = function (x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; };
    var tri = function (ax, ay, bx, by, cx, cy, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill(); };
    return { px: px, rect: rect, dith: dith, tri: tri };
  }

  /** Stone wall block with mortar lines and top-left light. */
  function stone(p, x0, y0, x1, y1, lit) {
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var row = Math.floor((y - y0) / 4), off = row % 2 ? 3 : 0;
      var mortar = (y - y0) % 4 === 3 || ((x - x0 + off) % 7 === 6);
      var shade = (x - x0) / Math.max(1, x1 - x0);
      var c = mortar ? P.ink[0] : (shade < 0.45 ? (p.dith(x, y, 0.35) ? P.steel[0] : P.ink[2]) : (p.dith(x, y, 0.45) ? P.ink[2] : P.ink[1]));
      if (!mortar && y === y0 + 1 && shade < 0.5) c = P.steel[1];
      if (x === x0 || y === y0) c = lit ? P.code[1] : P.steel[0];
      p.px(x, y, c);
    }
  }
  function windowLit(p, x, y, w, h, glow) {
    p.rect(x - 1, y - 1, x + w, y + h, P.ink[0]);
    p.rect(x, y, x + w - 1, y + h - 1, glow ? P.code[2] : P.gold[1]);
    p.rect(x, y, x + w - 1, y, glow ? P.code[3] : P.gold[2]);
    if (w >= 3) p.rect(x + (w >> 1), y, x + (w >> 1), y + h - 1, P.ink[0]);
    if (h >= 4) p.rect(x, y + (h >> 1), x + w - 1, y + (h >> 1), P.ink[0]);
  }
  function shingles(p, x0, x1, top, base, glow, warm) {
    var mid = (x0 + x1) / 2;
    var left = warm ? P.earth[1] : P.ink[1];
    var right = warm ? P.earth[0] : P.ink[0];
    var ridge = glow ? P.code[2] : (warm ? P.umber[2] : P.steel[0]);
    p.tri(x0 - 3, base, mid, top, x1 + 3, base, left);
    p.tri(mid, top, x1 + 3, base, mid + 1, base, right);
    for (var y = top; y <= base; y++) {
      var t = (y - top) / Math.max(1, base - top);
      var xl = Math.round(mid - t * (mid - (x0 - 3)));
      var xr = Math.round(mid + t * ((x1 + 3) - mid));
      if ((y - top) % 3 === 0) for (var x = xl; x <= xr; x++) p.px(x, y, x < mid ? (warm ? P.umber[1] : P.ink[2]) : (warm ? P.earth[1] : P.ink[1]));
      if ((y - top) % 3 === 1) for (var x2 = xl; x2 <= xr; x2 += 4) p.px(x2 + ((y >> 1) & 1) * 2, y, x2 < mid ? (warm ? P.earth[2] : P.ink[2]) : right);
    }
    for (var x3 = x0 - 3; x3 <= mid; x3++) { var y3 = Math.round(base - (x3 - (x0 - 3)) / (mid - x0 + 3) * (base - top)); p.px(x3, y3, ridge); }
    for (var x4 = mid; x4 <= x1 + 3; x4++) { var y4 = Math.round(top + (x4 - mid) / (x1 + 3 - mid) * (base - top)); p.px(x4, y4, glow ? P.code[1] : (warm ? P.earth[1] : P.ink[1])); }
  }
  function door(p, x, base, w, h) {
    p.rect(x, base - h, x + w - 1, base - 1, P.earth[0]);
    p.rect(x + 1, base - h + 1, x + w - 2, base - 2, P.earth[1]);
    p.rect(x, base - h, x + w - 1, base - h, P.umber[2]);
    p.px(x + w - 2, base - (h >> 1), P.gold[2]);
    p.px(x + 1, base - h + 2, P.umber[1]);
  }
  function outlineGlow(p, b, on) {
    if (!on) return;
    for (var x = b.x - 2; x <= b.x + b.w + 1; x++) { p.px(x, b.y + b.h + 1, P.code[2]); }
  }
  function shadow(p, x, y, w) {
    for (var i = 0; i < w; i++) if (p.dith(x + i, y, 0.55)) p.px(x + i, y, P.ink[0]);
  }
  function tree(p, x, base) {
    p.rect(x, base - 12, x + 1, base - 1, P.earth[1]);
    p.px(x, base - 12, P.umber[2]); p.px(x + 1, base - 8, P.earth[0]);
    var blobs = [[0, -18, 7], [-4, -14, 5], [5, -14, 5], [0, -12, 6]];
    blobs.forEach(function (b) {
      for (var oy = -b[2]; oy <= b[2]; oy++) for (var ox = -b[2]; ox <= b[2]; ox++) {
        if (ox * ox + oy * oy * 1.2 > b[2] * b[2]) continue;
        var lit = ox < 0 && oy < 0;
        p.px(x + b[0] + ox, base + b[1] + oy, lit ? P.forest[2] : (ox + oy > b[2] - 1 ? P.forest[0] : P.forest[1]));
      }
    });
    p.px(x - 3, base - 20, P.forest[3]); p.px(x - 1, base - 19, P.forest[3]);
    shadow(p, x - 6, base, 14);
  }
  function bush(p, x, y) {
    for (var oy = -4; oy <= 1; oy++) for (var ox = -5; ox <= 5; ox++) {
      if (Math.hypot(ox, oy * 1.3) > 5) continue;
      p.px(x + ox, y + oy, ox < 0 ? P.forest[2] : P.forest[1]);
    }
    p.px(x - 2, y - 3, P.forest[3]);
    shadow(p, x - 4, y + 2, 9);
  }
  function lamp(p, lx) {
    p.rect(lx, 128, lx, 141, P.steel[0]);
    p.px(lx, 128, P.steel[1]);
    p.rect(lx - 2, 124, lx + 2, 127, P.ink[0]);
    p.rect(lx - 1, 125, lx + 1, 126, P.gold[2]);
    p.px(lx, 124, P.gold[3]);
    p.px(lx, 123, P.ember[2]);
    for (var oy = -8; oy <= 10; oy++) for (var ox = -12; ox <= 12; ox++) {
      var d = Math.hypot(ox, oy * 1.35);
      if (d > 12) continue;
      if (p.dith(lx + ox, 140 + oy, 0.8 - d / 16)) p.px(lx + ox, 140 + oy, d < 4 ? P.umber[2] : P.earth[2]);
    }
  }

  function paintTown(ctx, s, t) {
    var p = painter(ctx);
    ctx.clearRect(0, 0, W, H);
    var w = s.waiting, blink = t % 2 === 0;

    // Night sky, moon, stars
    for (var sy = 0; sy < 96; sy++) for (var sx = 0; sx < W; sx++) {
      var sky = sy < 28 ? P.ink[0] : sy < 58 ? P.night[0] : P.night[1];
      if (sy > 70 && p.dith(sx, sy, (sy - 70) / 30)) sky = P.night[2];
      p.px(sx, sy, sky);
    }
    p.rect(46, 10, 58, 22, P.steel[2]);
    p.rect(48, 12, 56, 20, P.steel[3]);
    p.px(50, 14, P.steel[1]); p.px(54, 17, P.steel[0]);
    [[12, 8], [28, 18], [70, 6], [88, 22], [110, 11], [168, 7], [190, 16], [250, 9], [276, 20], [304, 5], [360, 14], [372, 26]].forEach(function (st) {
      p.px(st[0], st[1], P.steel[3]);
    });

    // Distant hills with moonlit rims
    for (var x = 0; x < W; x++) {
      var hy = Math.round(78 + Math.sin(x * 0.045) * 7 + Math.sin(x * 0.13) * 3);
      for (var y = hy; y < 96; y++) {
        var hc = p.dith(x, y, (y - hy) / 16) ? P.night[1] : P.ink[1];
        if (y - hy < 3 && x % 5 !== 0) hc = P.night[2];
        p.px(x, y, hc);
      }
      p.px(x, hy, P.steel[0]);
    }
    // Far citadel peeking over the wall
    p.rect(292, 62, 312, 78, P.ink[1]);
    p.rect(296, 50, 302, 62, P.ink[1]);
    p.rect(305, 54, 310, 62, P.ink[1]);
    p.px(298, 56, P.gold[2]); p.px(307, 58, P.gold[1]); p.px(300, 48, P.gold[2]);

    if (s.fighting) for (var y1 = 0; y1 < 100; y1++) { p.px(345, y1, y1 % 3 ? P.code[2] : P.code[3]); p.px(346, y1, P.code[1]); p.px(344, y1, P.code[1]); }

    // City wall with battlements and a moonlit coping
    stone(p, 0, 96, W - 1, 122, false);
    for (var bx = 0; bx < W; bx += 10) stone(p, bx, 90, bx + 5, 96, false);
    for (var wx = 0; wx < W; wx++) p.px(wx, 96, P.steel[1]);

    // Cobblestone plaza, lit main street, side lane
    for (var gy = 122; gy < H; gy++) for (var gx = 0; gx < W; gx++) {
      var street = gy < 152;
      var lane = !street && Math.abs(gx - 200) < 14;
      var row = Math.floor((gy - 122) / 4), off = row % 2 ? 3 : 0;
      var cob = ((gx + off) % 6 === 0) || (gy - 122) % 4 === 3;
      var c;
      if (street) {
        c = cob ? P.ink[1] : (p.dith(gx, gy, 0.4) ? P.umber[1] : P.earth[2]);
        if (!cob && gx < 80) c = p.dith(gx, gy, 0.35) ? P.umber[2] : P.earth[2];
      } else if (lane) {
        c = cob ? P.ink[1] : P.earth[1];
      } else {
        c = cob ? P.ink[0] : (p.dith(gx, gy, 0.28) ? P.earth[1] : P.ink[1]);
      }
      p.px(gx, gy, c);
    }
    [60, 132, 210, 300].forEach(function (lx) { lamp(p, lx); });
    for (var sx2 = 8; sx2 < 360; sx2++) { p.px(sx2, 123, P.steel[0]); if (sx2 % 3 === 0) p.px(sx2, 151, P.umber[1]); }

    tree(p, 8, 150); tree(p, 374, 150);
    bush(p, 86, 148); bush(p, 176, 149); bush(p, 252, 148); bush(p, 356, 149);
    tree(p, 96, 164); bush(p, 178, 214); bush(p, 254, 214);

    // 1 Guild Counter: timber hall, striped awning, shop sign
    var b = B[0];
    stone(p, b.x, b.y + 12, b.x + b.w, b.y + b.h, false);
    for (var tx = b.x; tx <= b.x + b.w; tx += 10) p.rect(tx, b.y + 12, tx + 1, b.y + b.h, P.earth[0]);
    shingles(p, b.x, b.x + b.w, b.y - 4, b.y + 12, w.counter && blink, true);
    for (var ax = b.x; ax <= b.x + b.w; ax++) { p.rect(ax, b.y + 14, ax, b.y + 18, ((ax - b.x) >> 2) % 2 ? P.ember[1] : P.gold[2]); }
    windowLit(p, b.x + 6, b.y + 24, 6, 6, w.counter); windowLit(p, b.x + b.w - 12, b.y + 24, 6, 6, w.counter);
    door(p, b.x + 26, b.y + b.h + 1, 12, 14);
    p.rect(b.x + 22, b.y + 2, b.x + 42, b.y + 8, P.earth[1]); p.rect(b.x + 23, b.y + 3, b.x + 41, b.y + 7, P.gold[3]);
    p.px(b.x + 26, b.y + 5, P.ember[0]); p.px(b.x + 32, b.y + 5, P.ink[1]);
    outlineGlow(p, b, w.counter);
    shadow(p, b.x + 2, b.y + b.h + 2, b.w - 2);

    // 2 Quest Board: timber pavilion, posts, pinned parchment
    b = B[1];
    p.rect(b.x + 3, b.y + 6, b.x + 5, b.y + b.h, P.earth[1]); p.rect(b.x + b.w - 5, b.y + 6, b.x + b.w - 3, b.y + b.h, P.earth[0]);
    p.px(b.x + 3, b.y + 6, P.umber[2]); p.px(b.x + b.w - 5, b.y + 6, P.umber[1]);
    p.rect(b.x, b.y, b.x + b.w, b.y + 22, P.earth[2]); p.rect(b.x + 1, b.y + 1, b.x + b.w - 1, b.y + 21, P.earth[1]);
    p.rect(b.x + 1, b.y + 1, b.x + 2, b.y + 21, P.umber[2]);
    shingles(p, b.x, b.x + b.w, b.y - 7, b.y + 1, false, true);
    for (var n = 0; n < Math.min(s.openQuests, 6); n++) {
      var nx = b.x + 3 + (n % 3) * 11, ny = b.y + 3 + Math.floor(n / 3) * 9;
      p.rect(nx, ny, nx + 8, ny + 7, P.gold[3]); p.rect(nx + 1, ny + 2, nx + 7, ny + 2, P.ember[0]); p.rect(nx + 1, ny + 4, nx + 5, ny + 4, P.steel[0]);
      p.px(nx + 4, ny, P.ember[1]);
    }
    shadow(p, b.x + 1, b.y + b.h + 1, b.w);

    // 3 War Room: stone keep, battlements, gold banner
    b = B[2];
    stone(p, b.x + 8, b.y + 10, b.x + b.w - 8, b.y + b.h, true);
    for (var kx = b.x + 8; kx <= b.x + b.w - 12; kx += 8) stone(p, kx, b.y + 4, kx + 4, b.y + 10, true);
    windowLit(p, b.x + 18, b.y + 22, 4, 8, w.warroom); windowLit(p, b.x + b.w - 22, b.y + 22, 4, 8, w.warroom);
    windowLit(p, b.x + 26, b.y + 40, 8, 8, w.warroom);
    door(p, b.x + 24, b.y + b.h + 1, 12, 16);
    p.rect(b.x + 29, b.y - 14, b.x + 29, b.y + 4, P.steel[1]);
    for (var fy = 0; fy < 8; fy++) p.rect(b.x + 30, b.y - 14 + fy, b.x + 30 + 10 - fy, b.y - 14 + fy, fy < 2 ? P.gold[2] : P.gold[1]);
    p.px(b.x + 32, b.y - 12, P.ember[1]);
    outlineGlow(p, b, w.warroom);
    shadow(p, b.x + 8, b.y + b.h + 1, b.w - 14);

    // 4 Battle Gate: rune ring in the wall; swirls while a battle is under way
    b = B[3];
    var gcx = b.x + b.w / 2, gcy = b.y + 28;
    for (var yy = b.y; yy <= b.y + b.h; yy++) for (var xx = b.x; xx <= b.x + b.w; xx++) {
      var d = Math.hypot(xx - gcx, yy - gcy);
      if (d < 18 && yy <= b.y + b.h) {
        var spin = ((d * 0.7 + (s.fighting ? t * 2 : 0)) | 0) % 5;
        p.px(xx, yy, spin === 0 ? P.code[3] : spin === 1 ? P.code[2] : spin < 3 ? P.code[1] : P.ink[0]);
      } else if (d >= 18 && d < 26) p.px(xx, yy, ((Math.atan2(yy - gcy, xx - gcx) * 8 / Math.PI + 16) | 0) % 2 ? P.steel[0] : P.ink[2]);
    }
    for (var r = 0; r < 12; r++) { var a = r / 12 * Math.PI * 2 + (s.fighting ? t * 0.2 : 0); p.px(gcx + Math.cos(a) * 23, gcy + Math.sin(a) * 23, s.fighting || blink ? P.code[2] : P.code[1]); }
    p.rect(b.x, b.y + b.h - 2, b.x + b.w, b.y + b.h, P.steel[0]);

    // Plaza: the code spire, where the rain gathers
    var sx3 = 236;
    for (var sy2 = 126; sy2 < 158; sy2++) { var hw = Math.max(1, Math.round((sy2 - 126) / 6)); p.rect(sx3 - hw, sy2, sx3 + hw, sy2, sy2 % 4 ? P.code[1] : P.code[2]); }
    p.px(sx3, 124, P.code[3]); p.px(sx3, 125, P.code[2]);
    shadow(p, sx3 - 6, 157, 13);

    // 5 Treasure Vault: domed strongroom, gold chest
    b = B[4];
    stone(p, b.x + 4, b.y + 16, b.x + b.w - 4, b.y + b.h, false);
    for (var dy = 0; dy < 16; dy++) {
      var half = Math.round(Math.sqrt(Math.max(0, 16 * 16 - (16 - dy) * (16 - dy))) * 1.5);
      var dc = dy < 2 ? P.steel[1] : (dy < 8 ? P.steel[0] : P.ink[2]);
      p.rect(b.x + b.w / 2 - half, b.y + dy, b.x + b.w / 2 + half, b.y + dy, dc);
      p.px(b.x + b.w / 2 - half, b.y + dy, P.steel[1]);
    }
    var cx0 = b.x + b.w / 2 - 7, cy0 = b.y + 20;
    p.rect(cx0, cy0, cx0 + 14, cy0 + 9, w.vault && blink ? P.gold[2] : P.gold[1]); p.rect(cx0, cy0 + 4, cx0 + 14, cy0 + 4, P.earth[1]); p.rect(cx0 + 6, cy0 + 3, cx0 + 8, cy0 + 6, P.ink[0]);
    door(p, b.x + b.w / 2 - 5, b.y + b.h + 1, 10, 12);
    outlineGlow(p, b, w.vault);

    // 6 Library: arched windows and a lantern tower
    b = B[5];
    stone(p, b.x, b.y + 14, b.x + b.w, b.y + b.h, false);
    shingles(p, b.x, b.x + b.w, b.y, b.y + 14, false, false);
    stone(p, b.x + b.w - 14, b.y - 12, b.x + b.w - 4, b.y + 14, false);
    p.rect(b.x + b.w - 11, b.y - 9, b.x + b.w - 7, b.y - 5, P.gold[2]);
    p.px(b.x + b.w - 9, b.y - 10, P.gold[3]);
    for (var wi = 0; wi < 3; wi++) { windowLit(p, b.x + 6 + wi * 14, b.y + 22, 6, 12, false); p.px(b.x + 8 + wi * 14, b.y + 21, P.gold[2]); }
    door(p, b.x + 24, b.y + b.h + 1, 10, 12);

    // 7 Tavern: timber frame, warm lanterns, hanging mug, shingled roof
    b = B[6];
    p.rect(b.x, b.y + 14, b.x + b.w, b.y + b.h, P.umber[1]);
    p.rect(b.x, b.y + 14, b.x + 2, b.y + b.h, P.umber[2]);
    for (var tx2 = b.x; tx2 <= b.x + b.w; tx2 += 11) p.rect(tx2, b.y + 14, tx2 + 1, b.y + b.h, P.earth[0]);
    p.rect(b.x, b.y + 28, b.x + b.w, b.y + 29, P.earth[0]);
    shingles(p, b.x, b.x + b.w, b.y - 2, b.y + 14, false, true);
    windowLit(p, b.x + 6, b.y + 18, 8, 6, false); windowLit(p, b.x + b.w - 14, b.y + 18, 8, 6, false);
    door(p, b.x + 28, b.y + b.h + 1, 11, 14);
    p.rect(b.x + b.w + 1, b.y + 16, b.x + b.w + 6, b.y + 16, P.earth[1]);
    p.rect(b.x + b.w + 3, b.y + 18, b.x + b.w + 7, b.y + 23, P.gold[1]);
    p.rect(b.x + b.w + 3, b.y + 18, b.x + b.w + 7, b.y + 18, P.gold[3]);
    p.px(b.x + 4, b.y + 16, P.gold[2]); p.px(b.x + b.w - 4, b.y + 16, P.gold[2]);
    for (var glowx = b.x + 4; glowx < b.x + b.w - 2; glowx++) if (p.dith(glowx, b.y + b.h + 2, 0.4)) p.px(glowx, b.y + b.h + 2, P.umber[2]);

    // 8 Inn: two storeys, chimney, Zz when someone is resting
    b = B[7];
    stone(p, b.x, b.y + 14, b.x + b.w, b.y + b.h, false);
    shingles(p, b.x, b.x + b.w, b.y - 2, b.y + 14, w.inn && blink, true);
    p.rect(b.x + 50, b.y - 6, b.x + 55, b.y + 6, P.steel[0]);
    p.rect(b.x + 50, b.y - 6, b.x + 51, b.y + 6, P.steel[1]);
    for (var wi2 = 0; wi2 < 3; wi2++) { windowLit(p, b.x + 6 + wi2 * 22, b.y + 18, 6, 6, w.inn); windowLit(p, b.x + 6 + wi2 * 22, b.y + 32, 6, 6, false); }
    door(p, b.x + 31, b.y + b.h + 1, 10, 12);
    if (w.inn) { p.rect(b.x + 58, b.y - 12, b.x + 61, b.y - 12, P.steel[3]); p.rect(b.x + 61, b.y - 11, b.x + 58, b.y - 9, P.steel[3]); p.rect(b.x + 58, b.y - 9, b.x + 61, b.y - 9, P.steel[3]); }
    outlineGlow(p, b, w.inn);
  }

  window.Town = { W: W, H: H, buildings: B, paint: paintTown, doors: function () { return window.Walk ? Walk.doorsOf(B) : []; } };
})();
