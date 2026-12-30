// Stage lighting and actor cues for Moonwatch. All coordinates use the
// painting's own grid. Only the actors move. The camera stays on the room.
(function () {
  var sin = Math.sin, round = Math.round, circle = Math.PI * 2;
  var gold = '#ffd16b', cream = '#fff6d0', blue = '#aff6ff';
  function pixel(c, x, y, w, h, colour) {
    c.fillStyle = colour; c.fillRect(round(x), round(y), w, h);
  }
  function glow(c, x, y, radius, colour, amount) {
    c.save();
    var light = c.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, colour); light.addColorStop(1, colour + '00');
    c.globalAlpha = amount; c.globalCompositeOperation = 'lighter';
    c.fillStyle = light; c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    c.restore();
  }
  function flash(c, x, y, strength, colour) {
    if (strength <= 0) return;
    var n = 1 + round(strength * 4);
    glow(c, x, y, n * 3, colour, strength * .55);
    pixel(c, x - n, y, n * 2 + 1, 1, colour);
    pixel(c, x, y - n - 1, 1, n * 2 + 3, colour);
    pixel(c, x - 1, y - 1, 3, 3, '#fff');
  }
  function jewels(c, t, points) {
    points.forEach(function (a, i) {
      flash(c, a[0], a[1], Math.pow(Math.max(0, sin(t * 2.1 + i * 7.93)), 16), i % 2 ? cream : blue);
    });
  }
  function fire(c, t, x, y, w) {
    glow(c, x, y, w * 1.85, '#ff712b', .34 + sin(t * 8) * .055 + sin(t * 13) * .04);
    for (var i = 0; i < 21; i++) {
      var phase = (t * (.42 + .07 * (i % 6)) + i * .79) % 1;
      var a = x + (i * 33 % w) - w / 2 + sin(i + phase * 7) * 6;
      var b = y - phase * w * (1.15 + .09 * (i % 5));
      pixel(c, a, b, i % 2 + 1, 2, phase < .38 ? cream : phase < .79 ? gold : '#e86032');
    }
  }
  function candle(c, t, x, y) {
    var flicker = sin(t * 8 + x) + sin(t * 13 + y) * .4;
    glow(c, x, y, 29 + flicker * 3, '#ffac42', .43 + flicker * .09);
    pixel(c, x + flicker, y - 3, 2, 6, cream);
  }

  // Hand-indexed sprite cells. Each seat uses its own width and baseline so
  // the speaker can nod without revealing a neighbour or moving the table.
  var seats = [[0,203],[206,210],[421,223],[648,222],[875,219]];
  function table(c, t, people) {
    fire(c, t, 68, 231, 84);
    [[178,249],[199,277],[601,267],[619,270],[679,86],[692,74],[708,87]].forEach(function (p) { candle(c, t, p[0], p[1]); });
    jewels(c, t, [[423,70],[472,89],[397,214],[263,85],[634,194],[107,84],[547,102],[122,204]]);
    if (people.naturalWidth) {
      var speaker = Math.floor(t / 3) % seats.length;
      seats.forEach(function (cell, i) {
        var x = [211,296,383,470,557][i], y = [277,272,270,272,277][i];
        var width = round(cell[1] * .39), phase = t % 3;
        var nod = speaker === i && phase < 1.9 ? 4 * sin(phase * 6) : 0;
        var dy = round(sin(t * 2.5 + i * 2) + nod * .7);
        glow(c, x, y - 50, 65, speaker === i ? gold : '#6885fa', speaker === i ? .32 : .1);
        var left = x - round(width / 2);
        // Overlap at the shoulders. The forearms and resting hands never
        // move below the table edge when a speaker nods.
        c.drawImage(people, cell[0], 50, cell[1], 155, left, y - 103 + dy, width, 62);
        c.drawImage(people, cell[0], 195, cell[1], 135, left, y - 45, width, 54);
      });
    }
    trace(c, t, [[301,318],[327,317],[353,303],[385,306],[414,292],[440,296],[469,289]], 4);
  }
  function trace(c, t, points, speed) {
    var u = t / speed % 1 * (points.length - 1);
    var i = Math.floor(u), a = points[i], b = points[i + 1];
    var x = round(a[0] + (b[0] - a[0]) * (u - i)), y = round(a[1] + (b[1] - a[1]) * (u - i));
    glow(c, x, y, 22, '#ffad19', .75); flash(c, x, y, 1, cream);
  }
  function route(c, t) {
    candle(c, t, 34, 138); candle(c, t, 69, 225);
    jewels(c, t, [[653,320],[607,57],[390,354],[423,187],[719,246],[535,384]]);
    trace(c, t, [[117,352],[129,338],[182,321],[207,286],[268,287],[295,270],[320,269],
      [352,262],[360,230],[395,216],[410,200],[464,198],[469,165],[523,158],[559,151],[588,106]], 8);
  }
  // The sheet ends just below the belt. Both boots stay on the same
  // floor tiles through all four swings, behind the sword and anvil.
  function stance(c) {
    var ink = '#1c1020', brass = '#edaa51';
    function shape(colour, points) {
      c.fillStyle = colour; c.beginPath();
      for (var j = 0; j < points.length; j += 2) c.lineTo(points[j], points[j + 1]);
      c.closePath(); c.fill();
    }
    function boot(x, y) {
      c.save(); c.translate(x, y);
      shape(ink, [4,0,43,0,44,9,41,14,42,33,45,49,45,58,33,60,28,58,22,60,-13,60,-17,55,-15,47,-9,42,6,34,7,13,3,9]);
      shape('#65352b', [7,3,39,3,39,32,42,49,40,54,-13,54,-12,48,10,34,11,11]);
      shape('#392033', [24,8,39,9,38,30,41,38,32,40,41,43,41,54,18,54,21,47,15,41,28,37,16,33,30,29,18,26]);
      shape('#a6532c', [9,3,17,4,17,27,25,31,12,31,9,35,12,22,12,13]);
      shape('#a75a35', [-12,50,-7,45,3,42,14,44,16,50,12,52,-11,52]);
      shape('#d7803c', [-10,47,6,43,13,46,2,45,-9,50]);
      shape(ink, [6,2,43,1,41,13,8,15]);
      shape('#9e502e', [7,4,41,3,39,9,8,12]);
      pixel(c, 7, 3, 32, 2, brass); pixel(c, 7, 4, 2, 6, cream);
      pixel(c, 25, 4, 9, 8, brass); pixel(c, 27, 5, 5, 5, ink);
      pixel(c, 27, 7, 4, 1, gold); pixel(c, 12, 16, 2, 11, '#dd8235');
      pixel(c, -12, 54, 50, 1, '#c57a44'); pixel(c, -9, 46, 7, 2, brass);
      pixel(c, 39, 16, 1, 13, '#8770aa');
      c.restore();
    }
    c.fillStyle = '#110b24a0'; c.beginPath(); c.ellipse(522, 367, 97, 10, 0, 0, circle); c.fill();
    shape(ink, [486,255,562,254,575,288,576,305,569,329,533,329,519,292,507,325,465,325,460,297]);
    shape('#46304a', [483,265,527,267,509,304,502,321,469,316,463,296]);
    shape('#70404a', [485,266,514,282,482,295,502,301,478,309,493,315,466,311,463,295]);
    shape('#d78447', [489,260,468,293,464,302,463,295,482,266]);
    shape('#38273d', [519,279,557,259,573,289,572,306,564,324,535,324]);
    shape('#694052', [525,285,539,280,555,302,543,300,562,311,539,308,532,302]);
    shape('#8e6884', [565,276,573,289,572,302,569,303]);
    boot(462, 309); boot(535, 311);
    // Leather apron with a stitched hem and a folded edge in the firelight.
    shape(ink, [484,257,563,257,572,298,542,305,520,303,516,296,513,303,468,298]);
    shape('#683321', [486,258,560,258,568,296,544,302,523,300,516,285,511,300,472,296]);
    shape('#a3532c', [486,258,509,259,498,279,497,297,473,295]);
    shape('#3e2024', [521,259,537,259,545,297,538,287,535,296]);
    shape('#412024', [553,259,560,259,568,296,550,300,557,289]);
    shape('#e98c3c', [485,260,492,260,474,295,472,296]);
    // Thin folds, edge highlights and leather grain break up the flat fills.
    for (var n = 0; n < 930; n++) {
      var dx = (n * 37 + Math.floor(n * n / 13)) % 77, dy = n * 43 % 99;
      var leg = dx < 38 ? -7 : 10;
      if (dy > 42 && dx % 38 > 31) continue;
      pixel(c, 486 + dx + (dy > 42 ? leg : 0), 262 + dy, n % 3 + 1, 1, n % 3 ? '#19092733' : '#feb24c36');
    }
    shape('#d37e36', [560,260,564,260,571,292,567,286]);
    shape('#cd7135', [478,292,489,271,484,291]);
    shape('#401e22', [511,266,510,285,498,296]);
    for (var i = 0; i < 22; i++) pixel(c, 476 + i * 4, 292 + 5 * sin(i / 8), 2, 1, '#d38a44');
  }
  // Four separate poses anchored at the smith's belt. The last cell places
  // the head of the hammer on the blade. Only then do the sparks fly.
  var strikes = [[0,254,286],[259,208,274],[519,211,274],[765,329,292]];
  function smith(c, t, body) {
    fire(c, t, 121, 235, 94);
    candle(c, t, 302, 63); candle(c, t, 537, 54);
    jewels(c, t, [[455,159],[729,147],[472,310],[752,172],[291,215],[408,101]]);
    if (!body.naturalWidth) return;
    var phase = t % 2.25;
    var frame = phase < .5 ? 0 : phase < .88 ? 1 : phase < 1.21 ? 2 :
      phase < 1.34 ? 1 : phase < 1.44 ? 0 : phase < 1.86 ? 3 : 0;
    var pose = strikes[frame];
    stance(c);
    c.save(); c.translate(863, 0); c.scale(-1, 1);
    c.drawImage(body, pose[0], 0, pose[1], 327, pose[2], 53, round(pose[1] * .64), 209);
    c.restore();
    // A sloping tool strap covers the join even in the leaning pose.
    c.save(); c.translate(482, 257); c.rotate(.056);
    pixel(c, 0, -3, 84, 12, '#231229');
    pixel(c, 1, -2, 81, 8, '#592a22');
    pixel(c, 3, -2, 76, 1, '#bd7240');
    pixel(c, 3, 5, 78, 1, '#7b3930');
    for (var pin = 6; pin < 78; pin += 13) pixel(c, pin, 1, 2, 2, '#daa45b');
    pixel(c, 47, -4, 14, 14, '#271023');
    pixel(c, 48, -3, 12, 12, '#b6662c');
    pixel(c, 48, -3, 11, 2, gold); pixel(c, 48, -2, 2, 9, '#ffbf52');
    pixel(c, 51, 0, 7, 6, '#392133'); pixel(c, 54, 2, 6, 2, '#edaa51');
    c.restore();
    // Restore the near lip and base of the anvil over the far boot.
    c.save(); c.beginPath(); c.moveTo(432, 269); c.lineTo(493, 267);
    c.lineTo(493, 278); c.lineTo(429, 300); c.lineTo(427, 336);
    c.lineTo(464, 345); c.lineTo(470, 380); c.lineTo(420, 380);
    c.closePath(); c.clip(); c.drawImage(G.artImage('forge'), 0, 0); c.restore();
    var u = phase - 1.44;
    if (u >= 0 && u < .65) {
      glow(c, 378, 257, 75, '#ffa12c', .66 * (1 - u / .65));
      for (var i = 0; i < 34; i++) {
        var x = 378 + 155 * sin(i * 33) * u, y = 257 - (95 + i % 8 * 24) * u + 280 * u * u;
        if (y < 264) pixel(c, x, y, 2, 3, i % 2 ? cream : gold);
      }
    }
    glow(c, 378, 261, 59, '#ff852d', .25 + sin(t * 4) * .08);
  }
  function terrace(c, t) {
    candle(c, t, 889, 201);
    jewels(c, t, [[427,40],[651,63],[568,111],[874,196],[242,63],[800,269],[360,14],[738,135]]);
    for (var i = 0; i < 80; i++) {
      var u = (t * .31 + i * .776) % 1;
      var x = (i * 37 % 560) + 338, y = 260 + (i * 23) % 87;
      c.globalAlpha = .54 * sin(u * Math.PI);
      pixel(c, x + u * 22, y, 2 + i % 9, 1, x > 822 ? gold : blue);
    }
    c.globalAlpha = 1;
    for (i = 0; i < 23; i++) pixel(c, 764 + i % 11 + (i % 3) * 3, 205 + (t * 84 + i * 21) % 40, 1, 5, '#b6ddff');
  }
  function guard(c, t, sprite, x, flip) {
    if (!sprite.naturalWidth) return;
    c.save(); c.translate(x, 435); if (flip) c.scale(-1, 1);
    c.fillStyle = '#0a0b2988'; c.beginPath(); c.ellipse(0, 1, 55, 7, 0, 0, circle); c.fill();
    c.drawImage(sprite, -69, -197, 138, 207);
    var gleam = Math.pow(Math.max(0, sin(t * 1.75 + x)), 12);
    flash(c, -42, -160, gleam, cream);
    glow(c, 0, -120, 45, '#ff954c', .14 + .06 * sin(t * 4 + x));
    c.restore();
  }
  function treasury(c, t, sentry) {
    [79,97,114,845,863,882].forEach(function (x) { candle(c, t, x, x === 97 || x === 863 ? 239 : 252); });
    glow(c, 92, 148, 72, '#ff9526', .25 + .07 * sin(t * 5));
    glow(c, 867, 148, 72, '#ff9526', .25 + .07 * sin(t * 5 + 1));
    jewels(c, t, [[102,345],[396,325],[795,364],[545,379],[860,407],[60,423],[486,313],[107,395],[888,302],[138,353],[448,395]]);
    guard(c, t, sentry, 262, true); guard(c, t, sentry, 697, false);
  }

  function assembly(c, t, members) {
    fire(c, t, 39, 232, 32); fire(c, t, 920, 232, 32);
    glow(c, 480, 106, 112, '#ffb955', .2 + .08 * sin(t * 2));
    jewels(c, t, [[477,108],[350,149],[781,190],[168,294],[792,178],[140,165]]);
    for (var i = 0; i < 23; i++) {
      var x = (i * 239) % 950 + 18 * sin(t + i), y = (i * 133 + t * 24) % 488;
      pixel(c, x, y, 3, 2, i % 3 ? '#cfb6ff' : cream);
    }
    members.forEach(function (poses, i) {
      var split = members.length > 8 ? Math.ceil(members.length / 2) : 0;
      var rear = i < split, count = rear ? split : members.length - split;
      var seat = rear ? i : i - split;
      var spacing = Math.min(split ? (rear ? 106 : 122) : 134, Math.floor(930 / count));
      var x = round(480 + (seat - (count - 1) / 2) * spacing);
      var y = (split ? (rear ? 342 : 480) : 439) + round(18 * sin((seat + 1) * Math.PI / (count + 1)));
      c.fillStyle = '#11133095'; c.beginPath(); c.ellipse(x, y, spacing * .38, 9, 0, 0, circle); c.fill();
      var greeting = (t + i * 1.67) % 11 > 10.1;
      var image = greeting ? poses.wave : poses.idle;
      c.save(); c.translate(x, y);
      if (seat < Math.floor(count / 2)) c.scale(-1, 1);
      var h = round(spacing * 54 / 42);
      c.drawImage(image, -round(spacing / 2), -h, spacing, h);
      c.restore();
    });
  }
  function storm(c, t) {
    var breath = Math.pow((1 + sin(t * 1.8)) / 2, 3);
    glow(c, 605, 205, 85, '#55f7ff', .48 * breath);
    glow(c, 589, 152, 18, '#00ffdc', .7 * breath);
    for (var j = 0; j < 26; j++) {
      var u = (t * .38 + j * .671) % 1;
      c.globalAlpha = .84 * sin(u * Math.PI);
      pixel(c, (j * 169 + u * 153) % 960, 540 - u * 280, 4, 3, j % 2 ? gold : cream);
    }
    c.globalAlpha = 1;
  }
  function classicRoom(kind) {
    if (kind === 'forge' || kind === 'tavern' || kind === 'strategy') return G.classicIllustration(kind);
    if (kind === 'library') return G.classicStudy();
    if (kind === 'vault' || kind === 'guild') return G.classicBackdrop(kind);
    var view = G.classicBackdrop('board');
    if (kind !== 'raid') return view;
    var cv = G.el('canvas');
    cv.width = view.width; cv.height = view.height;
    var ctx = cv.getContext('2d');
    ctx.drawImage(view, 0, 0);
    ctx.drawImage(G.paint(G.el('canvas'), foe2({ kind: 'hydra', stage: 1, biome: 'ui' }), 2), 118, 46);
    return cv;
  }
  G.roomPainting = function (kind, heroes, width) {
    var cv = G.el('canvas', 'px story-art art-' + kind);
    cv.setAttribute('aria-hidden', 'true');
    cv.width = 960; cv.height = 540; cv.style.width = width + 'px';
    if (kind === 'arena' && !G.artImage(kind).src) {
      cv.width = 480; cv.height = 270;
      G.arena(cv, .56);
      return cv;
    }
    var members = (heroes || []).slice(0, 14).map(function (h) {
      return { idle: G.battleHeroCanvas(h, 'idle', 3), wave: G.battleHeroCanvas(h, 'victory', 3) };
    });
    G.stageArt(cv, kind, null, false, members);
    return cv;
  };

  // Draw once while a painting decodes and refresh on load even when motion
  // is disabled. A detached preview cannot paint into its replacement.
  G.stageArt = function (canvas, name, fallback, still, members) {
    var image = G.artImage(name);
    var cast = { tavern: 'council', forge: 'hammer', vault: 'warden' }[name];
    var extra = !still && cast ? G.artImage(cast) : null;

    function draw(c, t) {
      if (!image.naturalWidth) {
        if (!fallback) fallback = classicRoom(name);
        c.imageSmoothingEnabled = false;
        // The original tavern and smithy are panoramic. Keep faces and
        // tools proportional, with the guild skyline above the frame.
        var h = Math.min(canvas.height, round(canvas.width * fallback.height / fallback.width));
        var top = round((canvas.height - h) / 2);
        if (top) {
          c.drawImage(G.classicBackdrop('hall'), 0, 0, canvas.width, canvas.height);
          pixel(c, 0, top - 4, canvas.width, h + 8, gold);
        }
        c.drawImage(fallback, 0, top, canvas.width, h);
        if (name === 'guild' && members && members.length) assembly(c, t, members);
        return;
      }
      // The top of the Quest Board is reserved for its header. Let the
      // skyline begin just below it so both spires and moon stay in view.
      if (name === 'terrace' && !members && G.current() === 'board') {
        pixel(c, 0, 0, 960, 55, '#090d29');
        c.translate(0, 55);
      }
      c.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (still) return;
      c.scale(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      if (name === 'tavern') table(c, t, extra);
      if (name === 'forge') smith(c, t, extra);
      if (name === 'strategy') route(c, t);
      if (name === 'terrace') terrace(c, t);
      if (name === 'vault') treasury(c, t, extra);
      if (name === 'guild') assembly(c, t, members);
      if (name === 'raid') storm(c, t);
      if (name === 'library') {
        jewels(c, t, [[322,102],[386,58],[453,163],[320,232],[460,96],[667,230],[162,99]]);
        [454,463,477,486].forEach(function (x) { candle(c, t, x, 300); });
        glow(c, 375, 345, 85, blue, .19 + sin(t * 2) * .08);
      }
      if (name === 'arena') {
        fire(c, t, 57, 199, 35); fire(c, t, 918, 199, 35);
        jewels(c, t, [[421,25],[527,33],[735,55],[189,109],[115,151]]);
      }
    }
    function paintStill() { draw(canvas.getContext('2d'), 0); }
    if (image.complete && !image.naturalWidth && !(members && members.length)) still = true;
    var refresh = still ? paintStill : G.animateArt(canvas, draw, name === 'forge' ? 24 : 12);
    if (still) paintStill();
    [image, extra].forEach(function (asset) {
      if (!asset || asset.complete) return;
      asset.addEventListener('load', refresh, { once: true });
      G.cleanup(function () { asset.removeEventListener('load', refresh); });
    });
  };
}());
