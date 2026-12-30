// Decorative scenes use the same native pixels as the town. No game state or random rolls.
(function () {
  G.classicIllustration = function (kind) {
    var spec = {
      tavern: [166, 64, paintTavern],
      strategy: [116, 68, paintStrategy],
      forge: [204, 60, paintForge],
    }[kind];
    var preview = G.el('canvas');
    preview.width = spec[0]; preview.height = spec[1];
    spec[2](preview.getContext('2d'));
    return preview;
  };
  G.illustration = function (kind) {
    var c = G.el('canvas', 'px story-art art-' + kind);
    c.width = 768; c.height = 432;
    c.style.width = { tavern: '468px', strategy: '338px', forge: '434px' }[kind];
    c.setAttribute('aria-hidden', 'true');
    G.stageArt(c, kind, G.classicIllustration(kind));
    return c;
  };

  // The Last Lantern. Native 166 × 64 pixels. All marks sit on the pixel grid.
  function paintTavern(ctx) {
    var colors = {
      k: '08081c', i: '1a1428', s: '3a3450', u: '6a6488', v: '2a1e44', b: '142070', B: '2a3c9c', l: '6a80e0',
      d: '4a2a18', w: '6c4028', a: 'a06840', A: 'c89068', L: 'e8b890', m: '9a7018', g: 'e0b040', G: 'ffe090',
      R: '9a2a20', r: 'e05a38', o: 'ff9a70', W: 'fff6d0', p: 'a03860', P: 'e06088', j: '9a68e0', J: 'd0a8ff',
      f: '2c5020', F: '4c8038', h: '80b060', c: '4890e0', C: '90d0ff', t: '1f8a3c'
    };
    function rect(x, y, w, h, c) { ctx.fillStyle = '#' + colors[c]; ctx.fillRect(x, y, w, h); }
    function dot(x, y, c) { rect(x, y, 1, 1, c); }
    function oval(x, y, w, h, c) {
      for (var j = -h; j <= h; j++) {
        var q = Math.floor(w * Math.sqrt(1 - j * j / ((h + 0.3) * (h + 0.3))));
        rect(x - q, y + j, 2 * q + 1, 1, c);
      }
    }
    function draw(x, y, pattern) {
      pattern.split('/').forEach(function (r, j) { for (var n = 0; n < r.length; n++) if (r[n] !== '.') dot(x + n, y + j, r[n]); });
    }
    function wax(x, y) {
      draw(x, y, '..o/.oG/.GWG/.GW/.dW/.WL/.GA/.GLA/.LL/.gw/gmga');
    }
    ctx.save();
    // Timber frame and floorboards reflecting the light of the fire.
    rect(0, 0, 166, 64, 'i');
    for (var y = 2; y < 38; y += 5) { rect(0, y, 166, 4, 'd'); rect(0, y, 166, 1, 'w'); }
    for (y = 38; y < 64; y += 4) {
      rect(0, y, 166, 3, 'd'); rect(10, y, 43, 3, 'w'); rect(21, y, 21, 1, y < 50 ? 'A' : 'a');
      for (var x = (y * 5) % 37; x < 166; x += 38) { rect(x, y, 1, 3, 'i'); rect(x + 1, y, 8, 1, 'w'); }
    }
    [1, 48, 112, 160].forEach(function (x) {
      rect(x, 0, 6, 39, 'i'); rect(x + 1, 0, 3, 37, 'w'); rect(x + 1, 7, 1, 24, 'a');
      for (var y = 0; y < 13; y++) rect(x + (x > 80 ? y - 14 : 13 - y), y, 4, 1, 'i');
      [12, 32].forEach(function (y) { rect(x, y, 5, 3, 's'); dot(x + 1, y + 1, 'A'); });
    });
    rect(0, 0, 166, 4, 'i'); rect(0, 2, 166, 1, 'w');
    [51, 112].forEach(function (x) { rect(x, 6, 1, 20, 'a'); dot(x, 12, 'G'); });
    // A crescent over the distant keep, through a stone arch.
    rect(61, 11, 45, 22, 'i'); oval(83, 13, 22, 12, 'i');
    oval(83, 14, 19, 11, 'u'); oval(83, 14, 18, 10, 'B'); rect(65, 13, 37, 17, 'B');
    ['l', 'j', 'P', 'o'].forEach(function (c, i) { rect(65, 12 + 2 * i, 37, 2, c); });
    draw(72, 7, '..GW/.WG/WG../WG.../.WG..G/..GGG'); draw(86, 9, 'G...C......W/.......C');
    for (x = 65; x < 102; x++) {
      y = 17 + Math.round(2 * Math.cos(x * 0.53) + Math.sin(x * 1.07));
      rect(x, y, 1, 27 - y, 'B'); rect(x, y + 4, 1, 26 - y, 'b');
    }
    rect(72, 16, 5, 1, 'o'); rect(76, 17, 5, 1, 'o');
    draw(85, 10, '......p/...i..R/..isi.i/..iii.i/.iiiiiis/.sssssii.i/.siGsiiiii/.ssssiisss/.iiisisGss/.iiisisiss/iiiiiiiiii');
    [66, 69, 71, 76, 79, 94, 98, 101].forEach(function (x) { draw(x - 2, 19 + (x % 4), '..i/.iii/..i/.iii/iiiii/.iii/iiiii'); });
    [70, 82, 96].forEach(function (x) { rect(x, x === 82 ? 4 : 9, 2, x === 82 ? 26 : 21, 'i'); });
    rect(65, 14, 37, 1, 'i'); dot(70, 14, 'u'); dot(82, 14, 'u'); dot(96, 14, 'u'); rect(62, 29, 42, 2, 'a'); rect(63, 30, 40, 1, 'd');
    [0, 1].forEach(function (side) {
      for (var j = 0; j < 28; j++) {
        var n = Math.abs(j - 16), w = 5 + Math.floor(n * n / 28), x = side ? 110 - w : 57;
        rect(x, 2 + j, w, 1, 'i'); rect(x + 1, j + 2, w - 2, 1, 'R');
        dot(x + 2, j + 2, 'p'); if (w > 8) dot(x + 5, j + 2, 'r');
        if (j === 16 || j === 17) rect(x, j + 2, w, 1, j === 16 ? 'g' : 'm');
        var fold = Math.floor(Math.abs(j - 16) / 3);
        dot(side ? x + w - 3 - fold : x + 2 + fold, j + 2, j === 16 || j === 17 ? 'G' : 'r');
        if (j === 16) dot(x + 2, j + 2, 'W');
      }
    });
    draw(60, 18, 'g/gg/.g/.m/.g/ggg/gmg'); draw(106, 18, '.g/gg/g/m/g/ggg/gmg');
    // Rubble chimney, mantel and an open fire.
    rect(7, 0, 40, 39, 'i');
    for (y = 0; y < 38; y += 5) for (x = 8 + (y % 2) * 2; x < 43; x += 9) {
      rect(x, y, 8, 4, (x + y) % 3 ? 's' : 'w'); rect(x, y, 6, 1, 'u'); dot(x, y + 1, 'A');
    }
    rect(5, 13, 44, 5, 'i'); rect(5, 13, 44, 2, 'a'); rect(7, 15, 40, 2, 'd');
    rect(6, 13, 12, 1, 'L'); rect(37, 13, 10, 1, 'L');
    wax(9, 2); wax(41, 3);
    draw(22, 1, 'gggggggggg/gRRRooRRRm/gRRRGGRRRm/gRRgWWgRRm/gGgGWWGgGm/gRRgWWgRRm/gRRRGGRRRm/.gRRGGRRm/..gRRRRm/...gRRm/....gm');
    oval(27, 29, 15, 10, 'd'); oval(27, 30, 13, 10, 'i'); rect(14, 29, 27, 10, 'i');
    for (var i = 0; i < 11; i++) {
      var a = i * Math.PI / 10, px = 25 + Math.round(15 * Math.cos(a)), py = 27 - Math.round(10 * Math.sin(a));
      rect(px, py, 4, 4, 'w'); rect(px, py + 2, 4, 2, 'a'); rect(px, py + 3, 3, 1, 'A');
    }
    [31, 35].forEach(function (y) {
      [9, 40].forEach(function (x) { rect(x, y, 5, 3, 'w'); rect(x, y + 1, 4, 2, 'a'); rect(x === 9 ? 13 : 40, y, 1, 3, 'o'); });
    });
    oval(27, 32, 12, 5, 'd');
    oval(27, 35, 11, 6, 'R'); oval(27, 36, 9, 5, 'r');
    draw(18, 21, '..........r/.........rr/....r....ro/...rr...roo.....r/...ro..roo.....r/...oo..roo..r..rr/r.rGo.rooG..or.ro/rrrGoooGGG.rooroo/roGGGoGGGGrooGoGr/roGWGGGWGGGoGGGGr/roGWWGWWWGGGGWGGor/.oGWWWWWGGGWWWGGo/..GGWWWWWWWWWWGG');
    rect(16, 35, 23, 2, 'd'); rect(20, 35, 15, 1, 'o'); rect(7, 38, 39, 3, 's'); rect(9, 38, 35, 1, 'A');
    draw(17, 35, '..oRrorR...RroorrR/.dRddRRdRwRRdRRddi/.wiidddiRRdiiddid/.AAArrooooroaaaAAL');
    draw(17, 22, '....g......o/..r..........r/...............o/.o/.................g');
    [7, 12, 17].forEach(function (x) { oval(x, 42, 3, 2, 'i'); oval(x, 42, 2, 1, 'a'); dot(x, 42, 'd'); });
    [25, 20, 28, 31, 19].forEach(function (x, i) { rect(x, 41 + i * 4, 8 - i, 1, i === 0 ? 'o' : i < 3 ? 'A' : 'a'); });
    // An apothecary's shelves. Brass stoppers, books, speckled glass.
    rect(119, 4, 40, 32, 'k'); rect(121, 6, 36, 29, 'i');
    [14, 24, 34].forEach(function (y) { rect(118, y, 42, 3, 'd'); rect(118, y, 42, 1, 'a'); });
    function vial(x, y, hi, lo) {
      draw(x, y, '..mm/..Cu/..Cs/.Cssu/Cxxxxu/CHxxxu/.xxxu'.replace(/x/g, lo).replace('H', hi));
    }
    vial(124, 7, 'h', 't'); vial(131, 7, 'J', 'j'); vial(141, 17, 'G', 'r'); vial(149, 17, 'C', 'B');
    [0, 1, 2, 3, 4].forEach(function (n) {
      var x = 122 + n * 3, h = 5 + n % 3;
      rect(x, 24 - h, 2, h, ['R', 'F', 'a', 'p', 'B'][n]); dot(x, 25 - h, 'g'); dot(x, 22, 'A');
    });
    draw(140, 4, '......m.......m/......d.......m/.....fFw.....fF/....ffhFm...fFhF/....FFFf....fffFF/...FhhFfF...FhFFF/....hfhf.....hFfF/....f.F......F.F/......f');
    [123, 132, 145].forEach(function (x) { draw(x, 29, '.AmmmA/GmggmAGg/marRmadg/maRRmaa/.wddw'); });
    // Banded cask and its cork.
    oval(150, 44, 11, 13, 'i'); oval(150, 45, 9, 11, 'w');
    [143, 147, 152, 156].forEach(function (x) { rect(x, 36, 1, 18, 'd'); rect(x + 1, 36, 1, 17, 'a'); });
    [39, 49].forEach(function (y) { rect(140, y, 21, 3, 's'); rect(142, y, 12, 1, 'u'); dot(146, y + 1, 'L'); });
    oval(150, 35, 8, 2, 'a'); oval(150, 35, 6, 1, 'd'); rect(146, 33, 3, 2, 'g');
    draw(130, 46, '.wAAwAAA/.LLAAAAaa/.iwwwwiiid/..dddddd/....wwwwww');
    // Woven rug. Turned chairs sit behind the rim of the table.
    oval(83, 59, 66, 12, 'i'); oval(83, 59, 64, 11, 'R'); oval(83, 59, 61, 10, 'm'); oval(83, 59, 58, 9, 'v');
    [23, 129].forEach(function (p) {
      for (var n = 0; n < 17; n++) {
        var j = p + n, y = 57 - Math.round(Math.sqrt(Math.max(0, 3600 - (j - 83) * (j - 83))) / 8);
        draw(j, y + 1, n % 4 === 1 ? './g/./p' : 'R/./p');
      }
    });
    function chair(x, y) {
      oval(x, y + 5, 9, 6, 'i'); rect(x - 9, y + 6, 19, 20, 'i');
      oval(x, y + 6, 7, 5, 'a'); rect(x - 7, y + 6, 15, 8, 'a');
      oval(x, y + 7, 5, 4, 'R'); rect(x - 5, y + 7, 11, 7, 'R');
      draw(x - 2, y + 4, '..g/.gGg/gGGGg/.gGg/..g');
      [x - 9, x + 7].forEach(function (p) { rect(p, y + 2, 3, 21, 'd'); rect(p, y + 3, 1, 16, 'a'); draw(p, y + 1, '.G./Ggg/.m.'); });
    }
    chair(46, 26); chair(81, 23); chair(118, 26);
    for (var tile = 53; tile < 110; tile += 7) draw(tile, 60, '..s/.sps/spgps/.sps');
    [51, 109].forEach(function (x) { rect(x, 48, 6, 15, 'i'); rect(x + 1, 48, 2, 13, 'w'); });
    oval(83, 48, 44, 12, 'i'); oval(83, 46, 43, 12, 'd'); oval(83, 44, 44, 12, 'w');
    oval(83, 43, 44, 12, 'A'); oval(83, 43, 42, 11, 'a'); oval(79, 42, 33, 9, 'A');
    [34, 38, 43, 48, 52].forEach(function (y) {
      var d = y === 34 || y === 52 ? 23 : 38;
      rect(83 - d, y, d * 2, 1, 'w'); rect(83 - d + 3, y + 1, 12, 1, 'L');
    });
    draw(56, 52, '....wwww......dd........./........wwwwwaaa......./.................awwaaaa');
    draw(88, 54, '........aaa.......waw/waaaaww...wwda');
    [56, 81, 106].forEach(function (x) { rect(x, x === 81 ? 56 : 54, 4, 1, 'a'); });
    // Folded trail map. A broken red line winds between the lake and peaks.
    oval(84, 46, 26, 6, 'w');
    for (y = 0; y < 14; y++) {
      x = 64 - Math.floor(y * 0.48); rect(x, 36 + y, 40 + y, 1, 'm');
      rect(x + 1, 36 + y, 38 + y, 1, y === 13 ? 'L' : 'G'); rect(x + 14, y + 36, 1, 1, 'L');
    }
    draw(64, 35, '....LLL..........LLLLLLL/.LWWGGGGGLLLLLLLWWWWWWWGLLLLLLGGGGLLLLww');
    draw(58, 47, '...L............................L..........L/..LWWGGGGGGGGGWLLGGGGGWWWWGGGGGGLLGGGGGWWWGGGGGLLLL/LLLGGGLLLLLLGGLLAGGGGGLLLLLLLLLLLLLLLGGGLAAAAAAwwwww');
    draw(63, 37, '...........F/..........FhF/.........FhFFF/........FhhFFFhF/..cccc...F..h/..cCCcc....RR..RR/.cCCCCcc.RR....../..ccCCCc......RR./...cccc.....R/...cc....RR');
    draw(81, 38, '....mm.......F...F/..mmWmm.....FhF.FhF/.mWamamm...FFFFFhFFF/maaammmaa....f..f.f/..............R.R/..RR.RR..RR....R/..........RR..R.R');
    draw(98, 42, '..R/.RRR/RgWgR/.RRR/..R'); draw(58, 45, '..WgWL/.WWGWg/.WLLGm/.WmGa/.mggd');
    [56, 108].forEach(function (x) { oval(x + 2, 39, 6, 2, 'd'); wax(x, 29); });
    draw(47, 39, '..GGGG/..WAAAWW/.uumusuu/.aAAawmA/.wAawm.w/.aAAamwa/.ssuuus/.ddddd');
    draw(111, 37, '........C/......CWC/.....CWCc/....CWcc/....CcC/...CC/..u/.s/ggm/ivi/uBi/iii');
    draw(128, 38, '...ddwdddw/..wAAaAAAw/.waAAaaaaa/.dwwwwwwww/..GGGLLGAw/..LLAAALaw/.ddddddddd');
    chair(40, 49); chair(124, 49);
    // Foreground candles and deep indigo silhouettes frame the room.
    oval(7, 63, 17, 8, 'k'); oval(7, 60, 16, 5, 'd'); oval(7, 58, 16, 4, 'w');
    rect(3, 57, 14, 1, 'a'); rect(6, 58, 9, 1, 'A');
    wax(5, 45); wax(10, 48); oval(162, 65, 17, 8, 'k'); vial(155, 51, 'h', 't');
    ctx.restore();
  }

  // The crossing at Moonwatch. All marks are drawn at 116 × 68 native pixels.
  function paintStrategy(ctx) {
    var palette = {
      k: '08081c', i: '1a1428', s: '3a3450', v: '6a6488', n: '0a1148', b: '142070', u: '2a3c9c', l: '6a80e0',
      t: '6c7890', a: 'a8b4c8', w: 'e0e8f0', W: 'ffffff', r: '9a2a20', R: 'e05a38', h: 'ff9a70',
      f: '2c5020', g: '4c8038', G: '80b060', L: 'c8e8a0', o: '9a7018', y: 'e0b040', Y: 'ffe090', X: 'fff6d0',
      c: '2458a8', C: '4890e0', B: '90d0ff', A: 'd8f0ff', d: '4a2a18', m: '6c4028', e: 'a07848', p: 'c8a070'
    };
    var previous = ctx.fillStyle;
    function box(x, y, w, h, color) {
      if (x >= 116 || y >= 68 || x + w <= 0 || y + h <= 0) return;
      var left = Math.max(0, x), top = Math.max(0, y);
      ctx.fillStyle = '#' + palette[color];
      ctx.fillRect(left, top, Math.min(116, x + w) - left, Math.min(68, y + h) - top);
    }
    function mark(x, y, color) { box(x, y, 1, 1, color); }
    function sprite(x, y, rows) {
      rows.split('/').forEach(function (row, j) {
        for (var i = 0; i < row.length; i++) if (row[i] !== '.') mark(x + i, y + j, row[i]);
      });
    }
    function oval(x, y, w, h, color) {
      for (var i = -h; i <= h; i++) {
        var r = Math.round(w * Math.sqrt(1 - i * i / (h * h)));
        box(x - r, y + i, 2 * r + 1, 1, color);
      }
    }
    // Moonlit planks and a warm pool around the candle.
    box(0, 0, 116, 68, 'i');
    for (var y = 0; y < 68; y += 11) {
      box(0, y, 116, 1, 'k'); box(0, y + 1, 116, 1, 's');
      for (var j = 0; j < 12; j++) box((y * 5 + j * 23) % 110, y + 2 + j % 8, 2 + j % 7, 1, j % 3 ? 's' : 'k');
    }
    oval(13, 18, 21, 16, 'd'); oval(13, 18, 16, 12, 'm'); oval(13, 18, 9, 8, 'e');
    [[3,10],[4,23],[13,5],[20,2],[1,13],[11,3],[18,8],[5,18]].forEach(function (p) { mark(p[0],p[1],'e'); });
    // Vellum. The edges bow and the sea bleeds into the paper border.
    for (var x = 19; x <= 97; x++) {
      var step = Math.floor((x - 16) / 10), top = 8 + [0,0,1,1,0,0,-1,-1,0][step];
      var base = 58 + [1,1,0,-1,-1,0,1,1,0][step];
      box(x + 3, top + 2, 1, base - top + 4, 'k');
      box(x, top - 1, 1, base - top + 4, 'd');
      box(x, top, 1, base - top, 'p'); box(x, top, 1, 1, 'X');
      box(x, top + 1, 1, base - top - 3, 'Y'); mark(x, base, 'e');
      if (x < 22 || x > 93) continue;
      box(x, top + 3, 1, base - top - 7, 'o');
      box(x, top + 4, 1, base - top - 9, 'B');
      if (!(x % 7)) { mark(x, top + 2, 'o'); mark(x, base - 3, 'o'); }
    }
    for (var i = 0; i < 49; i++) sprite(24 + i * 23 % 65, 14 + i * 13 % 36, i % 3 ? '.A./A.A' : 'CC.');
    // A tiny ship in the channel.
    sprite(82,13,'....d..../...XdX.../..XXdXX../.XXXdXXX./.XYYdYY../....d..../dmmmmmmmd/.dddmddd./..AAAAA..');
    // Double-inked coast, then the ochre foothills.
    var coast = [[38,18,6,2],[46,20,8,2],[38,23,8,4],[35,25,6,3],[46,27,11,6],[66,30,19,6],[72,26,9,5],
      [82,34,3,4],[71,36,11,4],[62,41,10,7],[69,45,9,4],[60,47,5,1],[44,40,9,7],[36,39,8,7],[36,34,5,4],[44,33,6,6],[52,33,9,4]];
    ['A','c','e','Y'].forEach(function (col, i) {
      coast.forEach(function (p) { oval(p[0], p[1], p[2] + 3 - i, p[3] + 3 - i, col); });
    });
    sprite(57,20,'.cc../cLLc/.cc.'); sprite(82,45,'.cc../cYYc/.cc.');
    [[34,17],[51,22],[47,28],[54,36],[44,38],[31,39],[41,32],[72,42],[47,45],[60,46],[75,34],[80,29]].forEach(function (p) {
      sprite(p[0], p[1], 'p.X/.p.');
    });
    function pine(x, y) { sprite(x, y, '..f../.fGf./.fgg./fGGgf/.fgf./..dep'); }
    [[35,22],[31,25],[37,25],[42,25],[55,28],[50,26],[50,30],[61,41],[66,43],[70,41],[75,38],[77,41]].forEach(function (v) { pine(v[0],v[1]); });
    function peak(x, y) { sprite(x, y, '.....s...../....sWs..../...sWwas.../..sWwaats../..sptsats../.sYpetvtts./.spsetstvs./sppsetvsivs'); }
    peak(37, 15); peak(43, 17); peak(32, 19);
    // The pass curves past a village, through the trees and up to the gate.
    [[35,42],[38,43],[41,43],[44,42],[47,40],[51,39],[54,40],[57,41],[59,39],[59,36],[61,34],[64,35],[67,36],[70,34]]
      .forEach(function (v) { box(v[0],v[1],2,2,'r'); mark(v[0],v[1],'R'); });
    function pin(x, y) { sprite(x,y,'.rrr./rXXXr/rXRXr/rXXXr/.rrr.'); }
    pin(33,40); pin(47,37);
    sprite(31,32,'..rrr.../.rRhhrr./rRRRRrrr/dddddddd/.XYpYa../.XdmYa../.Ydmpp../.ddddd..');
    sprite(37,34,'..r.../.rRr../rRRrrr/.YpYa./.YdYa./.dddd.');
    // Moonwatch, with lapis tile roofs and gold-lit arrow slits.
    oval(71,32,11,2,'o'); oval(70,31,11,2,'m');
    function tower(x,y,h) {
      box(x,y,7,h,'i'); box(x+1,y,5,h-1,'v'); box(x+1,y,3,h-1,'w');
      for (var level = 2; level < h-2; level += 4) {
        box(x+2,y+level,2,3,'s'); box(x+2,y+level+1,1,2,'Y'); mark(x+5,y+level+1,'t');
      }
      sprite(x-1,y-7,'....n..../...nln.../...ncb.../..nClbn../..nCubn../.nClubbn./.nluubun./nnnnnnnnn/.waaattv.');
    }
    tower(67,16,15); tower(60,23,10); tower(75,22,11);
    sprite(66,24,'ii.ii.ii.i/iwiawiaiai/iwwwaaavvi/iaaaaaavvi/iwaiiivaai/iwidddivvi/iwidydivvi/iwidddivvi/iiiiiiiiii');
    sprite(70,2,'iy......./iRRrr..rr/iRhRRrrR./iRRRRRRr./irrr..rrr/i......../i........');
    // Rolled edges show a curled cut end.
    function roll(x,y) {
      'imYXYpeomd'.split('').forEach(function (color,i) { box(x+i,y,1,53,color); });
      sprite(x,y-3,'...mmmm.../.mppYYpem./meYXXXXYem/mYXYYYYpom');
      sprite(x,y+50,'mYXYYYYpom/meppYYpeom/.mmdmmmdd./..dYpeod../...dodm.../....dd....');
    }
    roll(15,7); roll(92,7);
    // Brass compass with a fixed ruby needle.
    oval(99,50,14,13,'k'); oval(97,48,13,13,'d'); oval(97,48,12,12,'y');
    oval(97,48,11,11,'X'); oval(98,49,11,11,'o'); oval(97,48,10,10,'m');
    oval(97,48,9,9,'n'); oval(97,48,8,8,'b');
    for (var i = 0; i < 16; i++) mark(97+Math.round(8*Math.cos(i*Math.PI/8)),48+Math.round(8*Math.sin(i*Math.PI/8)),'Y');
    sprite(90,41,'.......a...R.../.......a..Rh.../.......a.RhR.../.......aRhr..../.......Rhr...../......Rhr....../.....ayoyaa..../aaaaaaoXoaaaaaa/.....ayoyaa..../.....ABc......./....ABc......../...ABc.a......./..ABc..a......./..Bc...a......./..B....a.......');
    sprite(86,37,'..X../..X../XXXXX/..X../..X..');
    // Candle and brass saucer.
    oval(10,29,11,4,'i'); oval(10,28,10,4,'o'); oval(10,27,10,3,'Y'); oval(10,27,8,2,'m');
    sprite(6,7,'....h..../...hY..../...RYh.../..hYYR.../..YXYRh../.hYXXYR../.RYWXXR../..RYYR.../...id..../...id....');
    sprite(5,16,'..YYYYYY../.YXppppYp./.XXYdmeYp./.XXXXXYYe./.XXYXXXpe./.XYXYXpYe./.XYXYYpYe./.XXYYYppe./.XYYYYppe./.XYYYYppe./.XYYYYppe./.YYYYYpee./..eeeeee..');
    mark(13,6,'Y'); mark(5,16,'Y'); mark(6,17,'Y');
    // An ink pen laid across the near edge.
    for (var i = 0; i < 39; i++) {
      var yy = 64-Math.floor(i/5);
      box(25+i,yy-1,1,5,'k'); box(25+i,yy,1,3,i < 6 || i === 32 || i === 34 ? 'y':'b');
      mark(25+i,yy,i < 6 || i === 32 || i === 34 ? 'X':'l');
    }
    sprite(64,55,'..mmm..../.oYYXYYo./oYYYoommd/oyommm.../.mm......');
    ctx.fillStyle = previous;
  }

  // Midnight at the smithy. One unit is one native pixel on the 204 × 60 canvas.
  function paintForge(ctx) {
    var original = ctx.fillStyle;
    var ink = '#100d23', wood = '#472034', red = '#a23932', gold = '#ffb339', cream = '#fff6b4';
    var violet = '#302040', dusk = '#22203f', steel = '#526188', ice = '#a3eaff';
    function r(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
    function line(x, y, a, b, w, color) {
      var n = Math.max(Math.abs(a - x), Math.abs(b - y), 1);
      for (var i = 0; i <= n; i++) r(Math.round(x + i * (a - x) / n), Math.round(y + i * (b - y) / n), w, w, color);
    }
    function arc(x, y, a, b, color) {
      for (var j = -b; j <= b; j++) {
        var w = Math.round(a * Math.sqrt(1 - j * j / (b * b)));
        r(x - w, y + j, 2 * w + 1, 1, color);
      }
    }
    function star(x, y, color) { r(x - 1, y, 3, 1, color); r(x, y - 2, 1, 5, color); r(x, y, 1, 1, '#ffffff'); }
    function stamp(x, y, palette, rows) {
      rows.forEach(function (row, j) {
        for (var i = 0; i < row.length; i++) if (palette[row[i]]) r(x + i, y + j, 1, 1, palette[row[i]]);
      });
    }
    // Stone wall and heavy wooden braces, with warm light from the left.
    r(0, 0, 204, 60, ink);
    var stone = ['#442339', '#392039', '#36213e', '#2d1c39', '#242041', dusk];
    for (var y = 1; y < 46; y += 6) for (var x = -(y % 12 < 6 ? 5 : 0); x < 204; x += 14) {
      var color = stone[Math.min(5, Math.floor(Math.abs(x - 45) / 21) + (x + y * 7) % 3)];
      r(x + 1, y, 12, 5, color); r(x, y + 1, 14, 3, color); r(x + 2, y + 1, 4, 1, '#492641');
    }
    [3, 74, 105, 140, 191].forEach(function (post) {
      r(post, 0, 7, 46, ink); r(post + 1, 0, 4, 46, wood); r(post + 1, 0, 1, 46, '#83313b');
      [9, 32].forEach(function (h) { r(post - 1, h, 9, 4, ink); r(post, h, 7, 2, violet); r(post + 1, h, 1, 1, steel); });
    });
    line(110, 0, 138, 24, 5, ink); line(111, 0, 139, 24, 2, wood);
    // A cool blue window behind a shelf of potions.
    arc(169, 20, 20, 20, ink); r(149, 20, 41, 20, ink);
    arc(169, 20, 17, 17, steel); arc(169, 20, 16, 16, '#22287e');
    ['#33428f', '#455dba', '#598bdd', '#8ce7ff'].forEach(function (c, i) { r(153, 16 + i * 5, 33, 5, c); });
    arc(176, 12, 5, 5, '#ecffff'); arc(178, 10, 4, 5, '#22287e');
    star(161, 15, ice); r(165, 8, 1, 1, ice); r(178, 20, 1, 1, ice);
    for (var k = 153; k < 186; k++) {
      var ridge = 21 + Math.round(4 * Math.sin(k * 0.41)) + (k % 4 === 1 ? 1 : 0);
      r(k, ridge, 1, 36 - ridge, '#304581'); r(k, ridge, 1, 1, '#78afe6');
      r(k, 27 + k % 3, 1, 8, '#202654');
    }
    [157, 164, 182].forEach(function (x, i) {
      for (var j = 0; j < 11; j++) { var n = Math.floor((j - j % 3 / 2) / 3); r(x - n, 20 + i + j, 2 * n + 1, 1, ink); }
    });
    r(168, 3, 3, 33, ink); r(152, 18, 35, 2, ink); r(147, 35, 44, 3, ink); r(148, 35, 42, 1, steel);
    // Oven stones and the arched firebox.
    r(17, 0, 55, 46, ink);
    for (y = 0; y <= 42; y += 7) for (x = 18; x < 68; x += 13) {
      r(x, y, 12, 6, y < 14 ? '#532332' : '#793131'); r(x + 1, y, 9, 1, '#ad4634'); r(x + 1, y + 5, 10, 1, wood);
    }
    r(15, 4, 59, 4, ink); r(17, 4, 54, 1, '#c15838');
    arc(44, 32, 25, 23, '#ce5730'); arc(44, 32, 24, 22, '#8c3631');
    for (var i = 0; i <= 10; i++) {
      var a = Math.PI * i / 10;
      line(44 + Math.round(Math.cos(a) * 18), 32 - Math.round(Math.sin(a) * 16),
        44 + Math.round(Math.cos(a) * 25), 32 - Math.round(Math.sin(a) * 23), 1, wood);
    }
    arc(44, 32, 19, 17, '#ff902e'); r(25, 32, 39, 10, '#ff902e');
    arc(44, 32, 18, 16, wood); r(26, 32, 37, 10, red);
    arc(44, 32, 16, 14, '#651628'); r(28, 30, 33, 12, '#ae2420');
    var fire = ['#fc4216', '#ff8115', '#ffbe25', '#fff856', '#fffed7'];
    [31, 38, 46, 54, 59].forEach(function (x, i) {
      var high = [11, 16, 20, 14, 8][i];
      for (var j = 0; j < high; j++) {
        var w = Math.floor(5 * j / high), p = x + Math.round(Math.sin(j * 0.48 + x) * 2);
        for (var n = 0; n <= w; n++) r(p - w + n, 40 - high + j, 2 * (w - n) + 1, 1, fire[n]);
      }
    });
    r(28, 39, 33, 3, gold); r(34, 38, 21, 3, cream); r(39, 10, 10, 5, '#cb6033'); r(41, 10, 6, 1, gold);
    r(15, 41, 59, 6, ink); r(16, 41, 57, 1, '#ff7f22'); r(17, 42, 55, 2, '#9a4333');
    // Swords in the rack.
    r(79, 9, 26, 3, ink); r(80, 9, 24, 1, red);
    [86, 97].forEach(function (x, i) {
      r(x - 2, 3, 5, 28, ink); r(x - 1, 4, 3, 7, red); r(x - 1, 3, 3, 2, gold);
      r(x - 5, 10, 11, 3, ink); r(x - 4, 10, 9, 1, gold); r(x - 1, 10, 3, 2, '#ff6733');
      r(x - 1, 13, 3, 15 - 3 * i, steel); r(x - 1, 13, 1, 16 - 3 * i, '#ffcca5'); r(x, 14, 1, 16 - 3 * i, ice);
    });
    // A scarred tabletop with a pool of reflected furnace light.
    r(0, 47, 204, 13, wood);
    for (y = 47; y < 60; y += 5) {
      r(0, y, 204, 1, ink); r(0, y + 1, 204, 1, '#66303d'); r(20, y + 1, 56, 1, '#ab4631');
      for (x = 1; x < 202; x += 11) r(x, y + 2 + (x * 5 + y) % 2, 2 + x % 6, 1, x > 17 && x < 76 ? '#d76632' : violet);
    }
    // Anvil with a long horn, cool bevels and a glowing billet on top.
    arc(99, 54, 31, 3, ink); r(85, 48, 28, 7, '#742634'); r(86, 49, 7, 6, '#aa4531');
    [87, 94, 98, 104, 110].forEach(function (x) { r(x, 50, 1, 5, wood); });
    var metal = [ink, dusk, '#394269', steel, '#87a1bf', ice, '#de6338', gold, cream];
    stamp(64, 32, metal, [
      '              00000000000000000000000000000000000','            07788888887777775444444444444444444450',
      '           077777777777777773333333333333333333340','00000000000666666666666666666633333333333333333340',
      ' 0877777777777777777777777777555555555555555555550','  06666666666666666666222222223333333333333333330',
      '     0666666666666666211111111222222222222222000','        0666666666662211110111222222222222000',
      '            000000066221111111222222220000','                  00662211111012222200',
      '                    0662111101122200','                     0622111111220',
      '                     0622111111220','                    066211111112220',
      '                   06621111111112220','                  0676662222222222340',
      '                 067777777777744444450','                 066666622222222222230',
      '                 000000000000000000000'
    ]);
    line(56, 26, 87, 31, 3, ink); line(57, 26, 86, 31, 1, '#f6a254');
    r(78, 30, 25, 4, red); r(85, 30, 18, 3, '#ff7a21'); r(93, 30, 9, 2, cream); r(87, 33, 15, 1, gold);
    // Smith’s hammer, angled over the glowing end.
    line(107, 22, 139, 39, 5, ink); line(108, 23, 139, 40, 3, '#8c3b33'); line(110, 23, 139, 39, 1, '#eb8551');
    line(139, 39, 137, 43, 3, ink); line(139, 40, 138, 42, 1, gold);
    stamp(97, 12, metal, [
      '             0000','            0554400','           0543344400','          054230334450',
      '         054230022340','        054230012230','       053220011220','      006662211120',
      '    0077776661110','   0544367766110','  0542333666610',' 0542333322660',
      '0642222222110',' 06762222110','   06762210','     06760','       00'
    ]);
    // Cut crystal, potion bottles and runes on the right.
    r(146, 45, 58, 3, ink); r(147, 45, 57, 1, steel);
    function bottle(x, y, base, mid, light) {
      stamp(x, y, [ink, steel, base, mid, light, cream, gold], [
        '  06660','  01110','   010','  01010',' 0100010','014444410','013333320','014333320',' 0122220','  00000'
      ]);
    }
    bottle(152, 36, '#0a5963', '#0ba78f', '#84ffb9'); bottle(165, 36, '#702179', '#ce47af', '#ffadf5');
    stamp(176, 23, [ink, '#3f2380', '#3754c4', '#398de1', '#54d6ec', '#d1ffff'], [
      '      0','     040','    05420','   0554320','  055543320',' 05554433320',' 04444444420',
      ' 02345423220',' 02345423220',' 02345423220',' 02345423220',' 02345423220',' 02345423110',
      ' 01245423110',' 01245423110',' 01235422110',' 01135422100','  012342110','   0112210'
    ]);
    r(176, 42, 13, 3, ink); r(177, 42, 11, 1, gold); star(178, 31, ice); star(189, 28, '#567efc');
    // A handful of sparks, chain links and loose tools near the viewer.
    [8, 131, 199].forEach(function (x) {
      for (var j = 0; j < 4 + x % 3; j++) stamp(x, j * 6 - 1, [ink, steel, '#9f674f'], [' 000',' 010','01020','01020',' 010',' 000']);
    });
    line(0, 51, 23, 29, 4, ink); line(1, 52, 23, 30, 2, '#a54633'); line(2, 51, 23, 30, 1, gold);
    line(17, 24, 29, 35, 6, ink); line(17, 25, 30, 36, 4, steel); line(17, 24, 30, 35, 1, ice);
    line(20, 29, 31, 39, 1, '#e97136'); r(30, 36, 3, 3, gold);
    [23, 31, 55, 60, 75, 92, 104, 114, 134, 145].forEach(function (x) {
      var y = 12 + x * 7 % 19; r(x, y, 1, 2, '#ff6533'); r(x + 3, y + 4, 1, 1, gold);
    });
    star(51, 17, gold); star(76, 23, gold); star(93, 27, cream); star(122, 20, gold);
    line(126, 55, 150, 48, 3, ink); line(127, 55, 149, 48, 1, ice);
    line(127, 49, 150, 54, 3, ink); line(127, 49, 149, 54, 1, steel); r(138, 51, 2, 2, gold);
    [15, 45, 61, 153, 162, 187].forEach(function (x) {
      var y = 49 + x % 7; r(x, y, 7, 4, ink); r(x + 1, y, 5, 2, red); r(x + 1, y, 4, 1, gold); r(x + 2, y, 1, 1, cream);
    });
    ctx.fillStyle = original;
  }
}());
