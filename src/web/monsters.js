// Each plate contains an idle, a strike and a recoil for each species.
// Irregular bounds keep curved wings and extended weapons inside their own
// cells. Coordinates are in the 1448 x 1086 originals, not battle pixels.
(function () {
  var sheets = ['den','keep','grove','ruins'];
  var kinds = ['slime','goblin','orc','golem','wyvern','lich','mimic','dragon',
    'hydra','phoenix','treant','wisp','spider','minotaur','specter','grimoire'];
  var cells = [
    [[14,153,279,352],[0,427,300,706],[0,862,302,1073]],
    [[328,79,618,351],[301,445,651,707],[248,767,608,1074]],
    [[650,7,1025,351],[606,365,1058,703],[590,712,1007,1086]],
    [[1040,10,1439,350],[1007,377,1448,703],[1007,722,1424,1078]],
    [[0,16,361,331],[0,365,390,671],[0,717,320,1060]],
    [[364,0,713,333],[349,353,715,687],[319,705,666,1060]],
    [[717,82,1003,332],[687,376,1016,679],[685,769,984,1057]],
    [[1010,0,1444,332],[1010,351,1448,675],[987,704,1420,1060]],
    [[12,0,359,342],[0,365,376,701],[5,721,344,1076]],
    [[351,0,709,340],[342,348,721,707],[344,716,701,1081]],
    [[727,0,1101,342],[718,365,1140,703],[714,709,1097,1082]],
    [[1160,34,1427,300],[1113,401,1448,653],[1180,812,1401,1023]],
    [[0,42,364,326],[0,395,366,676],[0,731,333,1077]],
    [[378,0,722,347],[335,361,738,695],[342,707,705,1082]],
    [[729,0,1071,348],[730,371,1098,709],[719,724,1058,1074]],
    [[1087,41,1446,316],[1085,377,1448,678],[1099,753,1436,1055]]
  ];
  // For cells whose rectangles intersect, follow the gap between figures.
  // [y,x] pairs trace the seam vertically in sheet coordinates.
  var seams = {
    'slime:2': [[760,242],[894,258],[974,292],[1076,315]],
    'goblin:1': [[366,632],[465,644],[485,663],[537,651],[594,617],[661,608],[710,596]],
    'goblin:2': [[710,586],[858,577],[926,600],[972,624],[1076,611]],
    'orc:1': [[370,1064],[508,1058],[554,1041],[621,1006],[707,1006]],
    'wyvern:1': [[347,385],[459,398],[515,390],[565,372],[608,345],[691,343]],
    'lich:1': [[352,726],[512,715],[569,692],[679,684]],
    'mimic:1': [[346,1020],[532,1020],[575,1017],[685,1008]],
    'hydra:0': [[0,365],[193,360],[327,336],[350,330]],
    'hydra:1': [[350,350],[474,361],[541,380],[604,339],[713,330]],
    'treant:1': [[351,1148],[495,1144],[535,1114],[602,1100],[705,1097]],
    'spider:1': [[371,384],[482,371],[526,359],[570,353],[691,332]],
    'minotaur:1': [[365,727],[506,732],[574,742],[650,728],[711,722]],
    'specter:1': [[350,1078],[445,1081],[502,1105],[595,1091],[699,1084]]
  };
  function trim(c, line, side) {
    if (!line) return;
    c.beginPath(); c.moveTo(side, 0);
    line.forEach(function (p) { c.lineTo(p[1], p[0]); });
    c.lineTo(side, 1086); c.closePath(); c.clip();
  }

  var colours = ['#59ffdf','#f5dc5d','#ff7548','#ffc251','#7ddffd','#54ffad','#f87f98','#ffa94b',
    '#6bff9d','#ffb336','#a9d155','#6cffff','#96ef51','#ff9a51','#ec8aff','#ffdd85'];
  var round = Math.round, sin = Math.sin, tau = 2 * Math.PI;
  var hovering = ['lich','wisp','specter','grimoire'];
  var frames = new Map(), cues = new WeakMap();

  // Pre-render the expensive downsampling once per pose and display size.
  function frame(sheet, index, pose, width, height) {
    var key = [index,pose,width,height].join('-');
    if (frames.has(key)) return frames.get(key);
    var b = cells[index][pose], w = b[2] - b[0], h = b[3] - b[1];
    var scale = Math.min(width / w, height / h);
    var f = document.createElement('canvas');
    f.width = round(w * scale); f.height = round(h * scale);
    var c = f.getContext('2d');
    c.scale(f.width / w, f.height / h); c.translate(-b[0], -b[1]);
    if (index % 4) trim(c, seams[kinds[index - 1] + ':' + pose], 1448);
    trim(c, seams[kinds[index] + ':' + pose], 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(sheet, b[0], b[1], w, h, b[0], b[1], w, h);
    if (frames.size >= 192) frames.delete(frames.keys().next().value);
    frames.set(key, f);
    return f;
  }

  // The same attack phase produces a different physical motion for each
  // creature. Grounded actors always return to the same contact point.
  function movement(kind, t, wind, strike, hurt) {
    var x = 0, y = 0, wave = sin(t * 3), rise = Math.max(0, wave);
    switch (kind) {
      case 'slime': y = 5 * rise * rise + 12 * strike; break;
      case 'goblin': x = 2 * sin(t * 6); y = 7 * strike; break;
      case 'orc': x = -4 * wind + 3 * strike; break;
      case 'golem': y = 2 * wind; x = 2 * hurt * sin(t * 41); break;
      case 'wyvern': x = 3 * sin(t * 2); y = 6 + 5 * wave - 6 * strike; break;
      case 'lich': y = 6 + 4 * sin(t * 2.1) + 6 * wind; break;
      case 'mimic': y = 3 * Math.pow(rise, 9) + 9 * strike; break;
      case 'dragon': y = 2 * wind; x = -2 * sin(t * 2) * wind; break;
      case 'hydra': x = 2 * sin(t * 1.9); y = 3 * wind; break;
      case 'phoenix': y = 3 * rise + 11 * strike; break;
      case 'treant': x = sin(t * 1.4); y = 4 * wind; break;
      case 'wisp': x = 5 * sin(t * 3.3); y = 9 + 5 * sin(t * 5); break;
      case 'spider': x = 2 * sin(t * 8); y = 14 * strike; break;
      case 'minotaur': x = sin(t * 25) * wind; y = 5 * wind; break;
      case 'specter': x = 4 * sin(t * 2); y = 6 + 5 * wave; break;
      case 'grimoire': y = 7 + 3 * sin(t * 6) + 5 * wind; break;
    }
    return [x + 8 * strike - 3 * wind - 7 * hurt, Math.max(0, y) + 3 * hurt];
  }
  function detail(c, index, kind, time, power, stage, width, floor) {
    var color = colours[index];
    c.save(); c.translate(width / 2, floor);
    c.scale(width / 100, width / 100);
    function dot(x, y, size, ink) {
      c.fillStyle = ink || color;
      c.fillRect(round(x), round(y), size, size);
    }
    // Mark transformations on the ground without changing the formation box.
    if (stage) {
      c.strokeStyle = stage === 1 ? '#ffcc6c' : '#f785ff';
      for (var n = 0; n < stage; n++) {
        c.beginPath(); c.ellipse(0, -1, 39 + n * 4, 3 + n * 2, 0, 0, tau); c.stroke();
      }
    }
    var i, u;
    for (i = 0; i < 8; i++) {
      u = (i * .618 + time * .73) % 1;
      c.globalAlpha = (.5 + power * .5) * sin(Math.PI * u);
      if (kind === 'slime') {
        c.strokeStyle = color; c.beginPath(); c.arc(30 - i % 3 * 29 + 3 * sin(i + time), -12 - u * 33, 1 + i % 3, 0, tau); c.stroke();
      } else if (kind === 'treant') {
        dot(26 * sin(i + u * 5), -75 + 75 * u, 2); dot(26 * sin(i + u * 5) + 2, -76 + 75 * u, 1);
      } else if (kind === 'wisp' || kind === 'lich' || kind === 'specter' || kind === 'grimoire') {
        var a = time * 1.8 + i * 2.4;
        dot(37 * sin(a), -28 + 14 * sin(2 * a) - 18 * u, 2);
      } else if (kind === 'phoenix' || kind === 'dragon' || kind === 'wyvern') {
        dot(-25 + 5 * sin(time + i) - u * 18, -i * 4 - u * 31, i % 2 + 1);
      } else if (kind === 'hydra' || kind === 'spider') {
        dot(21 + i * 2, -37 + 35 * u * u, 2);
      } else if (power) {
        c.globalAlpha *= power;
        dot((i % 2 ? 1 : -1) * (12 + u * 32), -20 * sin(u * Math.PI) * (i % 4 + 1) / 4, 2);
      }
    }
    if (power) {
      c.globalAlpha = .85 * power;
      for (i = 0; i < 5; i++) {
        var theta = i * .62 - 1.25;
        dot(12 + Math.cos(theta) * (32 - power * 9), -30 + sin(theta) * 27, 2);
      }
    }
    c.restore();
  }

  // A battle may start with any member of a fleet. Decode its artwork
  // before showing the field, including on a first visit with motion off.
  var prepared;
  G.loadMonsters = function () {
    if (!prepared) prepared = Promise.all(sheets.map(G.waitForArt));
    return prepared;
  };

  G.foeCue = function (holder, pose, ms) {
    if (!holder || G.reduceMotion()) return;
    var cue = cues.get(holder.querySelector('canvas'));
    if (cue) cue(pose, ms);
  };

  // The original sprite library covers eleven species. Mirror a half-sprite
  // for each of the other five so the guide never shows a stand-in monster.
  var icons = {
    treant: [
      '........3333','.....3377767','...337776666','..3767666566','.37666665566','..6656555566',
      '.3555.322343','..33..342231','..2.3.321111','3.3233241181','233433244118','.24423243343',
      '..2233241111','...223442322','....32223423','...334324242','..3423243243','.3232422..22',
      '3222332....2','2..22.......'
    ],
    minotaur: [
      '..9.........','..99........','..992...2222','..4992234343','...499343333','...344333222',
      '..3423211881','...222211181','....32324444','..2243224991','.34442324333','344332432122',
      '433222349227','332212233439','999423334333','442233324999','232.22222442','22..34323222',
      '....23322...','...322232...','..2222222...'
    ],
    spider: [
      '.....222....','....23832222','..22.2388488','.2342.238888','22.232.23888','2...22222222',
      '...222233322','..23..222233','.23..2311811','.2..22184818','2..231181818','..22.2111111',
      '..2..2311991','.2..23...49.','....2....9..','...2........'
    ],
    specter: [
      '.........777','.......77666','......767655','.....7676552','.....6665111','....76521111',
      '....66511971','....67521171','...766552111','...765566552','..7665555665','.76755255555',
      '7655.7652212','65.765652222','...656552555','..656.555555','..65..565556','.76....65566',
      '..5...65.76.','.....76..6..','.....6......'
    ],
    grimoire: [
      '...........9','..9.....7..7','.......7....','.....7....76','...........7','..4444......',
      '.49999444...','439999999444','439444999997','439999944995','439444999995','439999944995',
      '439944999995','439999999995','434444449995','433333334445','444433333334','....44443337',
      '........4444'
    ]
  };
  function classicFoe(kind, sprite, stage) {
    var cv = G.el('canvas'), rows = icons[kind];
    if (!rows) {
      if (kind === 'hydra' || kind === 'phoenix' || kind === 'wisp') sprite = foe2({ kind:kind, stage:stage, biome:'ui' });
      return G.paint(cv, sprite, 1);
    }
    cv.width = 24; cv.height = rows.length;
    var c = cv.getContext('2d');
    var palette = ['', '#09071d','#382034','#a44a39','#edac5e','#274668','#3aabe2','#9ffcff','#ff5145','#fff4cb'];
    if (kind === 'treant') palette.splice(5,3,'#224034','#419852','#b7e05a');
    if (kind === 'spider') palette.splice(2,2,'#392550','#8765a7');
    rows.forEach(function (row, y) {
      for (var i = 0; i < row.length; i++) if (row[i] !== '.') {
        c.fillStyle = palette[row[i]];
        c.fillRect(i,y,1,1); c.fillRect(23-i,y,1,1);
      }
    });
    return cv;
  }
  G.animatedFoe = function (q, sprite, scale) {
    var kind = G.species(q), index = kinds.indexOf(kind);
    if (q.custom || index < 0) return G.paint(G.el('canvas', 'px'), sprite, scale);
    var cv = G.el('canvas', 'px'), w = cv.width = sprite.W * scale, h = cv.height = sprite.H * scale;
    cv.dataset.species = kind; cv.dataset.pose = 'idle';
    cv.setAttribute('role','img'); cv.setAttribute('aria-label',G.speciesName(q));
    var sheet = G.artImage(sheets[Math.floor(index / 4)]);
    var floating = hovering.indexOf(kind) >= 0;
    var stage = Math.max(0, Math.min(2, q.stage || 0));
    var size = [.65,.75,.92,.97,.92,.85,.75,.97,.97,.95,.97,.66,.84,.96,.88,.82][index];
    size *= .9 + stage * .05;
    var floor = h - Math.max(4, round(h * .055));
    var fallback = !sheet.naturalWidth && classicFoe(kind, sprite, stage);
    var clock = 0, mark = 0, duration = 0, pose = 'idle';
    function paint(c, time) {
      clock = time;
      c.clearRect(0, 0, w, h);
      if (sheet.naturalWidth) fallback = null;
      var p = duration ? Math.min(1, (time - mark) / duration) : 1;
      if (p >= 1 || G.reduceMotion()) pose = 'idle';
      if (cv.dataset.pose !== pose) cv.dataset.pose = pose;
      var strike = pose === 'attack', recoil = pose === 'hurt';
      var power = pose === 'idle' ? 0 : sin(p * Math.PI);
      // A single-sprite attack starts with a visible step, even before tick one.
      if (fallback && pose !== 'idle') power = .45 + .55 * power;
      var offset = movement(kind, time, pose === 'prepare' ? power : 0, strike ? power : 0, recoil ? power : 0);
      var f = fallback || frame(sheet, index, strike ? 1 : recoil ? 2 : 0, w * size, h * size);
      var ratio = fallback ? .88 * Math.min(w / f.width, h / f.height) : 1;
      var fw = round(f.width * ratio), fh = round(f.height * ratio);
      c.fillStyle = '#0b081d78'; c.beginPath();
      c.ellipse(w / 2, floor - 1, w * size * .39, h * .034, 0, 0, tau); c.fill();
      var x = round((w - fw) / 2 + w * offset[0] / 100);
      var y = floor - fh - round(h * offset[1] / 100);
      if (floating) y -= round((floor - fh) * .25);
      c.drawImage(f, Math.min(w - fw, Math.max(0, x)), Math.max(0, y), fw, fh);
      detail(c, index, kind, time, power, stage, w, floor);
    }
    var refresh = G.animateArt(cv, paint, 18);
    if (!sheet.complete) {
      sheet.addEventListener('load', refresh, { once: true });
      G.cleanup(function () { sheet.removeEventListener('load', refresh); });
    }
    cues.set(cv, function (next, ms) {
      pose = next; duration = ms / 1000; mark = clock;
      refresh();
    });
    return cv;
  };
}());
