// Guild Town at blue hour. World coordinates match the landmarks in town-map.webp.
// All poses share the scene clock, with no independent timers or gameplay state.
(function () {
  var sin = Math.sin, round = Math.round;
  var amber = '#ffad49', cream = '#fff6d0', ink = '#21162e', blue = '#90d0ff';
  function dot(c, x, y, color, w, h) {
    c.fillStyle = color;
    c.fillRect(round(x), round(y), w || 1, h || 1);
  }
  function light(c, x, y, r, color, intensity) {
    var ramp = c.createRadialGradient(x, y, 0, x, y, r);
    ramp.addColorStop(0, color);
    ramp.addColorStop(1, color + '00');
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha *= intensity;
    dot(c, x - r, y - r, ramp, r * 2, r * 2);
    c.restore();
  }
  function star(c, x, y, color, size) {
    dot(c, x - size, y, color, size * 2 + 1);
    dot(c, x, y - size - 1, color, 1, size * 2 + 3);
    dot(c, x, y, '#ffffff');
  }

  // Bake the cool shadows and pools of lamplight once. Keep the original for the minimap.
  var dusk;
  function backdrop(map) {
    if (dusk) return dusk;
    dusk = document.createElement('canvas');
    dusk.width = map.naturalWidth; dusk.height = map.naturalHeight;
    var c = dusk.getContext('2d');
    c.drawImage(map, 0, 0);
    c.globalCompositeOperation = 'multiply';
    dot(c, 0, 0, '#9897d8', dusk.width, dusk.height);
    c.globalCompositeOperation = 'source-over';
    dot(c, 0, 0, '#1c236a26', dusk.width, dusk.height);
    // The plaza is a little brighter so the party stands out.
    light(c, 475, 264, 160, '#a7ccff', .11);
    light(c, 480, 200, 68, '#3dc8ff', .33);
    light(c, 264, 59, 68, '#bd66ff', .27);
    [[228,105], [315,96], [642,283], [690,194], [147,371], [168,231],
      [198,226], [751,276], [598,111], [443,396], [615,434], [380,437]].forEach(function (p) {
      light(c, p[0], p[1], 37, amber, .24);
      light(c, p[0], p[1], 10, amber, .38);
    });
    // Small panes retain their dark mullions.
    [[81,225],[134,195],[132,234],[186,193],[219,213],[768,205],[815,221]].forEach(function (p) {
      light(c, p[0], p[1], 19, amber, .24);
      for (var x = -2; x <= 2; x += 4) for (var y = -3; y <= 2; y += 5)
        dot(c, p[0] + x, p[1] + y, '#ffce76d9', 2, 3);
    });
    return dusk;
  }

  // Only place ripples inside open stretches of water between the hull, shore and bridges.
  var channels = [[20,453,62,10], [109,463,74,10], [367,391,47,20], [429,375,92,3],
    [591,387,32,24], [739,411,120,15], [863,415,66,12], [446,242,69,11]];
  function street(c, cam, t) {
    function visible(x, y) {
      return x >= cam.x - 55 && y >= cam.y - 55 && x < cam.x + 535 && y < cam.y + 325;
    }
    channels.forEach(function (a, index) {
      if (!visible(a[0] + a[2] / 2, a[1])) return;
      for (var i = 0; i < 12; i++) {
        var f = (t * .62 + i * .37 + index * .29) % 1;
        var x = a[0] + (i * 33 + index * 13) % a[2] + 5 * f;
        var y = a[1] + (i * 7) % a[3];
        var crest = sin(f * Math.PI);
        dot(c, x, y, crest > .84 ? '#b4eaffc8' : '#62b3ed80', 1 + round(4 * crest));
        if (crest > .94) dot(c, x + 2, y - 1, cream, 2);
      }
    });
    if (visible(480, 213)) {
      light(c, 480, 192, 34, '#40bcff', .28 + .09 * sin(t * 2));
      for (var side = -1; side <= 1; side += 2) {
        for (var k = 0; k < 11; k++) {
          var u = (t * 1.3 + k * .083) % 1;
          dot(c, 480 + side * (20 + 9 * u), 214 - 15 * u + 36 * u * u,
            k % 3 ? '#7ad9ffc0' : '#ecffffed', 1, u > .7 ? 3 : 1);
        }
        var r = (t * 1.3 + .2) % 1;
        dot(c, 480 + side * 29 - 5 * r, 235 + r, '#90d0ffcd', 1 + round(10 * r));
      }
      for (var j = 0; j < 12; j++) {
        var phase = (j * .39 + t * .33) % 1;
        var px = 480 + 20 * sin(j * 11 + t * .7), py = 207 - phase * 48;
        if (phase > .42 && phase < .50) star(c, px, py, blue, 1);
        else if (phase < .86) dot(c, px, py, phase < .54 ? cream : blue);
      }
    }
    [[228,106],[315,96],[145,374],[641,281],[691,194],[169,231],[198,226]].forEach(function (p, i) {
      if (!visible(p[0], p[1])) return;
      var flick = sin(t * 6 + i) + sin(t * 13 - i);
      light(c, p[0], p[1], 13, amber, .25 + .07 * flick);
      dot(c, p[0], p[1] - 2, cream, 1, 3);
      if (i > 2) return;
      for (var e = 0; e < 5; e++) {
        var age = (t * .86 + e * .21 + i * .32) % 1;
        dot(c, p[0] + sin(age * 9 + e) * 3 + age * 5, p[1] - 4 - age * 16, age < .45 ? cream : amber);
      }
    });
    if (visible(98, 296)) {
      for (var m = 0; m < 7; m++) {
        var a = (m / 7 + t * .33) % 1;
        var w = 3 + round(a * 10);
        c.globalAlpha = .34 * (1 - a);
        dot(c, 94 + a * 25 + sin(a * 11) * 3, 296 - 35 * a, '#cdddf0', w, 3);
        dot(c, 96 + a * 25 + sin(a * 11) * 3, 294 - 35 * a, '#e8f6ff', w - 2, 2);
      }
      c.globalAlpha = 1;
    }
    // Fireflies over the flower beds, always behind the sprites.
    [[258,190],[333,282],[404,167],[480,297],[581,204],[550,332],[654,307],[746,349],[204,432]].forEach(function (p, j) {
      if (!visible(p[0], p[1])) return;
      for (var k = 0; k < 5; k++) {
        var v = k * 17 + j * 13;
        var f = sin(t * (1.4 + k * .07) + v);
        if (f < -.32) continue;
        var x = p[0] + 19 * sin(v + t * .41), y = p[1] + 11 * sin(v * .63 + t * .72);
        light(c, x, y, 5, '#eafe7b', .11 * (f + 1));
        dot(c, x, y, f > .58 ? '#fff7a1' : '#dce671ad');
      }
    });
  }

  function shadow(c, x, y, w) {
    dot(c, x - w + 2, y - 3, '#100d2d59', w * 2 - 4, 5);
    dot(c, x - w, y - 2, '#08081c55', w * 2, 3);
  }

  // Animate the actual 32×36 townspeople. Keep their boots on the ground and
  // their interaction point fixed. The smith and crier have separate tool hands.
  function person(c, img, n, t, player) {
    var x = n.x - 16, y = n.y - 36, id = n.id;
    shadow(c, n.x, n.y, 10);
    if (!img.complete || !img.naturalWidth) return;
    c.save(); c.translate(x, y);
    var nearby = Math.hypot(player.x - n.x, player.y - n.y) < 32;
    var beat = t * (id === 'bard' ? 5.6 : 1.9) + n.x;
    var lift = sin(beat) > .38 ? 1 : 0;
    var lean = nearby ? Math.sign(round(player.x - n.x)) : round(sin(beat * .39));
    var strike = t % 4.4;
    var hammer = id === 'smith', bell = id === 'crier';
    var work = hammer ? strike < 2.4 : bell && t % 6 < 1.6;
    var action = work ? round((hammer ? 4 : 2) * Math.cos((hammer ? strike / 1.2 : t / .4) * Math.PI * 2)) : 0;
    if (hammer && work) lift = action < -1 ? 1 : 0;
    function part(sx, sy, w, h, dx, dy) {
      c.drawImage(img, sx, sy, w, h, sx + dx, sy + dy, w, h);
    }
    part(0, 23, 32, 13, 0, 0);
    var left = hammer ? 9 : 0, right = bell ? 20 : 32;
    part(left, 11, right - left, 13, 0, -lift);
    part(0, 0, right, 12, lean, -lift + (id === 'archivist' && !nearby ? 1 : 0));
    if (hammer) {
      // Handle and hammer head rise together, then hit the hot iron.
      part(0, 9, 9, 14, 0, action);
      dot(c, -1, 27, ink, 14, 3);
      dot(c, 2, 29, ink, 7, 6);
      dot(c, 0, 33, ink, 11, 3);
      dot(c, 0, 27, '#a8b4c8', 12);
      dot(c, 2, 28, '#625d7e', 8, 2);
      dot(c, 4, 30, '#454562', 3, 3);
      dot(c, 1, 33, '#8587a4', 8);
      dot(c, 2, 26, '#ff8041', 8);
      if (work && strike % 1.2 < .34) {
        var age = (strike % 1.2) * 3;
        light(c, 5, 26, 12, amber, .53 * (1 - age));
        for (var i = 0; i < 6; i++)
          dot(c, 5 + sin(i * 7) * age * 13, 26 - (13 + i * 4) * age + 17 * age * age, i % 2 ? cream : amber);
      }
    } else if (bell) {
      part(20, 8, 12, 16, 0, action - lift);
      if (work && action < 0) {
        dot(c, 28, 11 + action, amber, 3);
        dot(c, 26, 7 + action, cream, 1, 2);
      }
    } else if (id === 'bard') {
      var pick = round(1.5 * sin(beat * 2));
      dot(c, 10, 19 + pick - lift, '#ffc891', 3, 2);
      dot(c, 10, 21 + pick - lift, '#8d4f38', 2);
      for (var k = 0; k < 2; k++) {
        var f = (t * .48 + k * .5) % 1;
        c.globalAlpha = sin(f * Math.PI);
        var nx = round(26 + 4 * sin(f * 5 + k)), ny = round(10 - f * 25);
        var note = k ? '#ffd380' : '#fff6cf';
        dot(c, nx, ny, note, 3, 2); dot(c, nx + 2, ny - 4, note, 1, 5);
        dot(c, nx + 3, ny - 4, note, 2);
      }
    } else if (id === 'archivist') {
      var page = Math.min(1, (t % 5) * 1.6);
      dot(c, 10, 17 - lift, '#85433e', 12, 5);
      dot(c, 11, 16 - lift, '#ffecb6', 10, 4);
      dot(c, 15, 16 - lift, '#ba8653', 1, 5);
      dot(c, 20 - page * 9, 16 - lift - 3 * sin(page * Math.PI), cream, 2, 4);
    } else if (id === 'barkeep') {
      for (var j = 0; j < 7; j++) {
        var a = (j / 7 + t * .59) % 1;
        c.globalAlpha = .68 * (1 - a);
        dot(c, 6 + 2 * sin(a * 9), 14 - lift - a * 14, cream, 2);
      }
    } else if (id === 'captain' && !nearby && t % 8 < 3) {
      // A glint on the harbourmaster's brass spyglass.
      var h = 7 - lift, sx = 16 + lean;
      dot(c, sx, h - 1, ink, 13, 5);
      dot(c, sx + 1, h, '#d49a50', 11, 2);
      dot(c, sx + 8, h - 2, amber, 2, 6);
      dot(c, sx + 11, h, blue, 2, 3);
      dot(c, sx + 4, h + 3, '#ffd0aa', 3, 3);
      dot(c, sx + 5, h + 6, '#414d7d', 3, 4);
      if (t % 8 < .34) star(c, sx + 12, h, cream, 1);
    }
    c.restore();
  }

  // The market tabby, painted at the same scale as the townspeople. A warm
  // rim on the left, a russet saddle and cooler shadows under the white bib.
  var coat = {
    k: '#1a1428', s: '#3a3450', b: '#6c4028', r: '#a06840', o: '#e05a38', g: '#ff9a70',
    h: '#ffd0b0', f: '#fff6d0', w: '#e0e8f0', d: '#a8b4c8', a: '#6c7890', p: '#ff90b0',
    t: '#2458a8', e: '#90d0ff', y: '#e0b040',
  };
  var saddle = [
    '...sssss...sss..',
    '..shhgggssssdgs.',
    '.shgbggbggrgrgos',
    'sgggbrobrooorogb',
    'soggrrooooooorgt',
    'soroooorrroodwet',
    'kbrooorrbrrdwfyk',
    '.kbrbbbdaddwwwsk',
    '..kkkksaaassskk.',
  ];
  var head = [
    '.s.......s..',
    '.sgs...sgs..',
    '.sphsssgps..',
    '.srhgggros..',
    'sgggrogrgos.',
    'sogoooghhgk.',
    'srorooooogk.',
    'sgoorohwffks',
    '.sroowffwfk.',
    '..sbdwwwds..',
    '...stteek...',
  ];
  function fur(c, pixels, x, y, face) {
    pixels.forEach(function (line, j) {
      for (var i = 0; i < line.length; i++) {
        var color = coat[line[i]];
        if (color) dot(c, x + i, y + j, color);
      }
    });
    // The light stays on the plaza's west side, even on the return journey.
    dot(c, x + (face > 0 ? 1 : pixels[0].length - 2), y + 3, coat.h);
  }

  // Four staggered feet. During contact a paw moves backward by exactly
  // the number of pixels travelled. On the way back through it lifts.
  function leg(c, rear, near, travel, lift, jump, crouch) {
    var root = rear ? -5 : 5;
    var phase = (travel + (rear ? 0 : 4) + (near ? 0 : 8)) % 16;
    var step = travel < 0 ? (near ? -1 : 2) : Math.abs(phase - 8) - 4;
    var up = travel < 0 || phase <= 8 ? 0 : round(2 * sin((phase - 8) * Math.PI / 8));
    if (jump) {
      step = (rear ? -1 : 1) * (near ? 6 : 3);
      up = near ? 2 : 4;
    } else if (crouch) step += rear ? 1 : 2;
    var paw = root + step, bottom = -1 - up;
    var knee = root + round(step / 2) + (rear ? -1 : 0);
    var top = -7 + lift, last = root;
    for (var j = top; j < bottom; j++) {
      var z = (j - top) / (bottom - top);
      var pos = round(z < .5 ? root + 2 * z * (knee - root) : knee + (2 * z - 1) * (paw - knee));
      if (j === bottom - 1) pos = paw;
      // Bridge adjacent rows, especially the outstretched hind leg in flight.
      var left = Math.min(last, pos), width = Math.abs(pos - last) + 1;
      dot(c, left - 1, j, coat.k, width + 2);
      dot(c, left, j, near ? (j < bottom - 2 ? coat.r : coat.d) : coat.a, width);
      last = pos;
    }
    dot(c, paw - 1, bottom, coat.k, 4);
    dot(c, paw + 2, bottom - 1, coat.k);
    dot(c, paw, bottom - 1, near ? coat.f : coat.d, 2);
  }

  function tabby(c, t, f, face, travel, hop) {
    var low = f > 1 && f < 1.8 || f > 5.9 && f < 6.25;
    var turn = f > 7.35 ? Math.min(1, (f - 7.35) * 3) : 0;
    var step = travel < 0 ? 0 : travel % 8;
    var lift = low ? 2 : !hop && step > 1 && step < 6 ? -1 : 0;
    c.save();
    c.scale(face, 1);
    c.translate(0, -hop);
    // A hooked white tip with two dark rings. The tail trails behind
    // the outstretched legs in flight and curls back as the cat lands.
    var tail = [];
    var tailArc = low ? 1.6 : 2.6 - hop / 8;
    var tailHeight = low ? 4 : 9 - hop;
    for (var i = 0; i < 11; i++) {
      var bend = i / 10, sway = sin(t * 2.8 + bend * 2);
      var tx = -5 - round(9 * sin(bend * tailArc) + bend * (sway + hop * .38 - turn * 5));
      var ty = -8 + lift - round(bend * (tailHeight + sin(t * 3.1) * 2));
      tail.push([tx, ty]);
      dot(c, tx - 2, ty - 2, coat.k, 4, 4);
    }
    tail.forEach(function (p, n) {
      dot(c, p[0] - 1, p[1] - 1, n > 8 ? coat.w : n === 4 || n === 7 ? coat.b : coat.r, 2, 2);
      dot(c, p[0] - (face > 0 ? 1 : 0), p[1] - 1, n > 8 ? coat.f : n === 4 || n === 7 ? coat.r : coat.g);
    });
    leg(c, true, false, travel, lift, hop, low);
    leg(c, false, false, travel, lift, hop, low);
    fur(c, saddle, -8, -12 + lift, face);
    leg(c, true, true, travel, lift, hop, low);
    leg(c, false, true, travel, lift, hop, low);
    // Rounded thigh and raised shoulder cover the leg joints.
    dot(c, -7, -8 + lift, coat.r, 4, 3);
    dot(c, -7, -8 + lift, coat.g, 2, 2);
    dot(c, -6, -7 + lift, coat.o, 3, 2);
    dot(c, 4, -7 + lift, coat.d, 3, 2);
    dot(c, 5, -7 + lift, coat.w, 2);
    var x = 1 + (low || hop ? 1 : 0) - round(turn * 7), y = -18 + lift + (low ? 2 : 0);
    fur(c, head, x, y, face);
    var blink = f > .62 && f < .78 || f > 6.5 && f < 6.63;
    if (turn) {
      // Follow the moth with the eyes before turning the whole body.
      dot(c, x + 4, y + 7, coat.w, 6, 2);
      dot(c, x + 10, y + 7, coat.k, 2);
      dot(c, x + 6, y + 7, coat.b);
    } else dot(c, x + 9, y + 7, coat.b);
    for (var eye = 0; eye < 2; eye++) {
      var ex = x + (turn ? 3 + 5 * eye : 5 + 4 * eye);
      dot(c, ex, y + 6, coat.k, eye && !turn ? 1 : 2);
      if (!blink) {
        dot(c, ex, y + 5, coat.k, eye && !turn ? 1 : 2);
        if (!eye || turn) dot(c, ex, y + 5, coat.e);
      }
    }
    dot(c, x + 6, y + 11, coat.y, 2);
    dot(c, x + 6, y + 11, coat.f);
    c.restore();
  }

  // A single transparent layer keeps the cat translucent as a whole when
  // passing a hero. Reuse it between 15 Hz town ticks, including motion off.
  var catLayer, catTime;
  function cat(c, t, actors) {
    var f = t % 8, face = t % 16 < 8 ? 1 : -1;
    var distance = round(139 * Math.max(0, Math.min(1, (f - 1.8) / 4.1)));
    var x = face > 0 ? 391 + distance : 530 - distance;
    if (!catLayer) {
      catLayer = document.createElement('canvas');
      catLayer.width = 60; catLayer.height = 40;
    }
    if (catTime !== t) {
      var ctx = catLayer.getContext('2d');
      ctx.clearRect(0, 0, catLayer.width, catLayer.height);
      ctx.save(); ctx.translate(30, 36);
      var hop = round(8 * Math.max(0, 1 - Math.pow((f - 5.57) / .33, 2)));
      var sweep = Math.max(0, f - 7) * Math.PI;
      var mx = face * round((20 + 2 * sin(t * Math.PI)) * Math.cos(sweep));
      var my = -18 + round(3 * sin(t * Math.PI * .75) - 7 * sin(sweep)) - hop;
      var wing = sin(f * 23) > 0 ? 1 : 0;
      light(ctx, mx, my, 6, amber, .22);
      dot(ctx, mx - 2, my - wing, amber, 4);
      dot(ctx, mx - 1, my, cream, 2);
      ctx.save();
      ctx.globalAlpha = 1 - hop / 14;
      shadow(ctx, 0, 1, 10 - round(hop / 4));
      ctx.restore();
      tabby(ctx, t, f, face, f > 1.8 && f < 5.9 ? distance : -1, hop);
      ctx.restore();
      catTime = t;
    }
    c.save(); c.translate(x, 322);
    if (actors.some(function (a) { return Math.abs(x - a.x) < 22 && a.y < 322 && a.y > 294; })) c.globalAlpha *= .45;
    c.drawImage(catLayer, -30, -36);
    c.restore();
  }

  // Reuse the party's own equipment, colours and custom sprite. Bake a
  // contact, passing and opposite contact pose once per facing. Keep the
  // same foot anchor as Walk so doorways and collision stay unchanged.
  function walker(hero, dir, phase) {
    var cv = G.el('canvas'); cv.width = 24; cv.height = 32;
    var c = cv.getContext('2d'), right = dir === 'right' || dir === 'up';
    var pose = G.heroCanvas(hero, 'idle', 1, G.battleFlip(hero, 'idle') !== right);
    var w = pose.width, h = pose.height, split = round(w / 2), hips = round(h * .77);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(pose, 0, 0, w, hips, 0, phase ? 1 : 0, 24, 25);
    for (var leg = 0; leg < 2; leg++) {
      var raised = phase === leg + 1;
      var step = !phase ? 0 : (right ? 1 : -1) * (raised ? 1 : -1);
      c.drawImage(pose, leg * split, hips, leg ? w - split : split, h - hips,
        leg * 12 + step, raised ? 23 : 25, 12, 7);
    }
    return cv;
  }
  window.Street = { walker: walker, backdrop: backdrop, paint: street, person: person, shadow: shadow, cat: cat };
}());
