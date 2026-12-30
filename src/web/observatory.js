// Master Quill's observatory and the gallery above the guild. Scene art only.
// The view through the windows is the same floating city seen on the title.
(function () {
  var ink = '#100d24', gold = '#d79b52', light = '#ffedaf';
  var vista = new Image(), quill = new Image();
  vista.src = '/scenes/title-vista.webp';
  quill.src = '/sprites/npcs/npc-wizard.png';

  function gallery(parent, w, h, css, paint, assets) {
    var cv = G.el('canvas', 'px');
    cv.width = w; cv.height = h;
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'pointer-events:none;' + css;
    parent.appendChild(cv);
    var redraw = G.animateArt(cv, function (ctx, s) {
      ctx.imageSmoothingEnabled = false;
      paint(ctx, s);
    }, 12);
    assets.forEach(function (im) {
      if (!im.complete) {
        im.addEventListener('load', redraw, { once: true });
        G.cleanup(function () { im.removeEventListener('load', redraw); });
      }
    });
    return cv;
  }
  function rect(c, x, y, w, h, col) {
    c.fillStyle = col; c.fillRect(x, y, w, h);
  }
  function lightPool(c, x, y, r, color) {
    var glow = c.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color); glow.addColorStop(1, 'transparent');
    rect(c, x - r, y - r, 2 * r, 2 * r, glow);
  }
  function star(c, x, y, size, color) {
    rect(c, x - size, y, 2 * size + 1, 1, color);
    rect(c, x, y - size, 1, 2 * size + 1, color);
    rect(c, x, y, 1, 1, '#fff9d8');
  }
  function dust(c, s, x, w, h) {
    for (var i = 0; i < 31; i++) {
      var a = i * 5 + s * (1 + i % 3 / 4);
      var u = x + (i * 71 % w) + Math.round(2 * Math.sin(a));
      var v = h - Math.floor((s * (i % 3 + 1) + i * 31) % h);
      c.globalAlpha = 0.5 + Math.sin(a) * 0.46;
      star(c, u, v, i % 3 === 0 && c.globalAlpha > 0.93 ? 1 : 0, light);
    }
    c.globalAlpha = 1;
  }
  function candle(c, x, y, h, s) {
    rect(c, x - 4, y, 9, 2, '#763c2a');
    rect(c, x - 3, y, 7, 1, gold);
    rect(c, x - 1, y - h, 4, h, '#b4683a');
    rect(c, x - 1, y - h, 3, h, '#f7bc78');
    rect(c, x - 1, y - h, 1, h, light);
    rect(c, x + 1, y - h, 1, 3, light);
    var flick = Math.sin(10 * s + x) + Math.sin(15 * s + y);
    y -= h + 4;
    lightPool(c, x, y, 19 + flick, '#ff9625b5');
    lightPool(c, x, y, 7, '#ffe061c4');
    rect(c, x - 1, y - 1, 3, 3, '#ffb334');
    rect(c, x + Math.round(flick / 3), y - 3, 1, 3, '#ffdc67');
    rect(c, x, y, 1, 3, '#fffdea');
  }

  // Leather, gilded bands, chipped edges and shelves in deep shadow.
  var books = [
    ['#481934', '#8c3046', '#c55955'], ['#1f2447', '#3f5492', '#788ab8'],
    ['#113139', '#216062', '#49918c'], ['#432239', '#854732', '#bd6940'],
    ['#241531', '#493367', '#846098'], ['#4f2934', '#955533', '#de9a57'],
  ];
  function stacks(c, x, end, seed) {
    rect(c, x, 0, end - x, 66, ink);
    for (var y = 22; y <= 66; y += 22) {
      for (var u = x + 1; u < end - 5;) {
        seed = (seed * 71 + 17) % 1999;
        var w = Math.min(end - u, 3 + seed % 5), h = 9 + seed % 10;
        var p = books[seed % books.length], top = y - h;
        rect(c, u, top, w, h, p[0]);
        rect(c, u, top, w - 2, h - 2, p[1]);
        rect(c, u, top, 1, h - 2, p[2]);
        rect(c, u, top + 2, w - 1, 1, seed % 3 ? '#ae7244' : p[2]);
        rect(c, u, y - 3, w - 1, 1, '#855439');
        if (w >= 5) rect(c, u + 1, top + 5, 2, 2, seed % 2 ? gold : p[2]);
        u += w;
      }
      rect(c, x, y, end - x, 4, ink);
      rect(c, x, y, end - x, 2, '#64302e');
      rect(c, x, y, end - x, 1, '#af6040');
    }
  }
  function column(c, x, h) {
    ['#261631', '#ad6840', '#724134', '#4a2331', '#8b503b', '#311929', ink].forEach(function (k, i) {
      rect(c, x + i, 0, 1, h, k);
    });
    [0, 4, h - 8, h - 4].forEach(function (y) {
      rect(c, x - 2, y, 11, 4, '#411f28');
      rect(c, x - 1, y, 9, 1, gold);
      rect(c, x, y + 1, 7, 1, '#a75d3c');
    });
  }
  function desk(c) {
    rect(c, 0, 56, 274, 12, '#54242a');
    for (var i = 0; i < 84; i++) {
      rect(c, (i * 113) % 274, 56 + (i * 11) % 8, i % 14 + 1, 1, i % 2 ? '#85402f' : '#381828');
    }
    rect(c, 0, 56, 274, 1, '#c1764b');
    rect(c, 0, 63, 274, 1, '#f3ac60');
    rect(c, 0, 64, 274, 2, '#8a4936');
  }

  // Trace the Big Dipper's handle and bowl and the W of Cassiopeia.
  function asterism(c, points, s) {
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1], b = points[i];
      var n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      c.globalAlpha = 0.44;
      for (var j = 0; j < n; j += 2) {
        rect(c, Math.round(a[0] + (b[0] - a[0]) * j / n), Math.round(a[1] + (b[1] - a[1]) * j / n), 1, 1, '#99e6ff');
      }
    }
    c.globalAlpha = 1;
    points.forEach(function (p, i) {
      var phase = Math.sin(s * 1.9 - i);
      lightPool(c, p[0], p[1], 5 + phase, '#69e4ffaf');
      star(c, p[0], p[1], phase > 0.8 ? 2 : 1, '#a4e8ff');
    });
  }

  function room(c, painting) {
    // Native artwork is twice the size of the bookshelf grid, keeping the
    // fine spires and the distant mountains in the window.
    c.save(); c.scale(2, 2);
    rect(c, 0, 0, 274, 67, ink);
    if (painting.naturalWidth) {
      var h = painting.naturalHeight, w = painting.naturalWidth;
      c.drawImage(painting, 0, h * 0.16, w, w * 67 / 274, 0, 0, 274, 67);
      desk(c);
      c.restore();
      return;
    }
    stacks(c, 0, 77, 19); stacks(c, 197, 274, 83);
    if (vista.naturalWidth) c.drawImage(vista, 181, 42, 300, 149, 76, 0, 122, 61);
    [94, 179].forEach(function (x) {
      rect(c, x, 0, 3, 58, ink);
      rect(c, x, 0, 1, 58, '#785575');
    });
    // Stepped arch and wine-coloured velvet draped from its corners.
    for (var i = 0; i < 34; i++) {
      var y = Math.round(Math.pow(1 - i / 34, 2) * 31);
      [76 + i, 197 - i].forEach(function (x) {
        rect(c, x, 0, 1, y + 4, '#281731');
        rect(c, x, y + 2, 1, 1, '#db9852');
        rect(c, x, 0, 1, y, ['#46172e', '#742342', '#902b49', '#5f1d3a'][Math.floor(i / 3) % 4]);
      });
    }
    [0, 33, 70, 197, 236, 267].forEach(function (x) { column(c, x, 56); });
    desk(c);
    c.restore();
  }

  function folio(c, s) {
    var y = 42 + Math.round(1.5 * Math.sin(s * 2.1)), x = 44;
    lightPool(c, x, y, 27, '#72f5ffd0');
    for (var p = -1; p <= 1; p += 2) {
      for (var i = 0; i < 20; i++) {
        var v = y - Math.round(Math.sin(i / 9) * 4), u = x + p * i;
        rect(c, u, v, 1, 15, ink);
        rect(c, u, v, 1, 14, '#99502e');
        rect(c, u, v, 1, 12, '#c29363');
        rect(c, u, v, 1, 10, i < 3 ? '#f5ca86' : '#fff1b8');
        if (i > 2 && i < 18) for (var j = 2; j < 9; j += 2) {
          if ((i * 7 + j) % 9 > 1) rect(c, u, v + j, 1, 1, j === 2 ? '#bd5341' : '#95674d');
        }
      }
    }
    rect(c, x, y + 8, 2, 10, '#cc3048');
    rect(c, x, y + 17, 2, 1, gold);
    for (var k = 0; k < 10; k++) {
      var a = (k / 10 + s / 4) % 1;
      star(c, x + Math.round(10 * Math.sin(k * 51 + s)), y - 5 - Math.round(a * 25), a < 0.35 ? 1 : 0, '#49ebff');
    }
  }
  function familiar(c, s) {
    // The librarian's cat rests on a stack of old ledgers. The tail moves
    // from its base, and the ears stay fixed as the eyes blink.
    for (var i = 0; i < 3; i++) {
      var x = 219 + (i % 2) * 3, y = 58 - i * 4;
      rect(c, x, y, 30, 4, ink);
      rect(c, x, y, 30, 3, books[i][2]);
      rect(c, x + 1, y + 1, 26, 2, '#ebbd7c');
    }
    for (var j = 0; j < 15; j++) {
      var v = 45 + j, u = 246 + Math.round(Math.sin(j / 5) * 6 + Math.sin(s * 2 + j / 7) * j / 5);
      rect(c, u, v, 4, 2, ink); rect(c, u + 3, v, 1, 1, '#64507a');
    }
    rect(c, 226, 41, 21, 9, ink); rect(c, 229, 39, 15, 4, '#251e40');
    rect(c, 232, 39, 10, 1, '#716391');
    rect(c, 216, 34, 14, 12, ink); rect(c, 218, 46, 10, 3, ink);
    for (var m = 0; m < 5; m++) {
      rect(c, 216, 29 + m, m + 1, 5, ink); rect(c, 229 - m, 29 + m, m + 1, 5, ink);
      rect(c, 216, 29 + m, 1, 1, '#cf8e64');
    }
    rect(c, 217, 31, 1, 4, '#d78780'); rect(c, 228, 31, 1, 4, '#84546c');
    rect(c, 217, 35, 1, 8, '#744259'); rect(c, 218, 43, 1, 2, '#513456');
    rect(c, 221, 49, 4, 1, '#927287'); rect(c, 227, 49, 3, 1, '#705383');
    rect(c, 218, 46, 10, 1, '#d23648'); rect(c, 222, 47, 2, 2, light);
    [218, 225].forEach(function (ex) {
      rect(c, ex, 39, 3, s % 4 > 3.7 ? 1 : 2, '#b1fddd');
      rect(c, ex + 1, 39, 1, 1, ink);
    });
    rect(c, 222, 42, 1, 1, '#f7a089');
    rect(c, 213, 42, 5, 1, '#95829f'); rect(c, 227, 42, 5, 1, '#61597b');
  }

  // Recompose the short library window for the full 16:9 view.
  G.classicStudy = function () {
    var cv = G.el('canvas'), c = cv.getContext('2d');
    cv.width = 192; cv.height = 108;
    c.imageSmoothingEnabled = false;
    c.drawImage(G.classicBackdrop('board'), 0, 0, 192, 108);
    [0, 142].forEach(function (x) {
      stacks(c, x, x + 50, 19 + x);
      c.save(); c.translate(0, 44); stacks(c, x, x + 50, 61 + x); c.restore();
      column(c, x, 98); column(c, x + 43, 98);
    });
    c.translate(0, 41);
    desk(c); candle(c, 13, 60, 16, 0); candle(c, 178, 60, 12, 1); folio(c, 0);
    c.translate(-92, 0); familiar(c, 0);
    return cv;
  };

  G.studyWindow = function () {
    var wall = G.el('canvas'), ready, painting = G.artImage('library');
    wall.width = 548; wall.height = 134;
    gallery(G.sceneEl, 548, 134, 'position:absolute;left:330px;top:0;width:822px;height:201px', function (c, s) {
      if (ready !== painting.naturalWidth + vista.naturalWidth) {
        room(wall.getContext('2d'), painting);
        ready = painting.naturalWidth + vista.naturalWidth;
      }
      c.drawImage(wall, 0, 0);
      c.save(); c.scale(2, 2);
      if (painting.naturalWidth) {
        asterism(c, [[105, 23], [111, 19], [117, 20], [122, 25], [132, 24], [131, 32], [124, 33], [122, 25]], s);
        asterism(c, [[145, 16], [150, 24], [155, 20], [161, 23], [165, 13]], s + 2.8);
      } else star(c, 138, 15, 1 + Math.round(Math.sin(s * 2)), '#68eaff');
      candle(c, 12, 60, 10, s); candle(c, 72, 58, 16, s);
      candle(c, 81, 60, 7, s); candle(c, 194, 58, 12, s);
      candle(c, 262, 60, 15, s);
      dust(c, s, 3, 266, 62);
      folio(c, s); familiar(c, s);
      c.restore();
    }, [vista, painting]);
  };

  G.wizardPortrait = function (left) {
    var cv = gallery(left, 110, 74, 'width:275px;max-width:100%;height:185px', function (c, s) {
      rect(c, 0, 0, 110, 74, ink);
      stacks(c, 0, 37, 687); stacks(c, 72, 110, 28);
      column(c, 15, 74); column(c, 88, 74);
      lightPool(c, 55, 32, 55, '#8470ff');
      dust(c, s, 4, 100, 70);
      if (quill.naturalWidth) {
        var y = Math.round(Math.sin(s * 1.7));
        c.drawImage(quill, 22, y);
        if (s % 5 > 4.8) {
          [40, 50].forEach(function (x) {
            rect(c, x, 29 + y, 4, 2, '#c07850');
            rect(c, x, 30 + y, 4, 1, '#3a2539');
          });
        }
        if (s % 4 < 0.4) star(c, 52, 31 + y, 1, '#fff2bb');
      }
      rect(c, 0, 72, 110, 2, '#ab6242');
      candle(c, 10, 70, 17, s); candle(c, 18, 71, 8, s);
      candle(c, 101, 70, 13, s);
      rect(c, 0, 73, 110, 1, light);
    }, [quill]);
    cv.classList.add('lib-portrait');
  };

  G.hallWindow = function (head) {
    // Keep text in its own column, independent of the display on the right.
    var terrace = G.artImage('terrace');
    head.style.paddingRight = '452px';
    gallery(head, 216, 40, 'position:absolute;right:0;top:0;width:432px;height:80px', function (c, s) {
      rect(c, 0, 0, 216, 40, ink);
      if (terrace.naturalWidth) {
        c.drawImage(terrace, 0, terrace.naturalHeight * 0.25, terrace.naturalWidth, terrace.naturalWidth * 40 / 216, 0, 0, 216, 40);
      } else if (vista.naturalWidth) c.drawImage(vista, 0, 50, 640, 120, 0, 0, 216, 40);
      column(c, 2, 40); column(c, 207, 40);
      dust(c, s, 12, 192, 37);
      for (var i = 0; i < 120; i++) {
        var side = i % 2 ? 215 : 0, dx = i * 31 % 88;
        var y = 39 - Math.floor((88 - dx) * ((i * 89) % 17) / 96);
        var x = side ? side - dx : dx;
        rect(c, x, y, 4, 2, '#843523');
        rect(c, x, y, 3, 1, i % 3 ? gold : light);
        if ((Math.floor(s * 3) + i) % 57 === 0) star(c, x, y, 1, '#fff7ae');
      }
      candle(c, 14, 36, 14, s); candle(c, 201, 36, 14, s);
      star(c, 113, 9, 1 + Math.round(Math.sin(s * 1.3)), '#82ceff');
    }, [vista, terrace]);
  };
}());
