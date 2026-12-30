// Moonwatch from the guild terrace. A local seed keeps the view stable
// across visits without consuming gameplay rolls.
(function () {
  var cache = Object.create(null);
  G.classicBackdrop = function (kind) {
    if (!cache[kind]) {
      var layer = document.createElement('canvas');
      layer.width = 384; layer.height = 216;
      paint(layer.getContext('2d'), kind);
      cache[kind] = layer;
    }
    return cache[kind];
  };
  G.paintBackdrop = function (kind) {
    var cv = G.el('canvas', 'px');
    cv.width = 960; cv.height = 540;
    cv.style.cssText = 'position:absolute;left:0;top:0;width:1152px;height:648px';
    cv.setAttribute('aria-hidden', 'true');
    var art = { vault: 'vault', board: 'terrace', tavern: 'tavern', forge: 'forge', warroom: 'strategy' }[kind] || 'guild';
    G.stageArt(cv, art, G.classicBackdrop(kind), kind !== 'board' && kind !== 'vault');
    G.sceneEl.appendChild(cv);
  };

  function paint(ctx, kind) {
    var seed = 109;
    function rand(n) { seed = (seed * 16807) % 2147483647; return seed % n; }
    function r(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x | 0, y | 0, w | 0, h | 0); }
    function oval(x, y, a, b, color) {
      for (var i = -b; i <= b; i++) {
        var half = Math.round(a * Math.sqrt(1 - i * i / (b * b)));
        r(x - half, y + i, half * 2 + 1, 1, color);
      }
    }
    function spark(x, y, c) { r(x - 1, y, 3, 1, c); r(x, y - 2, 1, 5, c); r(x, y, 1, 1, '#fff'); }
    var ink = '#08081c', dark = '#1a1428', shade = '#3a3450', grey = '#6a6488';
    var brass = '#9a7018', gold = '#e0b040', light = '#ffe090', cream = '#fff6d0', red = '#9a2a20';
    var vault = kind === 'vault', sky = ['#090d35', '#11194c', '#1f2b70', '#314394', '#5859ac', '#9378bc', '#dfa2ad'];
    var mx = vault ? 254 : 314, my = vault ? 85 : 51;
    r(0, 0, 384, 216, sky[0]);
    for (var i = 1; i < sky.length; i++) {
      r(0, i * 18, 384, 216, sky[i]);
      for (var j = 0; j < 384; j += 2) {
        r(j, i * 18 - 1, 1, 1, sky[i]);
        if (rand(3) === 1) r(j + 1, i * 18 - 2, 1, 1, sky[i]);
      }
    }
    for (i = 0; i < 126; i++) {
      var x = rand(384), y = rand(88);
      if (i % 15 === 0) spark(x, y, '#a8b4e0');
      else r(x, y, 1, 1, i % 3 ? '#8a94d8' : cream);
    }
    // Halo, lunar seas and streaks of high cloud.
    oval(mx, my, 24, 24, '#5466bd'); oval(mx, my, 20, 20, '#7586df');
    oval(mx, my, 17, 17, '#bddeff'); oval(mx, my, 15, 15, '#fffaea');
    oval(mx + 4, my - 2, 9, 11, '#e0e8f0'); oval(mx, my - 5, 9, 8, '#fffaea');
    oval(mx - 6, my + 7, 2, 2, '#e0e8f0'); oval(mx - 8, my + 3, 1, 1, '#e0e8f0');
    for (i = 0; i < 16; i++) {
      x = rand(402) - 16; y = rand(51) + 42;
      if (Math.abs(x - mx) < 48 && y < my + 10) continue;
      for (j = 0; j < 5; j++) {
        var w = rand(12) + 4;
        r(x + j * 6, y - j % 3, w, 2, '#777bca');
        r(x + 2 + j * 6, y + 1 - j % 3, w - 3, 1, '#b6a2db');
      }
    }
    r(mx - 31, my + 10, 29, 1, '#c1bce8'); r(mx - 25, my + 12, 17, 1, '#c1bce8');
    // Far ridge, cliffs and the pines on the opposite shore.
    for (j = 0; j < 3; j++) {
      var ridge = ['#524f92', '#343572', '#1f214c'][j];
      for (x = 0; x < 384; x++) {
        y = 96 + j * 11 + 9 * Math.sin(x / 19 + j) + 5 * Math.cos(x / 8 - j) + rand(3);
        r(x, y, 1, 132 - (y | 0), ridge);
        if (!j && x % 4) r(x, y, 1, 1 + rand(3), '#998bca');
        if (j === 2 && x % 3 === 0) { r(x, y - 3, 1, 6, ridge); r(x - 1, y, 3, 6, ridge); }
      }
    }
    function tower(cx, top, width, flag) {
      var h = width * 2 + 5, base = top + h;
      r(cx - width, base, width * 2, 132 - base, ink);
      r(cx - width + 1, base, width * 2 - 2, 130 - base, '#383867');
      r(cx - width + 1, base, width - 2, 130 - base, '#24204c');
      r(cx + width - 2, base, 1, 130 - base, '#8479b4');
      for (var k = base + 4; k < 124; k += 10) {
        for (var l = cx - width + 3; l < cx + width - 1; l += 4) {
          r(l - 1, k, 3, 5, ink);
          if (rand(4)) { r(l, k, 1, 4, gold); r(l, k + 1, 1, 2, cream); }
        }
        r(cx - width, k + 6, width * 2, 1, dark);
      }
      for (k = 0; k <= h; k++) {
        var a = Math.floor(k * k * (width + 2) / (h * h));
        r(cx - a, top + k, a * 2 + 1, 1, ink);
        r(cx, top + k, a, 1, k % 3 ? '#36367b' : '#555192');
        r(cx + a, top + k, 1, 1, '#b2a4df');
      }
      r(cx - width - 1, base + 1, 2 * width + 2, 2, ink);
      r(cx, top - 4, 1, 5, brass); r(cx, top - 4, 1, 1, light);
      if (flag) {
        r(cx - 1, top - 3, 8, 4, red); r(cx + 6, top - 2, 6, 3, '#e05a38');
        r(cx + 1, top - 3, 6, 1, gold); r(cx + 9, top, 4, 1, sky[2]);
      }
    }
    var city = vault ? 97 : 277;
    tower(city - 10, 74, 7); tower(city + 8, 64, 8);
    tower(city, 48, 10, true); tower(city - 17, 84, 6); tower(city + 18, 81, 6, true);
    tower(city - 5, 86, 9); tower(city + 8, 92, 7);
    // Viaduct between the hill and the far bank.
    for (i = 0; i < 4; i++) {
      x = city + 24 + i * 16;
      for (j = -8; j < 8; j++) {
        var arch = Math.floor(Math.sqrt(Math.max(0, 49 - j * j)));
        r(x + j, 114, 1, arch ? 12 - arch : 18, dark);
      }
      r(x - 8, 113, 16, 1, grey); r(x - 8, 111, 1, 2, gold);
    }
    for (i = 0; i < 160; i++) r(rand(384), 125 + rand(7), 1 + rand(2), 1, i % 4 ? brass : light);
    r(0, 132, 384, 55, '#252d69');
    for (i = 0; i < 500; i++) {
      x = rand(384); y = rand(42) + 132;
      var glint = Math.abs(x - mx) < (y - 125) / 2;
      r(x, y, rand(10) + 1, 1, glint ? ['#a7c0fa', cream, '#6a80e0'][i % 3] : [sky[3], sky[1], '#494988'][i % 3]);
    }
    for (i = 0; i < 65; i++) r(city + rand(44) - 22, 132 + rand(17), rand(5) + 1, 1, i % 3 ? '#97649b' : gold);

    function lamp(cx, base) {
      for (var k = 0; k < base - 12; k += 4) {
        r(cx - 1, k, 3, 3, dark); r(cx, k + 1, 1, 4, brass);
      }
      ctx.save();
      ctx.globalAlpha = 0.16;
      [23, 17, 12].forEach(function (size) { oval(cx, base, size, size, '#ff9a38'); });
      ctx.restore();
      oval(cx, base - 10, 3, 3, dark);
      r(cx - 7, base - 7, 15, 16, ink); r(cx - 5, base - 6, 11, 13, '#e05a38');
      r(cx - 4, base - 5, 9, 11, gold); r(cx - 2, base - 5, 5, 10, cream);
      r(cx - 3, base - 6, 1, 13, brass); r(cx + 3, base - 6, 1, 13, brass);
      [-8, 7].forEach(function (dy) {
        r(cx - 8, base + dy, 17, 3, dark); r(cx - 7, base + dy, 15, 1, gold);
        r(cx - 4, base + dy, 8, 1, light);
      });
      r(cx - 3, base + 10, 7, 2, brass); r(cx - 1, base + 12, 3, 3, gold);
    }
    // Stone balustrade and polished floor.
    r(0, 172, 384, 44, ink);
    for (i = 0; i < 5; i++) {
      y = 174 + i * 9;
      for (x = -rand(40); x < 384; x += 42) {
        r(x, y, 41, 8, i % 2 ? dark : '#241e38'); r(x + 1, y, 40, 1, shade);
      }
    }
    for (x = 4; x < 384; x += 24) {
      r(x, 157, 7, 16, ink); r(x + 1, 157, 2, 16, shade);
      r(x - 2, 159, 11, 2, dark); r(x - 2, 170, 11, 2, shade);
    }
    r(0, 153, 384, 6, ink); r(0, 153, 384, 1, grey); r(0, 154, 384, 2, shade);
    if (kind === 'board') {
      for (i = 0; i < 5; i++) {
        x = i % 2 ? 378 - rand(12) : rand(26);
        for (j = 0; j < 8; j++) {
          y = 58 + i * 10 + j * 10;
          for (var k = 0; k < 17; k++) {
            w = Math.floor(k * (6 + j) / 17);
            r(x - w, y + k, w * 2 + 1, 1, '#101733');
            if (k % 3) r(x - w, y + k, 2, 1, '#25405c');
          }
        }
      }
      lamp(350, 61); lamp(38, 63);
      return;
    }
    // A pair of fluted pillars, each with the guild's star pennant.
    for (i = 0; i < 2; i++) {
      ctx.save();
      if (i) { ctx.translate(384, 0); ctx.scale(-1, 1); }
      r(0, 0, 48, 173, ink);
      for (j = 0; j < 18; j++) {
        r(0, j * 10, 45, 9, j % 3 ? dark : '#282239');
        r(j % 2 ? 10 : 22, j * 10, 2, 10, ink);
      }
      for (j = 0; j < 92; j++) {
        w = 60 + Math.floor(118 * Math.pow(1 - j / 92, 2));
        r(40, j, w - 40, 1, ink); r(w - 8, j, 6, 1, shade); r(w - 2, j, 1, 1, grey);
      }
      r(36, 77, 30, 101, ink); r(38, 84, 26, 90, shade);
      for (j = 0; j < 4; j++) {
        x = 40 + j * 6; r(x, 84, 3, 90, '#282239'); r(x + 3, 84, 1, 90, grey);
      }
      [76, 84, 165, 172].forEach(function (h) {
        r(32, h, 38, 8, ink); r(33, h + 1, 36, 5, shade);
        r(33, h + 1, 36, 1, grey); r(35, h + 4, 32, 1, brass);
      });
      for (j = -14; j <= 14; j++) {
        var length = 63 - Math.abs(j);
        r(51 + j, 0, 1, length, gold);
        r(51 + j, 0, 1, length - 3, Math.abs(j) < 10 ? '#7b2336' : '#491c32');
      }
      for (j = -10; j <= 10; j++) {
        w = Math.floor(7 / (Math.abs(j) + 1));
        r(51 - w, 33 + j, 2 * w + 1, 1, gold);
      }
      spark(51, 33, light); lamp(22, 92);
      ctx.restore();
    }
    if (!vault) return;
    // Raised dais, carpet and a shut coffer. No false loot or claim button.
    for (i = 0; i < 4; i++) {
      w = 66 + 13 * i; y = 159 + i * 9;
      r(192 - w, y, 2 * w, 10, ink); r(193 - w, y, 2 * w - 2, 4, grey);
      r(193 - w, y + 1, 2 * w - 2, 2, shade); r(193 - w, y + 5, 2 * w - 2, 3, dark);
    }
    for (i = 0; i < 48; i++) {
      w = 39 + Math.floor(i / 2);
      r(192 - w, 159 + i, w * 2, 1, i % 9 < 4 ? red : '#541d34');
      r(195 - w, 159 + i, 2, 1, gold); r(187 + w, 159 + i, 2, 1, gold);
    }
    oval(192, 161, 46, 5, dark);
    oval(192, 128, 35, 21, ink); r(157, 127, 71, 33, ink);
    for (i = 0; i < 15; i++) {
      w = 25 + Math.min(8, i); r(192 - w, 109 + i, w * 2 + 1, 1, ['#a06840', '#c89068', '#6c4028'][Math.floor(i / 5)]);
    }
    for (i = 0; i < 4; i++) {
      r(159, 132 + i * 6, 67, 5, '#6c4028'); r(159, 132 + i * 6, 67, 1, '#a06840');
    }
    [162, 171, 207, 216].forEach(function (cx) {
      r(cx, 111, 7, 48, dark); r(cx + 1, 112, 5, 46, brass); r(cx + 2, 113, 3, 42, gold);
      [115, 120, 137, 151].forEach(function (h) { r(cx + 2, h, 2, 2, dark); r(cx + 2, h, 1, 1, cream); });
    });
    [124, 130, 155].forEach(function (h) {
      r(158, h, 69, 4, brass); r(159, h, 67, 2, gold); r(159, h, 67, 1, light);
    });
    for (i = -12; i <= 12; i++) {
      w = 12 - Math.abs(i);
      r(192 - w, 132 + i, 1 + w * 2, 1, dark);
      if (w > 1) r(194 - w, 132 + i, w * 2 - 3, 1, i < 0 ? light : gold);
    }
    oval(192, 130, 3, 3, ink); r(191, 132, 3, 6, ink);
    for (i = 0; i < 30; i++) {
      x = 192 + (i % 2 ? 1 : -1) * (34 + rand(27)); y = 159 + rand(6);
      for (j = 0; j <= rand(6); j++) {
        r(x - 4, y - 2 * j, 8, 2, brass); r(x - 4, y - 2 * j, 7, 1, gold); r(x - 3, y - 2 * j, 2, 1, light);
      }
    }
    spark(167, 111, cream); spark(222, 126, cream); spark(143, 153, cream); spark(243, 158, light);
  }
}());
