// Opening vista: a 16-bit twilight sky, crystal citadel, airship and crest.
// Drawn at native 384×216 and scaled ×3. Palette ramps match assets/style/style.json.
(function () {
  var W = 384, H = 216;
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
    umber: ['#6c4428', '#a06840', '#c89068', '#e8b890'],
    rose: ['#a03860', '#e06088', '#ff90b0', '#ffd0e0'],
  };
  var BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  var FONT = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  };

  function painter(ctx) {
    var px = function (x, y, c) { if (x < 0 || y < 0 || x >= W || y >= H) return; ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); };
    var rect = function (x0, y0, x1, y1, c) { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); };
    var dith = function (x, y, f) { return f * 16 > BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] + 0.5; };
    return { px: px, rect: rect, dith: dith };
  }

  function skyColor(y) {
    if (y < 28) return P.ink[0];
    if (y < 52) return P.night[0];
    if (y < 78) return P.night[1];
    if (y < 104) return P.night[2];
    if (y < 122) return P.arcane[1];
    if (y < 136) return P.rose[0];
    if (y < 148) return P.ember[1];
    return P.gold[1];
  }

  function paintSky(p, t) {
    for (var y = 0; y < 156; y++) for (var x = 0; x < W; x++) {
      var c = skyColor(y);
      var band = y > 20 && y < 140;
      if (band && p.dith(x, y, ((y % 24) / 28) + 0.15)) {
        c = y < 52 ? P.night[1] : y < 78 ? P.night[2] : y < 104 ? P.night[3] : y < 122 ? P.arcane[2] : y < 136 ? P.rose[1] : P.ember[2];
      }
      p.px(x, y, c);
    }
    var stars = [[12, 8], [28, 18], [46, 6], [70, 14], [88, 4], [110, 16], [132, 9], [158, 5], [176, 19], [198, 7], [220, 13], [244, 4], [268, 17], [292, 8], [318, 15], [340, 6], [362, 12], [22, 30], [54, 36], [96, 28], [140, 34], [188, 26], [230, 32], [276, 24], [330, 30], [370, 22], [16, 48], [80, 44], [150, 50], [210, 42], [300, 46], [350, 40]];
    stars.forEach(function (s, i) {
      var tw = ((t / 8 + i * 3) | 0) % 7;
      p.px(s[0], s[1], tw === 0 ? P.steel[3] : tw < 3 ? P.steel[2] : P.night[3]);
      if (tw === 0 && i % 4 === 0) { p.px(s[0] - 1, s[1], P.steel[1]); p.px(s[0] + 1, s[1], P.steel[1]); p.px(s[0], s[1] - 1, P.steel[1]); }
    });
  }

  function cloud(p, x, y, w, h, shade) {
    for (var oy = 0; oy < h; oy++) for (var ox = 0; ox < w; ox++) {
      var nx = (ox - w / 2) / (w / 2), ny = (oy - h / 2) / (h / 2);
      if (nx * nx + ny * ny * 1.4 > 1) continue;
      var lit = ox < w * 0.45 && oy < h * 0.45;
      var c = lit ? P.steel[2] : (oy > h * 0.65 ? P.steel[0] : shade);
      if (p.dith(x + ox, y + oy, 0.35) && !lit) c = P.steel[1];
      p.px(x + ox, y + oy, c);
    }
  }

  function paintClouds(p, t) {
    var layers = [
      { y: 38, v: 0.12, s: 1, col: P.steel[1] },
      { y: 62, v: 0.22, s: 1.3, col: P.steel[2] },
      { y: 88, v: 0.34, s: 1.6, col: P.ocean[2] },
    ];
    layers.forEach(function (L, li) {
      var drift = ((t * L.v) | 0) % (W + 80);
      for (var i = 0; i < 5; i++) {
        var x = ((i * 86 + li * 30 - drift) % (W + 80) + (W + 80)) % (W + 80) - 40;
        cloud(p, x, L.y + (i % 2) * 4, Math.round(28 * L.s), Math.round(10 * L.s), L.col);
      }
    });
  }

  function paintMountains(p) {
    for (var x = 0; x < W; x++) {
      var h1 = 118 + Math.round(Math.sin(x * 0.035) * 10 + Math.sin(x * 0.11) * 6 + ((x * 13) % 7) - 3);
      var h2 = 128 + Math.round(Math.sin(x * 0.05 + 1.2) * 8 + Math.sin(x * 0.17) * 4);
      for (var y = h1; y < 150; y++) {
        var c = y < h1 + 3 ? P.steel[0] : (p.dith(x, y, 0.4) ? P.ink[2] : P.ink[1]);
        if (x < 90 || x > 300) c = y < h1 + 2 ? P.night[3] : c;
        p.px(x, y, c);
      }
      for (var y2 = h2; y2 < 154; y2++) p.px(x, y2, y2 < h2 + 2 ? P.ink[2] : P.ink[0]);
      p.px(x, h1, P.steel[1]);
    }
  }

  function paintCitadel(p, t) {
    var cx = 192, base = 132;
    for (var y = 78; y < base; y++) {
      var w = Math.round(10 + (y - 78) * 0.55);
      for (var x = cx - w; x <= cx + w; x++) {
        var edge = x === cx - w || x === cx + w;
        var c = edge ? P.steel[0] : (x < cx ? P.steel[1] : P.ink[2]);
        if ((y - 78) % 6 === 0) c = P.ink[1];
        p.px(x, y, c);
      }
    }
    p.rect(cx - 6, 58, cx + 6, 80, P.steel[1]);
    p.rect(cx - 4, 50, cx + 4, 58, P.steel[2]);
    for (var i = 0; i < 18; i++) {
      var a = i / 18 * Math.PI * 2 + t * 0.02;
      p.px(cx + Math.cos(a) * 16, 70 + Math.sin(a) * 8, i % 2 ? P.arcane[3] : P.ocean[2]);
    }
    [[-18, 96], [14, 100], [-8, 112], [10, 118]].forEach(function (w) {
      p.rect(cx + w[0], w[1], cx + w[0] + 3, w[1] + 4, ((t / 10) | 0) % 2 ? P.gold[2] : P.gold[1]);
    });
    for (var r = 0; r < 70; r++) {
      var gx = cx - 28 + (r % 14) * 4, gy = 54 + Math.floor(r / 14) * 10;
      if (p.dith(gx, gy + ((t / 6) | 0), 0.45)) p.px(gx, gy, P.gold[3]);
    }
    for (var beam = -3; beam <= 3; beam++) {
      for (var by = 52; by < 150; by++) {
        var bx = cx + beam * 6 + Math.round((by - 52) * beam * 0.08);
        if (p.dith(bx, by, 0.28)) p.px(bx, by, beam === 0 ? P.gold[3] : P.arcane[3]);
      }
    }
    p.px(cx, 46, P.gold[3]); p.px(cx, 47, P.ocean[3]); p.px(cx - 1, 48, P.arcane[2]); p.px(cx + 1, 48, P.arcane[2]);
  }

  function paintSea(p, t) {
    for (var y = 148; y < 188; y++) for (var x = 0; x < W; x++) {
      var wave = Math.sin((x + t * 0.8) * 0.08 + y * 0.2);
      var c = y < 158 ? P.ocean[0] : y < 170 ? P.ocean[1] : P.night[1];
      if (wave > 0.45) c = P.ocean[2];
      if (wave > 0.8) c = P.ocean[3];
      if (p.dith(x, y, 0.25) && wave < 0) c = P.night[0];
      var reflect = Math.abs(x - 192) < 22 && y < 168;
      if (reflect && p.dith(x, y + ((t / 5) | 0), 0.5)) c = P.gold[2];
      p.px(x, y, c);
    }
    for (var x2 = 0; x2 < W; x2++) {
      var mist = 146 + Math.round(Math.sin(x2 * 0.07 + t * 0.03) * 2);
      if (p.dith(x2, mist, 0.55)) p.px(x2, mist, P.steel[2]);
    }
  }

  function paintAirship(p, t) {
    var x = 40 + ((t * 0.35) % 300), y = 72 + Math.round(Math.sin(t * 0.05) * 3);
    p.rect(x, y + 6, x + 28, y + 12, P.umber[1]);
    p.rect(x + 2, y + 7, x + 26, y + 10, P.earth[2]);
    p.rect(x + 4, y, x + 24, y + 7, P.steel[1]);
    p.rect(x + 6, y + 1, x + 22, y + 4, P.steel[2]);
    p.rect(x + 10, y + 8, x + 14, y + 10, P.gold[2]);
    p.px(x + 27, y + 8, P.ember[2]);
    p.rect(x + 2, y + 12, x + 6, y + 14, P.steel[0]);
    p.rect(x + 22, y + 12, x + 26, y + 14, P.steel[0]);
    p.px(x + 8, y + 3, P.ocean[3]);
  }

  function paintMotes(p, t) {
    for (var i = 0; i < 28; i++) {
      var x = (i * 37 + ((t * (0.2 + (i % 5) * 0.05)) | 0)) % W;
      var y = 200 - ((t * (0.4 + (i % 3) * 0.1) + i * 17) % 180);
      p.px(x, y, i % 3 ? P.gold[2] : P.arcane[3]);
      if (i % 4 === 0) p.px(x, y - 1, P.gold[3]);
    }
  }

  function paintCrest(p, t) {
    var cx = 192, cy = 46;
    for (var a = 0; a < 64; a++) {
      var ang = a / 64 * Math.PI * 2 + t * 0.01;
      var r = 22 + ((a % 8) === 0 ? 2 : 0);
      p.px(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.72, a % 2 ? P.gold[1] : P.gold[2]);
    }
    for (var i = 0; i < 8; i++) {
      var an = i / 8 * Math.PI * 2;
      p.px(cx + Math.cos(an) * 18, cy + Math.sin(an) * 13, P.ocean[2]);
    }
    // wings
    for (var w = 0; w < 16; w++) {
      p.px(cx - 10 - w, cy - 2 + (w >> 2), P.steel[2]);
      p.px(cx - 10 - w, cy - 1 + (w >> 2), P.steel[1]);
      p.px(cx + 10 + w, cy - 2 + (w >> 2), P.steel[1]);
      p.px(cx + 10 + w, cy - 1 + (w >> 2), P.steel[0]);
    }
    // crystal
    for (var cy2 = -10; cy2 <= 10; cy2++) {
      var hw = 6 - Math.abs(cy2) / 2;
      for (var cx2 = -hw; cx2 <= hw; cx2++) {
        var lit = cx2 < 0 && cy2 < 0;
        p.px(cx + cx2, cy + cy2, lit ? P.ocean[3] : (cx2 > 1 ? P.arcane[1] : P.arcane[2]));
      }
    }
    p.px(cx - 1, cy - 6, P.steel[3]);
    // greatsword
    p.rect(cx - 1, cy - 20, cx + 1, cy + 16, P.steel[2]);
    p.rect(cx, cy - 20, cx, cy + 16, P.steel[3]);
    p.rect(cx - 6, cy + 8, cx + 6, cy + 10, P.gold[1]);
    p.rect(cx - 2, cy + 10, cx + 2, cy + 16, P.gold[0]);
    p.px(cx, cy - 21, P.gold[3]);
    if (((t / 12) | 0) % 2) p.px(cx + 2, cy - 4, P.gold[3]);
  }

  function drawText(p, text, x, y, fill, shadow, scale) {
    scale = scale || 1;
    var cx = x;
    for (var i = 0; i < text.length; i++) {
      var g = FONT[text[i]] || FONT[' '];
      for (var row = 0; row < 7; row++) for (var col = 0; col < 5; col++) {
        if (g[row][col] !== '1') continue;
        for (var sy = 0; sy < scale; sy++) for (var sx = 0; sx < scale; sx++) {
          p.px(cx + col * scale + sx + scale, y + row * scale + sy + scale, shadow);
          p.px(cx + col * scale + sx, y + row * scale + sy, fill);
          if (sx === 0 && sy === 0) p.px(cx + col * scale, y + row * scale, P.gold[3]);
        }
      }
      cx += 6 * scale;
    }
    return cx;
  }

  function paintTitle(p) {
    // Title lettering is drawn in HTML so EN/JA stay sharp at ×3 scale.
    void p;
  }

  function paint(ctx, t) {
    t = t || 0;
    var p = painter(ctx);
    ctx.clearRect(0, 0, W, H);
    paintSky(p, t);
    paintClouds(p, t);
    paintMountains(p);
    paintSea(p, t);
    paintCitadel(p, t);
    paintAirship(p, t);
    paintMotes(p, t);
    paintCrest(p, t);
    paintTitle(p);
    for (var y = 188; y < H; y++) for (var x = 0; x < W; x++) {
      p.px(x, y, p.dith(x, y, 0.3) ? P.ink[1] : P.ink[0]);
    }
  }

  window.Title = { W: W, H: H, paint: paint };
})();
