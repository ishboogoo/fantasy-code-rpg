(function () {
  // Use the sheet only for matching practice heroes. Preserve player
  // art, other builds, live helpers and the fallback class sprite.
  var casts = {
    starters: ['aria|fighter|human|feminine','rook|thief|beastkin|masculine',
      'mira|mage|elf|feminine','cass|cleric|fae|feminine'],
    companions: ['lute|bard|dwarf|masculine','kest|fighter|lizardfolk|feminine',
      'ember|mage|demonkin|masculine','pip|cleric|automaton|masculine'],
    pathfinders: ['sable|mage|corvid|feminine|cartographer','bront|fighter|stonekin|masculine|mason',
      'nix|thief|kitsune|feminine|tracker'],
    wayfarers: ['sol|cleric|sunborn|masculine|sentinel','pollen|bard|sylvan|feminine|herald',
      'tide|mage|merfolk|masculine|navigator']
  };
  function role(hero) {
    if (hero.adapter !== 'mock' || !hero.look || G.customHero(hero)) return;
    var key = [hero.id, hero.job, hero.look.race, hero.look.build].join('|');
    if (hero.specialty) key += '|' + hero.specialty;
    for (var name in casts) {
      var i = casts[name].indexOf(key);
      if (i >= 0) return { name: name, column: i };
    }
  }
  var ready = {};
  G.loadCompanions = function () {
    var names = new Set();
    (G.state.party || []).forEach(function (hero) {
      var entry = role(hero);
      if (entry) names.add(entry.name);
    });
    // The gallery can open before anyone joins, including in an empty guild.
    if (G.current() === 'setup' || G.current() === 'tavern') {
      names.add('pathfinders'); names.add('wayfarers');
    }
    return Promise.all(Array.from(names, function (name) {
      if (!ready[name]) ready[name] = G.waitForArt(name);
      return ready[name];
    }));
  };
  // Square head and shoulder crops from the same idle figures used in town.
  var faces = {
    pathfinders: [[110,22,176],[548,9,141],[940,1,174]],
    wayfarers: [[101,0,166],[530,8,163],[961,8,161]]
  };
  G.companionPortrait = function (hero) {
    if (!hero.specialty) return;
    var entry = role(hero);
    if (!entry || !faces[entry.name]) return;
    var sheet = G.artImage(entry.name), box = faces[entry.name][entry.column];
    if (!sheet.naturalWidth) return;
    var cv = G.el('canvas', 'px portrait'), c = cv.getContext('2d');
    cv.width = cv.height = 64;
    cv.setAttribute('aria-label', hero.name);
    c.imageSmoothingQuality = 'high';
    c.drawImage(sheet, box[0], box[1], box[2], box[2], 0, 0, 64, 64);
    return cv;
  };
  // The artist's cells are irregular. Coordinates end just past each
  // silhouette. Each pose rests on the same 42 x 54 battle baseline.
  var starters = [
    [[42,11,331,347],[410,11,663,347],[755,6,1017,347],[1120,10,1414,347]],
    [[0,370,355,697],[361,381,695,697],[695,364,1051,697],[1074,372,1431,697]],
    [[53,719,333,1066],[411,708,667,1066],[760,710,1038,1066],[1114,718,1426,1066]]
  ];
  var companions = [
    [[62,20,313,349],[397,9,675,349],[761,0,1026,349],[1114,14,1388,349]],
    [[27,395,333,690],[289,369,726,690],[668,367,1050,690],[1051,383,1431,690]],
    [[50,721,320,1070],[394,720,675,1070],[755,711,1044,1070],[1106,718,1404,1070]]
  ];
  var sheets = {
    starters: starters, companions: companions,
    pathfinders: [
      [[58,32,374,416],[418,17,797,414],[868,6,1231,416]],
      [[2,476,394,755],[394,458,837,755],[805,472,1253,755]],
      [[64,806,368,1246],[428,771,799,1244],[908,816,1228,1246]]
    ],
    wayfarers: [
      [[81,0,348,409],[484,15,754,409],[891,18,1206,409]],
      [[2,427,399,783],[421,446,788,783],[816,461,1249,783]],
      [[45,805,374,1237],[477,799,775,1237],[880,803,1228,1237]]
    ]
  };
  G.companionCanvas = function (hero, pose, k, flip) {
    var entry = role(hero);
    if (!entry) return;
    var sheet = G.artImage(entry.name), i = entry.column;
    var cells = sheets[entry.name];
    if (!sheet.naturalWidth) return;
    var row = pose === 'attack' ? 1 : pose === 'victory' ? 2 : 0;
    var bounds = cells[row][i], x = bounds[0], y = bounds[1], w = bounds[2] - x, h = bounds[3] - y;
    var cv = G.el('canvas', 'px'), c = cv.getContext('2d');
    cv.width = 42 * k; cv.height = 54 * k;
    var scale = Math.min(42 / w, (hero.id === 'lute' ? 39 : 46) / h);
    c.save();
    if (!!flip !== G.battleFlip(hero, pose)) { c.translate(cv.width, 0); c.scale(-1, 1); }
    c.translate((cv.width - w * scale * k) / 2, cv.height);
    c.scale(scale * k, scale * k); c.translate(-x, -bounds[3]);
    if (row === 1 && entry.name === 'pathfinders' && i > 0) {
      // Nix's knife passes above Bront's back boot, within the same columns.
      c.beginPath();
      c.rect(x, y, w, h);
      if (i === 1) c.rect(800, y, 40, 649 - y);
      else c.rect(x, 649, 40, bounds[3] - 649);
      c.clip('evenodd');
    }
    if (row === 1 && cells === companions && i < 3) {
      // Separate the lute, extended sword and staff from neighbouring cells.
      var edges = [[0,0,0,0,0],[285,285,300,345,345],[664,664,664,744,744],[1050,1050,1050,1050,1050]];
      var levels = [360,474,482,535,705];
      c.beginPath();
      for (var j = 0; j < levels.length; j++) c.lineTo(edges[i][j], levels[j]);
      for (j = levels.length - 1; j >= 0; j--) c.lineTo(edges[i+1][j], levels[j]);
      c.closePath(); c.clip();
    }
    c.imageSmoothingQuality = 'high';
    c.drawImage(sheet, x, y, w, h, x, y, w, h);
    c.restore();
    if ((hero.status || []).indexOf('cursed') >= 0) {
      c.fillStyle = '#d0a8ff'; c.fillRect(19 * k, 11 * k, 3 * k, k);
      c.fillStyle = '#9a68e0'; c.fillRect(20 * k, 10 * k, k, 3 * k);
    }
    return cv;
  };
}());
