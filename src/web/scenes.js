// The launch scenes. Each scene builds its own windows inside #scene and
// cleans up after itself. Everything a scene does goes through G.cmd, so the
// browser and the command line share one set of rules.
(function () {
  var S = G.scenes, t = G.t, el = G.el;

  var paintBackdrop = G.paintBackdrop;

  // ---------------- Title ----------------
  S.title = function () {
    var cv = el('canvas', 'px'); cv.width = Title.W; cv.height = Title.H;
    cv.style.cssText = 'position:absolute;left:0;top:0;width:1152px;height:648px';
    cv.setAttribute('aria-label', 'Fantasy Code RPG');
    G.sceneEl.appendChild(cv);
    var ctx = cv.getContext('2d');
    var tick = 0, alive = true, raf = 0;
    function frame() {
      if (!alive) return;
      if (!G.sceneEl.inert) Title.paint(ctx, tick++);
      raf = requestAnimationFrame(frame);
    }
    Title.paint(ctx, 0);
    if (!G.reduceMotion()) raf = requestAnimationFrame(frame);
    else if (!Title.image.complete) {
      // The static frame may precede the painting on a cold start.
      var repaint = function () { if (alive) Title.paint(ctx, 0); };
      Title.image.addEventListener('load', repaint, { once: true });
      G.cleanup(function () { Title.image.removeEventListener('load', repaint); });
    }
    G.cleanup(function () { alive = false; cancelAnimationFrame(raf); });

    var logo = el('div', 'title-logo');
    var mark = el('div', 'title-logo-mark');
    var emblem = el('img', 'px');
    emblem.src = '/scenes/title-logo.webp';
    emblem.alt = 'Fantasy Code RPG';
    emblem.width = 512;
    emblem.height = 338;
    mark.appendChild(emblem);
    var glint = el('div', 'title-logo-glint');
    glint.setAttribute('aria-hidden', 'true');
    mark.appendChild(glint);
    logo.appendChild(mark);
    logo.appendChild(el('div', 'title-sub', t('titleSub')));
    G.sceneEl.appendChild(logo);
    var lang = el('button', 'title-lang', 'EN / JA');
    lang.type = 'button';
    lang.addEventListener('click', function () {
      var next = G.lang() === 'ja' ? 'en' : 'ja';
      G.cmd('settings', { language: next }).then(function () { G.go('title'); });
    });
    G.sceneEl.appendChild(lang);
    G.addJourney(G.sceneEl, true);

    var w = G.win(396, 430, 360);
    w.classList.add('title-menu');
    var hasGame = G.state.party.length > 0 && !G.needsWelcome();
    if (!hasGame && !G.guided()) {
      var simple = el('button', 'title-lang title-beginner', t('beginner'));
      simple.type = 'button';
      simple.style.left = '56px'; simple.style.right = 'auto';
      simple.addEventListener('click', function () {
        G.cmd('knowledge', { level: 'beginner' }).then(function () { G.go('title'); });
      });
      G.sceneEl.appendChild(simple);
    }
    var items = [
      { label: t(hasGame ? 'continue' : 'newGame'), action: G.enterGuild },
    ];
    items.push(
      { label: t('worldMap'), action: function () { G.go('worldmap', { from: 'title' }); } },
      { label: t('trophyHall'), action: function () { G.go('trophies'); } },
      { label: t('raidBoard'), action: function () { G.go('raids'); } },
      { label: t('guildSetup'), action: function () { G.go('setup', { from: 'title' }); } },
      { label: t('settings'), action: function () { G.go('settings', { from: 'title' }); } },
    );
    G.menu(w, items, { memory: 'title' });
    var f = el('div', 'title-foot', t('titleFoot', { version: G.state.version }));
    G.sceneEl.appendChild(f);
  };

  // ---------------- Guild Town ----------------
  S.town = function () {
    var s = G.state;
    var cv = el('canvas', 'px'); cv.width = Town.VW; cv.height = Town.VH;
    cv.style.cssText = 'position:absolute;left:0;top:0;width:1152px;height:592px';
    cv.setAttribute('aria-label', t('town'));
    G.sceneEl.appendChild(cv);
    G.rainPace = s.fighting ? 2.2 : 1; G.cleanup(function () { G.rainPace = 1; });

    var badge = el('div', 'town-badge win');
    badge.innerHTML = '<div class="h1"></div><div class="quiet"></div>';
    G.sceneEl.appendChild(badge);
    var toast = el('div', 'district-toast win');
    G.sceneEl.appendChild(toast);
    var mini = el('canvas', 'px town-mini'); mini.width = 120; mini.height = 68;
    mini.title = t('minimap');
    G.sceneEl.appendChild(mini);
    var miniOn = G.pref('town.minimap') !== 'off';
    mini.style.display = miniOn ? 'block' : 'none';
    var travel = el('button', 'town-travel', t('fastTravel')); travel.type = 'button';
    G.sceneEl.appendChild(travel);

    var prompt = el('div', 'door-prompt'); prompt.setAttribute('role', 'status'); prompt.setAttribute('aria-live', 'polite');
    G.sceneEl.appendChild(prompt);
    var talk = el('div', 'talk-box win'); talk.style.display = 'none';
    // The next thing to do, always in view: one press goes there.
    var next = G.nextStep(), waits = G.waiting();
    var goNext = function () { savePos(); G.playSfx('confirm'); G.go(next.scene, next.params); };
    var nextBox = el('button', 'town-next win'); nextBox.type = 'button';
    nextBox.appendChild(el('span', 'label', G.newGuild() && G.showSteps() ? t('firstStep', { n: next.n }) : t('nextStep')));
    nextBox.appendChild(el('span', 'next-text', next.text));
    nextBox.addEventListener('click', goNext);
    G.sceneEl.appendChild(nextBox);
    var noParty = !s.party.length;
    var marks = { guild: noParty || waits.board + waits.vault > 0, board: waits.board > 0, gate: waits.gate > 0, library: waits.library > 0,
      dummy: G.newGuild() && G.pref('spar.seen') !== 'yes' }; // a safe first fight, until you've seen one
    G.sceneEl.appendChild(talk);

    var party = s.party.length ? s.party.slice(0, 8) : [{ id: 'wanderer', name: 'Hero', job: 'fighter', tier: 0, adapter: 'mock', status: [] }];
    var reduce = G.reduceMotion();
    var savedX = parseFloat(G.pref('town.x') || '');
    var savedY = parseFloat(G.pref('town.y') || '');
    var spawn = Town.spawn;
    var walk = Walk.create({
      buildings: Town.buildings, W: Town.W, H: Town.H, spec: Town.walkSpec(),
      partySize: party.length, reduce: reduce,
      x: isFinite(savedX) ? savedX : spawn.x, y: isFinite(savedY) ? savedY : spawn.y,
      ignoreDoor: 0.45,
    });
    var keys = {}, tick = 0, cam = Town.camera(walk.x, walk.y);
    var spriteCache = {};
    function spriteOf(c, dir, frame) {
      var k = c.id + '|' + dir + '|' + frame;
      if (!spriteCache[k]) spriteCache[k] = Street.walker(c, dir, frame);
      return spriteCache[k];
    }
    var cur = Math.max(0, +(G.pref('cur.town') || 0));
    var district = Town.districtAt(walk.x, walk.y);
    var toastUntil = 0;
    function showDistrict(id, announce) {
      badge.children[0].textContent = t('town');
      badge.children[1].textContent = t('district.' + id);
      if (!announce) return;
      toast.textContent = t('district.' + id);
      toast.style.display = 'block';
      toastUntil = performance.now() + 2200;
    }
    showDistrict(district, false);

    // What each building is called, where its id and its name differ.
    var PLACE = { forge: 'artForge', trophies: 'trophyHall', raids: 'raidBoard', guild: 'guildHall' };
    var targets = {
      tavern: 'tavern', forge: 'forge', board: 'board', gate: 'battle',
      trophies: 'trophies', airship: 'worldmap', raids: 'raids', library: 'library',
    };
    function savePos() { G.pref('town.x', String(walk.x)); G.pref('town.y', String(walk.y)); }
    function enterBuilding(id) {
      savePos(); G.playSfx('door');
      if (id === 'guild') { openGuildHub(); return; }
      if (id === 'airship') { G.go('worldmap', { from: 'town' }); return; }
      // Nobody is out on a quest, so the gate opens on the Sparring Ground.
      if (id === 'gate' && !G.state.fighting) { G.go('spar'); return; }
      G.go(targets[id] || id, id === 'worldmap' ? { from: 'town' } : {});
    }
    function openGuildHub() {
      talk.style.display = 'block';
      talk.innerHTML = '';
      talk.appendChild(el('div', 'label', t('guildHall')));
      talk.appendChild(el('div', '', t('guildHubHelp')));
      var box = el('div'); talk.appendChild(box);
      function room(id) { return t(id) + (waits[id] ? ' (' + waits[id] + ')' : ''); }
      G.menu(box, [
        { label: room('counter'), action: function () { G.go('counter'); } },
        { label: t('board'), action: function () { G.go('board'); } },
        { label: room('warroom'), action: function () { G.go('warroom'); } },
        { label: room('vault'), action: function () { G.go('vault'); } },
        { label: t('guildSetup'), action: function () { G.go('setup', { from: 'town' }); } },
        { label: t('settings'), action: function () { G.go('settings', { from: 'town' }); } },
        { label: t('back'), action: function () { talk.style.display = 'none'; G.setMenu(null); } },
      ], { small: true, start: noParty ? 4 : waits.vault ? 3 : waits.counter ? 0 : waits.warroom ? 2 : 0 });
    }
    function openTalk(who, lines, action) {
      talk.style.display = 'block';
      talk.innerHTML = '';
      talk.appendChild(el('div', 'label', who));
      talk.appendChild(el('div', '', lines));
      var box = el('div'); talk.appendChild(box);
      var items = [];
      if (action) items.push(action);
      items.push({ label: t('back'), action: function () { talk.style.display = 'none'; G.setMenu(null); } });
      G.menu(box, items, { small: true, row: true });
    }
    function interact() {
      if (talk.style.display === 'block') return;
      var npc = Town.nearNpc(walk.x, walk.y, 22);
      if (npc) {
        var act = null;
        if (npc.id === 'barkeep') act = { label: t('openTavern'), action: function () { enterBuilding('tavern'); } };
        if (npc.id === 'smith') act = { label: t('openForge'), action: function () { enterBuilding('forge'); } };
        if (npc.id === 'captain') act = { label: t('boardAirship'), action: function () { enterBuilding('airship'); } };
        if (npc.id === 'archivist') act = { label: t('openTrophies'), action: function () { enterBuilding('trophies'); } };
        if (npc.id === 'crier') act = { label: t('openBoard'), action: function () { enterBuilding('board'); } };
        openTalk(t('npc.' + npc.id), t('npcLine.' + npc.id), act);
        return;
      }
      var obj = Town.nearInspect(walk.x, walk.y, 20);
      if (obj) { openTalk(t('inspect.' + obj.id), t('inspectLine.' + obj.id), obj.id === 'dummy' ? { label: t('spar.dummy'), action: function () { savePos(); G.go('spar'); } } : null); return; }
      var door = Walk.doorNear(walk.map, walk.x, walk.y, Walk.DOOR_REACH + 4);
      if (door) enterBuilding(door.id);
    }

    function nativeFromEvent(e) {
      var r = cv.getBoundingClientRect();
      return {
        x: cam.x + (e.clientX - r.left) / r.width * Town.VW,
        y: cam.y + (e.clientY - r.top) / r.height * Town.VH,
      };
    }
    cv.style.pointerEvents = 'auto';
    cv.addEventListener('click', function (e) {
      if (talk.style.display === 'block') return;
      var p = nativeFromEvent(e);
      var npc = Town.nearNpc(p.x, p.y, 16);
      if (npc) {
        if (reduce) { walk.x = npc.x; walk.y = npc.y + 16; interact(); }
        else Walk.walkTo(walk, npc.x, npc.y + 14, false);
        walk.thenTalk = npc.id;
        return;
      }
      var hit = Town.hitBuilding(p.x, p.y);
      if (hit) {
        var d = Walk.doorById(walk.map, hit.id);
        if (reduce) { Walk.jumpToDoor(walk, hit.id); enterBuilding(hit.id); }
        else Walk.walkTo(walk, d.x, d.y + 3, hit.id);
        return;
      }
      Walk.walkTo(walk, p.x, p.y, false);
    });

    travel.addEventListener('click', function () {
      talk.style.display = 'block'; talk.innerHTML = '';
      talk.appendChild(el('div', 'label', t('fastTravel')));
      var box = el('div'); talk.appendChild(box);
      G.menu(box, Town.buildings.map(function (b) {
        return { label: t(PLACE[b.id] || b.id), action: function () {
          talk.style.display = 'none'; G.setMenu(null);
          if (reduce) Walk.jumpToDoor(walk, b.id);
          else Walk.walkTo(walk, b.door.x, b.door.y + 4, false);
        } };
      }).concat([{ label: t('back'), action: function () { talk.style.display = 'none'; G.setMenu(null); } }]), { small: true });
    });
    mini.addEventListener('click', function () {
      miniOn = !miniOn; mini.style.display = miniOn ? 'block' : 'none';
      G.pref('town.minimap', miniOn ? 'on' : 'off');
    });

    function draw() {
      var folk = Walk.followersOf(walk).map(function (f, i) {
        return { sprite: spriteOf(party[i + 1] || party[0], f.face, reduce ? 0 : f.frame), x: f.x, y: f.y };
      });
      folk.push({ sprite: spriteOf(party[0], walk.face, reduce ? 0 : walk.frame), x: walk.x, y: walk.y });
      cam = Town.paint(cv, { x: walk.x, y: walk.y, tick: reduce ? 0 : tick++, actors: folk, marks: marks });
      var talking = talk.style.display === 'block';
      mini.style.display = (!talking && miniOn) ? 'block' : 'none';
      travel.style.display = talking ? 'none' : 'block';
      nextBox.style.display = talking ? 'none' : 'flex';
      if (miniOn && !talking) Town.paintMinimap(mini, walk, marks);
      var nowDistrict = Town.districtAt(walk.x, walk.y);
      if (nowDistrict !== district) { district = nowDistrict; showDistrict(district, true); }
      if (performance.now() > toastUntil) toast.style.display = 'none';
      var npc = Town.nearNpc(walk.x, walk.y, 22);
      var door = Walk.doorNear(walk.map, walk.x, walk.y, Walk.DOOR_REACH + 2);
      var obj = Town.nearInspect(walk.x, walk.y, 18);
      var label = '';
      if (npc) label = t('talkPrompt', { name: t('npc.' + npc.id) });
      else if (door) label = t('enterPrompt', { name: t(PLACE[door.id] || door.id) });
      else if (obj) label = t('lookPrompt', { name: t('inspect.' + obj.id) });
      if (label && talk.style.display !== 'block') {
        prompt.style.display = 'block';
        prompt.textContent = label;
        prompt.style.left = Math.max(8, Math.min(980, (walk.x - cam.x) * (1152 / Town.VW) - 70)) + 'px';
        prompt.style.top = Math.max(36, (walk.y - cam.y - 28) * (592 / Town.VH) - 18) + 'px';
      } else prompt.style.display = 'none';
    }

    var last = performance.now(), raf = 0, alive = true;
    function loop(now) {
      if (!alive) return;
      var dt = (now - last) / 1000; last = now;
      if (G.sceneEl.inert) { raf = requestAnimationFrame(loop); return; }
      if (talk.style.display !== 'block') Walk.tick(walk, dt, { left: keys.left, right: keys.right, up: keys.up, down: keys.down });
      if (walk.moving) G.playSfx('step');
      if (walk.enter) { var entered = walk.enter; walk.enter = null; enterBuilding(entered); return; }
      if (walk.thenTalk && !walk.path) {
        var nid = walk.thenTalk; walk.thenTalk = null;
        if (Town.nearNpc(walk.x, walk.y, 24)) interact();
      }
      if (walk.moving) savePos();
      draw();
      raf = requestAnimationFrame(loop);
    }
    draw();
    raf = requestAnimationFrame(loop);
    G.cleanup(function () { alive = false; cancelAnimationFrame(raf); });

    function setDir(e, on) {
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = on;
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = on;
      else if (k === 'ArrowUp' || k === 'w' || k === 'W') keys.up = on;
      else if (k === 'ArrowDown' || k === 's' || k === 'S') keys.down = on;
      else return false;
      return true;
    }
    addEventListener('keyup', onUp);
    function onUp(e) { setDir(e, false); }
    G.cleanup(function () { removeEventListener('keyup', onUp); });

    G.townJump = function (x, y) { walk.x = x; walk.y = y; walk.path = null; draw(); };
    G.townTalk = function (id) {
      var n = Town.npcs.filter(function (p) { return p.id === id; })[0];
      if (!n) return;
      walk.x = n.x; walk.y = n.y + 14; interact(); draw();
    };
    G.cleanup(function () { G.townJump = null; G.townTalk = null; });

    G.onKey(function (e) {
      if (talk.style.display === 'block') {
        // Esc closes the box you are reading; it doesn't leave the town.
        if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') { G.playSfx('cancel'); talk.style.display = 'none'; G.setMenu(null); e.preventDefault(); return true; }
        return false;
      }
      if (e.key === 'e' || e.key === 'E' || e.key === 'Enter' || e.key === ' ' || e.key === 'z' || e.key === 'Z') {
        interact(); e.preventDefault(); return true;
      }
      if (e.key === 'q' || e.key === 'Q') { goNext(); return true; }
      if (e.key === 'n' || e.key === 'N') {
        miniOn = !miniOn; mini.style.display = miniOn ? 'block' : 'none';
        G.pref('town.minimap', miniOn ? 'on' : 'off');
        return true;
      }
      if (reduce) {
        var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], A: [-1, 0], d: [1, 0], D: [1, 0], w: [0, -1], W: [0, -1], s: [0, 1], S: [0, 1] }[e.key];
        if (dir) {
          var from = Town.buildings[cur] ? Town.buildings[cur].id : Town.buildings[0].id;
          var next = Walk.nearestDoorInDir(walk.map, from, dir[0], dir[1]);
          cur = Town.buildings.map(function (b) { return b.id; }).indexOf(next.id);
          G.pref('cur.town', cur);
          Walk.jumpToDoor(walk, next.id);
          e.preventDefault();
          return true;
        }
      }
      if (setDir(e, true)) { e.preventDefault(); return true; }
      return false;
    });
  };

  // ---------------- Guild Counter (Request) ----------------
  function questCard(parent, q) {
    parent.innerHTML = '';
    // A quest the game wrote from a failed check has its words in the Japanese list; a player's own words are never touched.
    var words = q.outside ? window.tEngine : String;
    var head = el('div', 'h1'); head.textContent = words(q.name); parent.appendChild(head);
    var meta = el('div', 'quiet'); meta.textContent = G.type(q.type) + ' · ' + G.speciesName(q) + ' · Lv ' + q.level + ' · ' + t('budget') + ' ' + q.budget + ' G' + (q.status ? ' · ' + t(q.status === 'fled' ? 'escaped' : q.status) : ''); parent.appendChild(meta);
    var more = parent;
    if (G.guided()) {
      meta.textContent = G.type(q.type) + ' · ' + t('basics.budget', { gold: q.budget });
      more = el('details', 'quest-brief');
      more.appendChild(el('summary', 'gold', t('basics.questInfo')));
      more.appendChild(el('div', 'quiet', G.speciesName(q) + ' · ' + t('level') + ' ' + q.level + ' · ' + t(q.status === 'fled' ? 'escaped' : q.status)));
    }
    if (q.affinities && q.affinities.length) {
      more.appendChild(el('div', 'label', t('traits')));
      q.affinities.forEach(function (a) {
        var words = traitWords(a);
        more.appendChild(el('div', 'gold', words.label));
        var tx = el('div', 'quiet'); tx.style.cssText = 'font-size:13px;line-height:18px'; tx.textContent = words.text; more.appendChild(tx);
      });
    }
    parent.appendChild(el('div', 'label', t('conditions')));
    q.conditions.forEach(function (k) {
      var d = el('div'); d.textContent = (k.met ? '✔ ' : '• ') + words(k.text); parent.appendChild(d);
      var p = el('div', 'quiet'); p.style.cssText = 'font-size:13px;line-height:18px;padding-left:18px';
      p.textContent = t('provenBy') + ': ' + G.proofWords(k.proof) + (k.check ? ' (' + k.check + ')' : ''); parent.appendChild(p);
    });
    if (more !== parent) parent.appendChild(more);
    if (q.outside) {
      parent.appendChild(el('div', 'label', t('outsideLog')));
      parent.appendChild(el('div', 'quiet', t('outsideHelp')));
      var log = el('pre', 'quiet outside-log'); log.textContent = q.outside.text; parent.appendChild(log);
    }
  }

  S.counter = function (params) {
    paintBackdrop('hall');
    var clerk = { id: 'clerk-of-the-guild', name: t('clerkName'), job: 'bard', tier: 3, adapter: 'mock', status: [], look: { race: 'elf', build: 'feminine' } };
    var top = G.win(12, 12, 1128, 112);
    top.style.display = 'flex'; top.style.gap = '16px'; top.style.alignItems = 'center';
    top.appendChild(G.portraitCanvas(clerk));
    var line = el('div', 'h1 typing'); line.textContent = t('clerkHello'); top.appendChild(line);

    var left = G.win(12, 140, 540, 496); left.style.display = 'flex'; left.style.flexDirection = 'column'; left.style.gap = '10px';
    left.appendChild(el('div', 'label', t('yourRequest')));
    var ta = el('textarea'); ta.rows = 6; ta.setAttribute('aria-label', t('yourRequest')); left.appendChild(ta);
    if (params.draft) ta.value = params.draft;
    var tableLink = smallButton(t('table.open'), function () {
      G.go('table', { from: 'counter', plan: params.plan, request: ta.value });
    }, 'note-btn table-open');
    if (params.reply) {
      G.followUp(params, ta, left, G.win(568, 140, 572, 496, 'scroll reply-pane'));
      return;
    }
    var guided = G.guided();
    if (guided) {
      ta.rows = 4; ta.maxLength = 4000;
      ta.placeholder = t('basics.idea');
      left.appendChild(el('div', 'quiet', t('basics.private')));
    }
    left.appendChild(tableLink);
    var notice = el('div', 'quiet table-notice', params.plan ? t('table.sendNote') : '');
    left.appendChild(notice);
    var sendBox = el('div'); left.appendChild(sendBox);
    var right = G.win(568, 140, 572, 496, 'scroll');

    if (guided) left.classList.add('scroll');
    // Questions still open on any quest are listed on the right when nothing else is shown.
    function showOpen() {
      right.innerHTML = '';
      var open = G.state.quests.filter(function (q) { return q.questions.length && G.isOpen(q); });
      if (!open.length) {
        if (guided) {
          right.appendChild(G.illustration('tavern'));
          right.appendChild(el('div', 'h1', t('basics.talk')));
          right.appendChild(el('div', 'quiet', t('table.intro')));
          var actions = el('div', 'reply-actions');
          actions.appendChild(smallButton(t('basics.talkYes'), function () { tableLink.click(); }, 'rt-btn'));
          actions.appendChild(smallButton(t('basics.talkNo'), function () { ta.focus(); }, 'rt-btn'));
          right.appendChild(actions);
        } else right.append(G.illustration('tavern'), el('div', 'quiet', t('counterIdle')));
        return;
      }
      showQuest(open[0]);
    }
    function showQuest(q) {
      right.innerHTML = '';
      var card = el('div'); right.appendChild(card); questCard(card, q);
      if (q.questions.length) {
        right.appendChild(el('div', 'gold', t('clerkQuestions')));
        q.questions.forEach(function (x) { right.appendChild(el('div', '', '? ' + x)); });
        var ans = el('textarea'); ans.rows = 3; ans.setAttribute('aria-label', t('answers')); right.appendChild(ans);
        G.menu(right, [{ label: t('answers'), action: function () {
          if (!ans.value.trim()) return;
          G.cmd('answer', { id: q.id, text: ans.value }).then(function () { return G.refresh(); }).then(function () { showQuest(G.quest(q.id)); });
        } }], { small: true });
        return;
      }
      var items = [];
      if (guided && !q.approved) right.appendChild(el('div', 'gold', t('basics.reviewAnswer')));
      if (!q.approved) items.push({ label: t(guided ? 'basics.answerYes' : 'approve'), action: function () { G.cmd('approve', { id: q.id, expectedPlan: q.planKey }).then(function () { return G.refresh(); }).then(function () { showQuest(G.quest(q.id)); }).catch(function () {}); } });
      if (guided && !q.approved) items.unshift({ label: t('basics.answerNo'), action: function () { G.go('board'); } });
      items.push({ label: t('toWarRoom'), action: function () { G.go('warroom', { id: q.id }); } });
      items.push({ label: t('toTown'), action: function () { G.go('town'); } });
      G.menu(right, items, { small: true });
    }
    function send(text) {
      if (sending || text !== ta.value || !ta.isConnected) return;
      line.textContent = t('clerkWorking');
      sending = true;
      G.cmd('request', { text: text, plan: params.plan }).then(function (r) {
        if (!ta.isConnected) return;
        params.plan = null; notice.textContent = ''; sending = false;
        if (ta.value === text) ta.value = '';
        return G.refresh().then(function () {
          if (!ta.isConnected) return;
          var q = G.quest(r.quest); line.textContent = q.questions.length ? t('clerkQuestions') : t('clerkDone'); showQuest(q);
        });
      }).catch(function () { sending = false; line.textContent = t('clerkHello'); });
    }
    G.menu(sendBox, [
      { label: t('send'), action: function () {
        var text = ta.value;
        if (!text.trim()) { ta.focus(); return; }
        if (!guided && !G.guided()) { send(text); return; }
        if (!sending) G.askFirst(t('basics.sendAsk'), t(G.state.practice ? 'basics.sendDemo' : 'basics.sendCost') +
          '\n\n' + text, t('basics.sendYes'), function () { send(text); });
      } },
      { label: t('toTown'), action: function () { G.go('town'); } },
    ], { small: true, row: true });
    var sending = false;
    if (params.id && G.quest(params.id)) showQuest(G.quest(params.id)); else showOpen();
    ta.focus();
  };

  // ---------------- Quest Board ----------------
  var lastPoster;
  S.board = function () {
    paintBackdrop('board');
    var head = G.win(12, 12, 1128); head.innerHTML = '<span class="h1"></span> <span class="quiet"></span>';
    head.children[0].textContent = t('board'); head.children[1].textContent = '· ' + t(G.guided() ? 'basics.hint' : 'keys');
    if (G.guided()) head.appendChild(smallButton(t('basics.newQuest'), function () { G.go('counter'); }, 'note-btn queue-open'));
    head.appendChild(smallButton(t('queue.open'), function () { G.go('queue'); }, 'note-btn queue-open'));
    G.onKey(function (e) { if (e.key.toLowerCase() === 'q') { G.go('queue'); return true; } });
    var open = G.state.quests.filter(function (q) { return G.isOpen(q); });
    if (!open.length) {
      var w = G.win(300, 240, 552); w.appendChild(el('div', 'h1', t('noQuests')));
      if (G.guided()) {
        G.menu(w, [
          { label: t('basics.newQuest'), action: function () { G.go('counter'); } },
          { label: t('table.open'), action: function () { G.go('table', { from: 'counter' }); } },
          { label: t('toTown'), action: function () { G.go('town'); } },
        ], { small: true });
        return;
      }
      G.menu(w, [{ label: t('worldMap'), action: function () { G.go('worldmap', { from: 'board' }); } }, { label: t('raidBoard'), action: function () { G.go('raids'); } }, { label: t('counter'), action: function () { G.go('counter'); } }, { label: t('toTown'), action: function () { G.go('town'); } }], { small: true });
      return;
    }
    var pageSize = 6, pages = Math.ceil(open.length / pageSize), page = -1, posters = [], cur;
    var rack = el('div'); G.sceneEl.appendChild(rack);
    function poster(q, i) {
      var index = page * pageSize + i;
      var p = el('div', 'poster'); p.style.left = 24 + i * 186 + 'px'; p.style.top = (i % 2 ? 120 : 100) + 'px';
      p.tabIndex = 0; p.setAttribute('role', 'button');
      p.appendChild(el('div', 'wanted', t('wanted')));
      var f = G.foeCanvas(q, 2); f.style.maxWidth = '148px'; f.style.maxHeight = '120px'; p.appendChild(f);
      p.appendChild(el('div', 'tag', G.speciesName(q)));
      p.appendChild(el('div', 'qname', q.name));
      if (G.guided()) p.appendChild(el('div', 'tag', G.type(q.type)));
      else p.appendChild(el('div', 'tag', G.type(q.type) + ' · Lv ' + q.level + ' · ' + t('stage') + ' ' + (q.stage || 0) + ' · ' + q.hp + '/' + q.maxHp + ' HP'));
      var item = G.queued(q.id);
      p.appendChild(el('div', 'tag', item && item.state === 'blocked' ? t('queue.blocked') : q.questions.length ? t('needsAnswer') : !q.approved ? t('needsApproval') : (q.status && q.status !== 'lurking' ? t(q.status === 'fled' ? 'escaped' : q.status) : t('open'))));
      p.appendChild(el('div', 'tag', t('budget') + ' ' + q.budget + ' G'));
      if (!G.guided()) (q.affinities || []).slice(0, 2).forEach(function (a) { p.appendChild(el('div', 'tag', traitWords(a).label)); });
      p.addEventListener('focus', function () { select(index); });
      p.addEventListener('mouseenter', function () { if (!rack.contains(document.activeElement)) select(index); });
      p.addEventListener('click', function () { openQuest(q); });
      rack.appendChild(p); return p;
    }
    function openQuest(q) {
      lastPoster = q.id;
      var row = G.queued(q.id);
      if (row && row.state === 'review') return G.go('vault', { reviews: true, review: row.review });
      G.go(row && row.blockedBy.length ? 'queue' : q.questions.length ? 'counter' : 'warroom', { id: q.id });
    }
    var foot = G.win(12, 528, 1128);
    G.menu(foot, [{ label: t('worldMap'), action: function () { G.go('worldmap', { from: 'board' }); } }, { label: t('raidBoard'), action: function () { G.go('raids'); } }, { label: t('toTown'), action: function () { G.go('town'); } }], { small: true, row: true });
    var prev, next, status, ja = G.lang() === 'ja';
    if (pages > 1) {
      foot.style.cssText += ';display:flex;align-items:center;gap:12px';
      prev = smallButton(ja ? '◀ 前へ' : '◀ Previous', function () { turn(-1); }, 'note-btn board-prev');
      next = smallButton(ja ? '次へ ▶' : 'Next ▶', function () { turn(1); }, 'note-btn board-next');
      prev.style.marginLeft = 'auto';
      prev.setAttribute('aria-keyshortcuts', 'PageUp'); next.setAttribute('aria-keyshortcuts', 'PageDown');
      status = el('span', 'gold board-page'); status.setAttribute('role', 'status');
      foot.append(prev, status, next);
    }
    function select(i, focus) {
      cur = i;
      if (page !== Math.floor(i / pageSize)) {
        page = Math.floor(i / pageSize);
        rack.replaceChildren();
        posters = open.slice(page * pageSize, (page + 1) * pageSize).map(poster);
        if (status) {
          prev.disabled = page === 0; next.disabled = page === pages - 1;
          prev.style.opacity = prev.disabled ? '.55' : '1'; next.style.opacity = next.disabled ? '.55' : '1';
          status.textContent = ja ? (page + 1) + ' / ' + pages + ' ページ' : 'Page ' + (page + 1) + ' of ' + pages;
        }
      }
      posters.forEach(function (p, j) { p.classList.toggle('sel', j === i % pageSize); });
      if (focus) posters[i % pageSize].focus();
    }
    function turn(d) {
      if (page + d >= 0 && page + d < pages) select((page + d) * pageSize, true);
    }
    select(Math.max(0, open.findIndex(function (q) { return q.id === lastPoster; })));
    G.onKey(function (e) {
      if (e.key.toLowerCase() === 'q') { G.go('queue'); return true; }
      if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); turn(e.key === 'PageDown' ? 1 : -1); return true; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); select((cur + open.length + (e.key === 'ArrowRight' ? 1 : -1)) % open.length, true); return true;
      }
      if (e.key === 'Enter' || e.key === 'z' || e.key === 'Z' || (e.key === ' ' && rack.contains(document.activeElement))) {
        e.preventDefault(); openQuest(open[cur]); return true;
      }
      return false;
    });
  };

  // Every action still goes through the Counter, War Room or Vault.
  S.queue = function (params) {
    paintBackdrop('board');
    var queue = G.state.queue, rows = queue.rows;
    var top = G.win(20, 16, 1112, 76, 'queue-head');
    var list = G.win(20, 110, 578, 466, 'scroll queue-list');
    var panel = G.win(616, 110, 516, 466, 'scroll queue-detail');
    var selected = G.queued(params.id) || G.queued(queue.next) || rows[0];
    var editing = false;
    top.appendChild(el('div', 'h1 gold', t('queue.title')));
    top.appendChild(el('div', 'queue-next', queue.paused ? t('queue.paused') : queue.busy ? t('queue.busy')
      : queue.next ? t('queue.next', { name: G.queued(queue.next).name }) : t('queue.none')));
    top.appendChild(smallButton(t('queue.refresh'), function () { G.go('queue', { id: selected && selected.id }); }));
    top.appendChild(smallButton(t('board'), function () { G.go('board'); }));
    if (!rows.length) {
      list.appendChild(el('div', 'h1', t('noQuests')));
      panel.appendChild(smallButton(t('counter'), function () { G.go('counter'); }));
      return;
    }
    var buttons = rows.map(function (row) {
      var button = smallButton('', function () { show(row); }, 'queue-row');
      button.dataset.id = row.id;
      button.dataset.state = row.state;
      var sprite = G.foeCanvas(G.quest(row.id), 2);
      button.appendChild(sprite);
      var text = el('span');
      text.appendChild(el('span', 'queue-name', row.name));
      text.appendChild(el('span', 'quiet', row.id + (row.requires.length ? ' · ' + t('queue.after', { ids: row.requires.join(', ') }) : '')));
      button.appendChild(text);
      button.appendChild(el('span', 'queue-state', t('queue.' + row.state)));
      list.appendChild(button);
      return button;
    });
    function show(row) {
      selected = row;
      editing = false;
      buttons.forEach(function (b, i) { b.setAttribute('aria-pressed', String(row === rows[i])); });
      panel.replaceChildren();
      panel.scrollTop = 0;
      var q = G.quest(row.id);
      panel.appendChild(el('div', 'gold', row.id + ' · ' + t('queue.' + row.state)));
      panel.appendChild(el('div', 'h1', row.name));
      panel.appendChild(el('div', 'quiet', G.type(q.type) + ' · Lv ' + q.level + ' · ' + q.budget + ' G'));
      if (q.expedition) {
        var delivery = q.conditions.find(function (k) { return k.id === 'deliver'; });
        var owner = delivery && G.hero(delivery.owner);
        panel.appendChild(el('div', 'gold chain-owner', t('chain.stage', q.expedition) + ' · ' + (owner ? owner.name : t('chain.later'))));
        var review = q.conditions.find(function (k) { return k.id === 'review'; });
        if (review) panel.appendChild(el('div', 'chain-review', t('chain.check') + ' · ' + review.text));
      }
      var actions = el('div', 'queue-actions');
      panel.appendChild(actions);
      function action(label, fn, extra) {
        actions.appendChild(smallButton(t(label), fn, 'note-btn ' + (extra || '')));
      }
      if (row.state === 'review') action('vault', function () { G.go('vault', { reviews: true, review: row.review }); });
      if (row.state === 'interrupted') action('vault', function () { G.go('vault', { recover: row.recovery }); });
      if (row.state === 'active') action('nav.battle', function () { G.go('battle'); });
      if (row.state === 'questions') action('counter', function () { G.go('counter', { id: row.id }); });
      if (row.state === 'ready' || row.state === 'approval') action('warroom', function () { G.go('warroom', { id: row.id }); });
      if (!queue.busy && ['ready', 'blocked', 'questions', 'approval'].indexOf(row.state) >= 0)
        action('queue.edit', function () { edit(row); }, 'queue-edit');
      action('table.open', function () { G.go('table', { from: 'queue', id: row.id }); }, 'queue-table');
      if (!queue.busy && !queue.paused) {
        action('portable.open', function () { G.go('portable', { id: row.id }); }, 'queue-chronicle');
        action('returns.open', function () { G.go('returns', { id: row.id }); }, 'queue-returns');
      }
      panel.appendChild(el('div', 'queue-label', t('queue.inputs')));
      if (!row.requires.length) panel.appendChild(el('div', 'quiet', t('queue.independent')));
      row.requires.forEach(function (id) {
        var source = G.queued(id);
        if (!source) { panel.appendChild(el('div', 'warn', id)); return; }
        var link = smallButton('', function () { select(source); }, 'queue-link');
        link.appendChild(el('span', '', source.name));
        link.appendChild(el('span', source.state === 'kept' ? 'queue-next' : 'gold', t('queue.' + source.state)));
        panel.appendChild(link);
        if (source.revision && !G.guided()) panel.appendChild(el('div', 'quiet', source.revision.slice(0, 12)));
      });
      var children = rows.filter(function (r) { return r.requires.indexOf(row.id) >= 0; });
      if (children.length) {
        panel.appendChild(el('div', 'queue-label', t('queue.unlocks')));
        children.forEach(function (child) {
          panel.appendChild(smallButton(child.name, function () { select(child); }, 'queue-link'));
        });
      }
      if (!G.guided() || (row.requires.length && row.state === 'blocked') || row.state === 'changed')
        panel.appendChild(el('div', 'queue-tip', t(row.state === 'changed' ? 'queue.drift' : 'queue.help')));
    }
    function select(row) {
      show(row);
      var b = buttons[rows.indexOf(row)];
      b.focus({ preventScroll: true });
      b.scrollIntoView({ block: 'nearest' });
    }
    function edit(row) {
      editing = true;
      panel.replaceChildren();
      panel.scrollTop = 0;
      panel.appendChild(el('div', 'gold', t('queue.edit')));
      panel.appendChild(el('div', 'h1', row.name));
      panel.appendChild(el('div', 'quiet', t('queue.editHelp')));
      var choices = rows.filter(function (r) { return r !== row; }).map(function (r) {
        var label = el('label', 'queue-choice');
        var check = el('input'); check.type = 'checkbox'; check.value = r.id;
        check.checked = row.requires.indexOf(r.id) >= 0;
        label.appendChild(check);
        label.appendChild(el('span', '', r.id + ' · ' + r.name));
        panel.appendChild(label);
        return check;
      });
      var actions = el('div', 'queue-actions');
      panel.appendChild(actions);
      var save = smallButton(t('queue.save'), function () {
        var ids = choices.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
        save.disabled = true;
        G.cmd('questLinks', { id: row.id, expected: row.requires, requires: ids }).then(function () {
          if (G.current() === 'queue') G.go('queue', { id: row.id });
        }).catch(function () { save.disabled = false; });
      }, 'note-btn queue-save');
      actions.appendChild(save);
      actions.appendChild(smallButton(t('cancel'), function () { show(row); }));
    }
    show(selected);
    buttons[rows.indexOf(selected)].scrollIntoView({ block: 'nearest' });
    G.onKey(function (e) {
      if (e.key === 'Escape') { if (editing) show(selected); else G.go('board'); return true; }
      if (editing || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return false;
      e.preventDefault();
      select(rows[(rows.indexOf(selected) + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length]);
      return true;
    });
  };

  // ---------------- War Room (Scout, Plan, Party) ----------------
  S.warroom = function (params) {
    var s = G.state;
    var q = params.id ? G.quest(params.id) : (s.queue && G.quest(s.queue.next)) || s.quests.filter(function (x) { return G.isOpen(x); })[0];
    var queued = q && G.queued(q.id);
    if (queued && queued.state === 'blocked') { G.go('queue', { id: q.id }); return; }
    var stopped = (s.recoveries || []).find(function (r) { return q && r.quest === q.id; });
    if (stopped) { G.go('vault', { recover: stopped.id }); return; }
    if (!q) { G.go('board'); return; }
    paintBackdrop('warroom');
    var left = G.win(12, 8, 400, 576, 'scroll'); questCard(left, q);
    left.appendChild(G.illustration('strategy'));
    var mid = G.win(424, 8, 400, 512, 'scroll');
    var right = G.win(836, 8, 304, 512, 'scroll');
    var foot = G.win(424, 528, 716, 56);

    var guided = G.guided();
    var tactic = !s.fighting && G.tacticPicker(s);
    var tactics = el('div'), invite, invited = false;
    if (tactic) tactics.appendChild(tactic.box);
    // Rebuild only the tactics after an invitation. Preserve the chosen
    // workers, unsaved ownership edits, retry checkbox and formation.
    function showInvites(hint) {
      if (!hint || s.fighting) return;
      invite = G.recruitAdvice(G.state, hint, function () {
        invited = true;
        var single = tactic && tactic.select.value;
        var paired = tactic && tactic.pair && tactic.pair.value;
        tactics.replaceChildren();
        tactic = G.tacticPicker(G.state);
        if (tactic) {
          tactics.appendChild(tactic.box);
          if (paired && tactic.pair) tactic.pair.value = paired;
          if (single) {
            tactic.select.value = single;
            tactic.select.dispatchEvent(new Event('change'));
          }
          if (tactic.pair) {
            tactic.refresh(formation, fighterIds());
            tactic.suggest(hint);
          }
        }
        showInvites(hint);
        var nextButton = tactics.querySelector('.invite-specialist, .use-pair:enabled');
        if (nextButton && nextButton.getClientRects().length) nextButton.focus({ preventScroll: true });
      });
      if (invite) {
        tactics.prepend(invite);
        toggleInvites();
      }
    }
    function toggleInvites() {
      if (invite) invite.hidden = !!(tactic && (tactic.select.value || (tactic.pair && tactic.pair.value)));
    }
    tactics.addEventListener('change', toggleInvites, true);
    // Keep the player's picks for this redraw only. A suggested new
    // formation still needs its own review, including any extra turn.
    var carried = params.pairPlan;
    delete params.pairPlan;
    function redraw(replan) {
      if (!mid.isConnected) return;
      var next = { id: q.id };
      var pairId = tactic && tactic.pair && tactic.pair.value;
      if (pairId || invited || (replan !== true && picks.lead)) {
        next.pairPlan = { id: pairId || '', picks: picks, formation: replan === true ? null : formation,
          single: replan !== true && tactic && tactic.select.value, retry: replan !== true && retry.checked };
      }
      G.go('warroom', next);
    }
    var dirtyTeam = false;
    function editTeam(qq) {
      var box = el('details', 'quest-brief team-plan'), title = el('summary', 'gold', t('team.plan'));
      box.appendChild(title);
      box.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.stopPropagation();
        if (e.target === title) { e.preventDefault(); if (!e.repeat) box.open = !box.open; }
      });
      box.addEventListener('change', function () { dirtyTeam = true; });
      var owners = qq.conditions.map(function (k) {
        var row = el('label', '', '[' + k.id + '] ' + k.text);
        var sel = el('select'); sel.appendChild(new Option(t('team.auto'), ''));
        s.party.forEach(function (c) { sel.appendChild(new Option(c.name, c.id)); });
        sel.value = k.owner || ''; row.appendChild(sel); box.appendChild(row);
        return function () { return { condition: k.id, owner: sel.value }; };
      });
      var links = (qq.parts || []).map(function (part) {
        var row = el('div', '', part.id + ' · ' + part.name + ' · ' + t('team.after') + ' ');
        var choices = qq.parts.filter(function (p) { return p.id !== part.id; }).map(function (p) {
          var label = el('label', '', p.id), cb = el('input'); cb.type = 'checkbox'; cb.value = p.id;
          cb.checked = (part.after || []).indexOf(p.id) >= 0; label.prepend(cb); row.appendChild(label);
          return cb;
        });
        box.appendChild(row);
        return function () { return { id: part.id, after: choices.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }) }; };
      });
      var save = el('button', 'tinybtn', t('team.save'));
      save.addEventListener('click', function () {
        function value(f) { return f(); }
        G.cmd('teamPlan', { id: qq.id, expectedPlan: qq.planKey, owners: owners.map(value), after: links.map(value) })
          .then(redraw).catch(function () {});
      });
      box.appendChild(save);
      mid.appendChild(box);
    }
    function showPlan(qq) {
      mid.innerHTML = '';
      dirtyTeam = false;
      if (queued && queued.requires.length) mid.appendChild(smallButton(t('queue.inputs') + ' · ' + queued.requires.join(', '), function () {
        G.go('queue', { id: q.id });
      }));
      if (guided) {
        var key = qq.questions.length ? 'answer' : !qq.approved ? 'check' : 'ready';
        mid.appendChild(el('div', 'rt-empty', t('battleGuide.' + key)));
        if (qq.questions.length) mid.appendChild(smallButton(t('battleGuide.answerNow'), function () {
          G.go('counter', { id: qq.id });
        }));
      }
      if (!s.fighting) editTeam(qq);
      if (qq.risk && qq.risk.risky) { var rk = el('div', 'warn', '⚠ ' + t('risky') + ' ' + (qq.risk.reasons || []).map(window.tEngine).join('; ')); rk.style.whiteSpace = 'pre-wrap'; mid.appendChild(rk); mid.appendChild(el('div', 'quiet', t('riskyHelp'))); }
      if (!s.fighting) mid.appendChild(tactics);
      if (qq.scouting) { mid.appendChild(el('div', 'label', t('scoutReport'))); var sr = el('div'); sr.style.whiteSpace = 'pre-wrap'; sr.textContent = qq.scouting; mid.appendChild(sr); }
      if (qq.plan) { mid.appendChild(el('div', 'label', t('plan'))); var pl = el('div'); pl.style.whiteSpace = 'pre-wrap'; pl.textContent = qq.plan; mid.appendChild(pl); }
      if (qq.parts && qq.parts.length >= 2) { mid.appendChild(el('div', 'gold', t('split'))); qq.parts.forEach(function (p) { mid.appendChild(el('div', '', '• ' + p.name + (p.criteria.length ? '  [' + p.criteria.join(', ') + ']' : ''))); }); }
      if (!qq.scouting && !qq.plan) mid.appendChild(el('div', 'quiet', t('noPlan')));
      if (qq.questions.length) { mid.appendChild(el('div', 'gold', t('unclear'))); qq.questions.forEach(function (x) { mid.appendChild(el('div', '', '? ' + x)); }); }
    }
    showPlan(q);

    // Party slots: Lead, Support, then extra allies so a guild can field 5–8 heroes.
    // Work that came back from GitHub goes to the hero who did it, unless you swap.
    var picks = { lead: q.sentBackTo && G.hero(q.sentBackTo) ? q.sentBackTo : null, support: null, extras: [] };
    if (carried) {
      function present(id) { return id && G.hero(id) ? id : null; }
      picks = { lead: present(carried.picks.lead), support: present(carried.picks.support), extras: carried.picks.extras.map(present) };
      if (tactic && tactic.pair) tactic.pair.value = carried.id;
      if (tactic && carried.single) {
        tactic.select.value = carried.single;
        tactic.select.dispatchEvent(new Event('change'));
      }
      invited = true;
      if (carried.id && (!tactic || !tactic.pair || !tactic.pair.value)) {
        G.toast(G.lang() === 'ja' ? '二人の作戦を使えなくなりました。チームを確認してください。' : 'That pair is no longer available. Check your team.', true);
      }
    }
    var slotEls = {};
    right.appendChild(el('div', 'label', t('party')));
    var supportLabel;
    ['lead', 'support'].forEach(function (role) {
      var sl = el('div', 'slot'); sl.setAttribute('role', 'button'); sl.tabIndex = 0;
      sl.addEventListener('click', function () { cycle(role); });
      sl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { cycle(role); e.preventDefault(); } });
      var lab = el('div', 'quiet', t(role)); if (role === 'support') supportLabel = lab;
      right.appendChild(lab); right.appendChild(sl); slotEls[role] = sl;
    });
    var extraBox = el('div'); right.appendChild(extraBox);
    var addHeroBtn = el('button', 'tinybtn', t('addHero')); addHeroBtn.type = 'button';
    addHeroBtn.addEventListener('click', function () {
      if (fighterIds().length >= Math.min(8, G.state.party.length)) return;
      picks.extras.push(null); drawExtras();
    });
    right.appendChild(addHeroBtn);
    // Formation: Relay by default; Pincer (two approaches, the better one wins) costs about twice as much.
    var hasParts = q.parts && q.parts.length >= 2;
    var formations = hasParts ? ['relay', 'pincer', 'siege'] : ['relay', 'pincer'];
    var risky = !!(q.risk && q.risk.risky);
    var pickedFormation = false;
    var formation = hasParts ? 'siege' : risky && G.state.party.length >= 2 ? 'pincer' : 'relay';
    if (carried && formations.includes(carried.formation)) formation = carried.formation;
    var lostBefore = s.battles.some(function (x) { return x.quest === q.id && (x.outcome !== 'victory' || x.review === 'undone'); });
    var fRow = el('div'); fRow.style.cssText = 'margin-top:6px';
    var fLabel = el('div', 'quiet', t('formation')); right.appendChild(fLabel);
    var fBtns = el('div'); fBtns.style.cssText = 'display:flex;gap:14px';
    formations.forEach(function (f) {
      var bt = el('button', '', t(f)); bt.type = 'button';
      bt.style.cssText = 'font:inherit;font-size:16px;background:none;border:0;cursor:pointer;text-shadow:2px 2px 0 #020806';
      bt.addEventListener('click', function () { pickedFormation = true; formation = f; paintF(); });
      fBtns.appendChild(bt);
    });
    var fHelp = el('div', 'quiet'); fHelp.style.cssText = 'font-size:13px;line-height:18px';
    var retry = el('input'), retryLabel = el('label', 'relay-return', t('team.retry'));
    retry.type = 'checkbox'; retry.checked = !!(carried && carried.retry); retryLabel.prepend(retry);
    retryLabel.appendChild(el('div', 'quiet', t('team.cost')));
    function paintF() {
      [].forEach.call(fBtns.children, function (bt, i) { if (guided) bt.setAttribute('aria-pressed', String(formations[i] === formation)); bt.style.color = formations[i] === formation ? '#f5efe0' : '#a8b8d8'; });
      fHelp.textContent = formation === 'pincer' ? t('pincerHelp') : formation === 'siege' ? t('siegeHelp') + '\n' + siegeLines() : (lostBefore ? t('pincerHint') : t('relayHelp'));
      fHelp.style.whiteSpace = 'pre-wrap';
      retryLabel.hidden = formation !== 'relay';
      supportLabel.textContent = formation === 'pincer' ? t('secondLead') : t('support');
      if (tactic && tactic.pair) tactic.refresh(formation, fighterIds());
    }
    // Siege: parts go to the chosen heroes in turn, unless the part already names its hero.
    function siegeLines() {
      var heroes = fighterIds();
      return q.parts.map(function (p, i) {
        var owner = q.conditions.find(function (k) { return k.owner && p.criteria.indexOf(k.id) >= 0; });
        var who = p.hero || (owner && owner.owner) || heroes[i % Math.max(1, heroes.length)];
        var c = who && G.hero(who);
        return p.id + ' · ' + p.name + (c ? ' — ' + c.name : '') + ((p.after || []).length ? ' ← ' + p.after.join(', ') : '');
      }).join('\n');
    }
    if (guided) {
      fBtns.style.flexWrap = 'wrap'; fBtns.style.gap = '4px 8px';
      [].forEach.call(fBtns.children, function (bt) {
        bt.className = 'rt-btn'; bt.style.cssText = 'font-size:14px;padding:2px 5px;flex:auto';
      });
    }
    right.appendChild(fBtns); right.appendChild(fHelp); right.appendChild(retryLabel);
    right.appendChild(el('div', 'quiet', t('judge'))); var jn = el('div', '', t('judgeAuto')); jn.style.fontSize = '13px'; jn.style.lineHeight = '18px'; right.appendChild(jn);
    var comboBox = el('div'); comboBox.style.cssText = 'margin-top:6px;font-size:13px;line-height:18px'; right.appendChild(comboBox);
    function paintCombos() {
      var ids = fighterIds();
      var hits = (G.state.combos || []).filter(function (m) { return ids.indexOf(m.first) >= 0 && ids.indexOf(m.second) >= 0; });
      comboBox.innerHTML = '';
      hits.forEach(function (m) { comboBox.appendChild(el('div', 'gold', '⚡ ' + G.comboName(m.name, m.id))); comboBox.appendChild(el('div', 'quiet', m.text || '')); });
    }
    var warn = el('div', 'warn'); warn.style.cssText = 'font-size:13px;line-height:18px;margin-top:8px'; right.appendChild(warn);
    var note = el('div', 'quiet', t('clickToSwap')); note.style.cssText = 'font-size:13px;line-height:18px;margin-top:6px'; right.appendChild(note);

    function fighterIds() { return [picks.lead, picks.support].concat(picks.extras).filter(Boolean); }
    function takenIds(except) {
      return fighterIds().filter(function (id) { return id !== except; });
    }
    function paintSlot(sl, id) {
      sl.innerHTML = '';
      var c = id && G.hero(id);
      if (!c) { sl.appendChild(el('div', 'quiet', t('none'))); return; }
      sl.appendChild(G.portraitCanvas(c));
      var d = el('div'); d.innerHTML = '<div></div><div class="quiet" style="font-size:13px;line-height:18px"></div>';
      d.children[0].textContent = c.name; d.children[1].textContent = G.title(c.title) + ' · ' + t('poweredBy') + ' ' + G.company(c);
      sl.appendChild(d);
    }
    function drawSlot(role) { paintSlot(slotEls[role], picks[role]); }
    function drawExtras() {
      extraBox.innerHTML = '';
      picks.extras.forEach(function (id, idx) {
        extraBox.appendChild(el('div', 'quiet', t('extraSupport') + ' ' + (idx + 2)));
        var sl = el('div', 'slot'); sl.setAttribute('role', 'button'); sl.tabIndex = 0;
        sl.addEventListener('click', function () { cycleExtra(idx); });
        extraBox.appendChild(sl); paintSlot(sl, id);
      });
      addHeroBtn.style.display = fighterIds().length >= Math.min(8, G.state.party.length) ? 'none' : '';
    }
    function cycle(role) {
      var ids = [null].concat(G.state.party.map(function (c) { return c.id; }));
      if (role === 'lead') ids = ids.slice(1);
      var taken = takenIds(picks[role]);
      ids = ids.filter(function (id) { return id === null || taken.indexOf(id) < 0; });
      var i = ids.indexOf(picks[role]);
      picks[role] = ids[(i + 1) % ids.length];
      drawSlot(role); check(); paintF(); paintCombos();
    }
    function cycleExtra(idx) {
      var ids = [null].concat(G.state.party.map(function (c) { return c.id; }));
      var taken = takenIds(picks.extras[idx]);
      ids = ids.filter(function (id) { return id === null || taken.indexOf(id) < 0; });
      var i = ids.indexOf(picks.extras[idx]);
      picks.extras[idx] = ids[(i + 1) % ids.length];
      drawExtras(); check(); paintF(); paintCombos();
    }
    function check() {
      var list = [];
      if (picks.lead) list.push({ id: picks.lead, role: 'lead' });
      if (picks.support) list.push({ id: picks.support, role: 'support' });
      picks.extras.forEach(function (id) { if (id) list.push({ id: id, role: 'support' }); });
      G.cmd('check', { id: q.id, picks: list }).then(function (r) {
        warn.textContent = r.warnings.filter(function (w) { return !/No judge|Combo ready/.test(w); }).map(function (w) { return '⚠ ' + window.tEngine(w); }).join('\n');
        warn.style.whiteSpace = 'pre-wrap';
      }).catch(function () {});
    }
    G.cmd('suggest', { id: q.id }).then(function (r) {
      // A two-person local simulation can use both workers. Keep an
      // independent reviewer off the field when a connection is involved.
      var simulation = r.members.every(function (m) {
        var hero = G.hero(m.id);
        return hero && (hero.adapter === 'mock' || hero.adapter === 'shell');
      });
      if (!carried) r.members.forEach(function (m) {
        if (m.role === 'lead' && !picks.lead) picks.lead = m.id;
        else if (!q.expedition && (m.role === 'support' || simulation) && m.id !== picks.lead && !picks.support) picks.support = m.id;
      });
      if (!pickedFormation && !(carried && carried.formation) && formation === 'pincer' && !picks.support) formation = 'relay';
      drawSlot('lead'); drawSlot('support'); drawExtras(); paintF();
      if (tactic && tactic.pair && r.pairAdvice) tactic.suggest(r.pairAdvice);
      showInvites(r.recruitAdvice);
      if (!r.councilSure) note.textContent = t('councilUnsure') + ' ' + t('clickToSwap');
      check(); paintCombos();
    }).catch(function () { drawSlot('lead'); drawSlot('support'); drawExtras(); });

    var items = [];
    function plan() {
      mid.innerHTML = ''; mid.appendChild(el('div', 'typing', t('planning')));
      if (!s.fighting) mid.appendChild(tactics);
      G.cmd('plan', { id: q.id, expectedPlan: q.planKey }).then(function (r) {
        // Rebuild the approval and departure controls for the new plan too.
        if (mid.isConnected) redraw(r.verdict === 'split' || !!(r.risk && r.risk.risky));
      }).catch(function () { showPlan(q); });
    }
    items.push({ label: t('scoutPlan'), action: function () {
      if (!guided && !G.guided()) { plan(); return; }
      G.askFirst(t('battleGuide.plan'), t(G.simulatedTeam() ? 'battleGuide.planPractice' : 'battleGuide.planCost'), t('battleGuide.yesPlan'), plan);
    } });
    if (!q.approved) items.push({ label: t('approve'), action: function () { G.cmd('approve', { id: q.id, expectedPlan: q.planKey }).then(redraw).catch(function () {}); } });
    items.push({ label: t('depart'), disabled: !q.approved || q.questions.length > 0 || !!s.fighting, action: function () {
      var party = fighterIds();
      if (dirtyTeam) { G.toast(t('team.dirty'), true); return; }
      var synergy = tactic && tactic.pair && tactic.pair.value;
      if (synergy) {
        var problem = tactic.refresh(formation, party);
        if (problem) { tactic.pair.focus(); G.toast(problem, true); return; }
      }
      if (formation === 'pincer' && party.length < 2) { G.toast(t('pincerNeedsTwo'), true); return; }
      var request = { id: q.id, expectedPlan: q.planKey, party: party, formation: formation, returnOnce: formation === 'relay' && retry.checked,
        interactive: !!(G.state.settings && (G.state.settings.checkpoints || G.state.settings.playStyle === 'tactician')),
        overdrive: !!(G.state.overdrive >= 100 && (q.level >= 8 || q.kind === 'dragon')) };
      // Rally could replace Relay and change who performs each step.
      if (synergy) { request.synergy = synergy; request.overdrive = false; }
      else if (tactic && tactic.select.value) request.tactic = tactic.select.value;
      function start() { G.cmd('battle', request).then(function () { G.go('battle'); }).catch(function () {}); }
      if (!guided && !G.guided()) { start(); return; }
      var simulated = G.simulatedTeam(party);
      var team = party.map(function (id) { return (G.hero(id) || {}).name || t('recommended'); }).join(', ') || t('recommended');
      var detail = t(simulated ? 'battleGuide.practicePrice' : 'battleGuide.price', { team: team, gold: q.budget, mode: t(formation) });
      if (formation === 'pincer' && !simulated) detail += ' ' + t('pincerHelp');
      if (formation === 'relay' && retry.checked) detail += ' ' + t('team.cost');
      if (request.tactic) detail += '\n\n' + tactic.select.selectedOptions[0].text + '\n' + G.tacticText(request.tactic).help;
      if (synergy) detail += '\n\n' + tactic.summary();
      G.askFirst(t('battleGuide.start', { name: q.name }), detail, t('battleGuide.yesStart'), start);
    } });
    items.push({ label: t('closeQuest'), disabled: !!s.fighting, action: function () {
      // Finished some other way (for example, you kept a retreat's work), or no longer wanted.
      var box = G.win(300, 200, 552, null); box.style.zIndex = 40;
      box.appendChild(el('div', 'h1', t('closeQuest'))); box.appendChild(el('div', 'quiet', t('closeHelp')));
      var m = el('div'); box.appendChild(m);
      var done = function (how) { G.cmd('closeQuest', { id: q.id, how: how }).then(function (r) { G.toast(r.message); G.go('board'); }).catch(function (e) { G.toast(e.message, true); box.remove(); }); };
      G.menu(m, [{ label: t('closeDone'), action: function () { done('done'); } }, { label: t('closeDrop'), action: function () { done('drop'); } },
        { label: t('cancel'), action: function () { box.remove(); redraw(); } }], {});
    } });
    items.push({ label: t('back'), action: function () { G.go('board'); } });
    G.menu(foot, items, { row: true, small: true });
    paintF();
  };

  // ---------------- Treasure Vault (Review) ----------------
  /** A small button inside a scene. Enter presses it, not the scene's own menu. */
  function smallButton(label, action, cls) {
    var b = el('button', cls || 'note-btn', label); b.type = 'button'; b.addEventListener('click', action);
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    return b;
  }

  /** A web page this battle made: its picture, and what the browser noticed. */
  function pageView(p, write) {
    var box = el('div', 'page-look');
    if (p.picture) {
      var img = el('img'); img.alt = t('page.alt', { page: p.page });
      G.blob('/api/pages/' + encodeURIComponent(p.picture)).then(function (b) { if (b) img.src = URL.createObjectURL(b); });
      img.addEventListener('click', function () { img.classList.toggle('big'); G.playSfx('blip'); });
      box.appendChild(img);
    }
    var d = el('div'); d.appendChild(el('div', 'gold', p.page));
    if (p.skipped) d.appendChild(el('div', 'quiet', t('page.' + p.skipped)));
    else if (!p.problems.length) d.appendChild(el('div', '', p.outside ? '' : '✔ ' + t('page.fine')));
    p.problems.forEach(function (x) { d.appendChild(el('div', 'warn', '✖ ' + t('page.' + x.kind, { what: x.detail }))); });
    if (p.outside) d.appendChild(el('div', 'quiet', t('page.outside', { what: p.outside.join(', ') })));
    if (write && p.picture && p.size) d.appendChild(smallButton('✎ ' + t('note.write'), write));
    box.appendChild(d); return box;
  }
  /** Keep a battle's work. When it takes many files away, the server answers with the list instead of keeping it. */
  function keepWork(id, other, agreed, key, partial) {
    G.cmd('keep', { id: id, other: other, agreed: agreed, key: key, partial: partial }).then(function (r) {
      if (r.losses) { G.go('vault', { id: id, other: other, key: key, partial: partial, losses: r.losses }); return; }
      G.toast(r.message); G.go('vault', { kept: id });
    }).catch(function () { if (G.current() === 'vault') G.go('vault', { reviews: true, review: id, other: other }); });
  }
  /** The mass-deletion alarm: what would go, in groups. The cursor starts on the way back, never on yes. */
  function massLoss(p) {
    var l = p.losses, w = G.win(176, 60, 800, null, 'scroll'); w.style.maxHeight = '528px';
    w.classList.add('loss-win'); w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-label', t('lossTitle'));
    w.appendChild(el('div', 'h2 loss-title', '⚠ ' + t('lossTitle')));
    w.appendChild(el('div', 'h1', t('lossLine', { n: l.total, of: l.of })));
    l.groups.forEach(function (g) {
      var row = el('div', 'loss-group');
      row.appendChild(el('div', g.kind === 'moved' ? 'gold' : 'loss-bad', t('loss.' + g.kind, { n: g.count, folder: g.folder === './' ? t('lossTop') : g.folder })));
      row.appendChild(el('div', 'quiet loss-files', g.examples.join(' · ') + (g.count > g.examples.length ? ' · ' + t('lossMore', { n: g.count - g.examples.length }) : '')));
      w.appendChild(row);
    });
    if (l.moreGroups) w.appendChild(el('div', 'quiet', t('lossFolders', { n: l.moreGroups })));
    w.appendChild(el('div', '', t('lossExplain')));
    G.menu(w, [
      { label: t('lossBack'), action: function () { G.go('vault'); } },
      { label: t('lossKeep', { n: l.total }), action: function () { keepWork(p.id, p.other, l.total, p.key, p.partial); } },
    ], { row: true });
  }

  /** Write on the picture: click a spot, say what to change, and the same heroes carry on from their work. */
  var drafts = {}; // battle id -> notes not sent yet, so walking away loses nothing
  S.notes = function (params) {
    var b = G.state.battles.filter(function (x) { return x.id === params.id && x.review === 'pending'; })[0];
    var p = b && b.pages.filter(function (x) { return x.page === params.page && x.picture && x.size; })[0];
    if (!p) { G.go('vault'); return; }
    paintBackdrop('hall');
    var notes = drafts[b.id] = drafts[b.id] || [], MAX = 10;
    var left = G.win(12, 8, 788, 576, 'scroll note-page'), right = G.win(812, 8, 328, 576, 'scroll');
    var paper = el('div', 'note-paper'); paper.tabIndex = 0; paper.setAttribute('role', 'group'); paper.setAttribute('aria-label', t('page.alt', { page: p.page }) + ' ' + t('note.keys'));
    var img = el('img'); img.alt = ''; img.style.aspectRatio = p.size.width + ' / ' + p.size.height; paper.appendChild(img); left.appendChild(paper);
    G.blob('/api/pages/' + encodeURIComponent(p.picture)).then(function (x) { if (x) img.src = URL.createObjectURL(x); });
    right.appendChild(el('div', 'h2', t('note.title'))); right.appendChild(el('div', 'quiet', t('note.help')));
    var list = el('div'); right.appendChild(list);
    var foot = el('div'); right.appendChild(foot);
    var at = null, aim = el('div', 'note-aim'); aim.hidden = true; paper.appendChild(aim);
    function put(node, x, y) { node.style.left = (x / p.size.width * 100) + '%'; node.style.top = (y / p.size.height * 100) + '%'; }
    function add(x, y) {
      if (notes.length >= MAX) { G.toast(t('note.full', { n: MAX }), true); return; }
      var empty = notes.filter(function (n) { return !n.text.trim(); })[0]; // an unused note moves; it doesn't pile up
      var n = empty || { text: '' }; n.page = p.page; if (!empty) notes.push(n);
      if (x === undefined) { delete n.x; delete n.y; } else { n.x = Math.round(x); n.y = Math.round(y); }
      draw(n);
    }
    function send() {
      var said = notes.filter(function (n) { return n.text.trim(); });
      if (!said.length) { G.toast(t('note.none'), true); return; }
      function revise() {
        G.cmd('pageNotes', { id: b.quest, battle: b.id, notes: said }).then(function () { delete drafts[b.id]; G.go('battle'); }, function () {});
      }
      if (G.guided()) G.askFirst(t('battleGuide.revise'), t('battleGuide.reviseCost'), t('battleGuide.yesRevise'), revise);
      else revise();
    }
    function draw(focus) {
      list.innerHTML = ''; [].forEach.call(paper.querySelectorAll('.note-pin'), function (x) { x.remove(); });
      notes.forEach(function (n, i) {
        var row = el('div', 'note-row'), ta = el('textarea'); ta.rows = 3; ta.maxLength = 500; ta.value = n.text; ta.placeholder = t('note.ask');
        ta.setAttribute('aria-label', t('note.one', { n: i + 1 })); ta.addEventListener('input', function () { n.text = ta.value; });
        var where = n.page === p.page ? (n.x === undefined ? t('note.whole') : '') : n.page;
        row.appendChild(el('span', 'note-num', String(i + 1))); row.appendChild(ta);
        var rm = smallButton('✕', function () { notes.splice(i, 1); draw(); }); rm.setAttribute('aria-label', t('note.remove', { n: i + 1 })); row.appendChild(rm);
        if (where) row.appendChild(el('div', 'quiet note-where', where));
        list.appendChild(row);
        if (n.page === p.page && n.x !== undefined) {
          var pin = smallButton(String(i + 1), function (e) { e.stopPropagation(); ta.focus(); }, 'note-pin'); put(pin, n.x, n.y); pin.setAttribute('aria-label', t('note.one', { n: i + 1 })); paper.appendChild(pin);
        }
        if (n === focus) ta.focus({ preventScroll: false });
      });
    }
    paper.addEventListener('click', function (e) {
      var r = img.getBoundingClientRect(); if (!r.width) return;
      G.playSfx('blip'); add((e.clientX - r.left) / r.width * p.size.width, (e.clientY - r.top) / r.height * p.size.height);
    });
    // The same with the keyboard: the arrows move a mark, Enter writes a note there.
    paper.addEventListener('blur', function () { aim.hidden = true; });
    paper.addEventListener('keydown', function (e) {
      if (e.target !== paper) return;
      var step = e.shiftKey ? 120 : 24, d = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] }[e.key];
      if (!d && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (!at) at = [p.size.width / 2, 200];
      if (!d) { add(at[0], at[1]); return; }
      at = [Math.max(0, Math.min(p.size.width, at[0] + d[0])), Math.max(0, Math.min(p.size.height, at[1] + d[1]))];
      put(aim, at[0], at[1]); aim.hidden = false; if (aim.scrollIntoView) aim.scrollIntoView({ block: 'nearest' });
    });
    var others = b.pages.filter(function (x) { return x.picture && x.size; }), next = others[(others.indexOf(p) + 1) % others.length];
    G.menu(foot, [{ label: t('note.send'), disabled: !!G.state.fighting, action: send }, { label: t('note.addWhole'), action: function () { add(); } }]
      .concat(others.length > 1 ? [{ label: t('note.next', { page: next.page }), action: function () { G.go('notes', { id: b.id, page: next.page }); } }] : [])
      .concat([{ label: t('back'), action: function () { G.go('vault'); } }]), { small: true });
    G.onKey(function (e) { if (e.key === 'Escape') { G.go('vault'); e.preventDefault(); return true; } return false; });
    draw();
  };

  function questBrief(brief) {
    var box = el('details', 'quest-brief');
    var title = el('summary', 'gold', t('brief.title'));
    // Keep Enter and Space on the disclosure, away from the Vault's Keep action.
    title.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) box.open = !box.open;
    });
    box.appendChild(title);
    if (brief.team) {
      brief.team.assignments.forEach(function (a) {
        var hero = G.hero(a.hero);
        box.appendChild(el('div', a.state === 'joined' ? 'quiet' : 'gold', a.part + ' · ' + (hero ? hero.name : a.hero) +
          ' · ' + t('team.' + a.state) + (a.blockedBy ? ' ← ' + a.blockedBy : '')));
      });
      brief.team.requests.forEach(function (r) {
        var status = t('team.' + r.status) + (r.reason ? ' · ' + t('team.' + r.reason) : '');
        box.appendChild(el('div', r.status === 'player' ? 'gold' : 'quiet', r.from + ' → ' + r.to + ' [' + r.condition + '] · ' + status));
        if (r.status !== 'superseded' && (r.status !== 'verified' || r.question || r.reply !== '✓'))
          box.appendChild(el('div', '', (r.question || t('team.check')) + (r.reply ? ' → ' + r.reply : '')));
      });
    }
    brief.turns.forEach(function (turn) {
      var hero = G.hero(turn.hero);
      var who = hero ? hero.name : turn.hero;
      var detail = turn.state === 'current' ? turn.files.join(', ') || t('brief.none') : t('brief.' + turn.state);
      box.appendChild(el('div', '', who + ' · ' + turn.revision + ' — ' + detail));
    });
    var checks = (brief.passing || []).map(function (id) { return '✔ ' + id; })
      .concat((brief.failing || []).map(function (id) { return '✖ ' + id; }));
    if (checks.length) box.appendChild(el('div', 'quiet', t('brief.tests') + ' · ' + checks.join(' · ')));
    if (brief.lessons) box.appendChild(el('div', 'quiet', t('brief.lessons', { n: brief.lessons })));
    return box;
  }

  function interruptedDraft(w, r, params, others, pending) {
    var q = G.quest(r.quest), s = G.state;
    w.classList.add('recovery');
    function show(extra) { G.go('vault', Object.assign({ recover: r.id }, extra)); }
    function names(ids) { return ids.map(function (id) { return (G.hero(id) || {}).name || id; }).join(', ') || '—'; }
    function line(key, text, label) {
      var row = el('div', 'recovery-line');
      row.appendChild(el('span', 'quiet', label || t('recovery.' + key)));
      row.appendChild(el('span', '', text));
      w.appendChild(row);
    }
    w.appendChild(el('div', 'gold', t('recovery.title') + ' · ' + r.id));
    w.appendChild(el('div', 'h1', q ? q.name : r.quest));
    line('point', r.revision ? r.revision.slice(0, 12) : t('recovery.none'));
    var siege = r.siege;
    if (siege) {
      siege.jobs.forEach(function (job) {
        var text = job.state === 'running' ? t('recovery.unfinished') : t('team.' + job.state);
        if (job.after.length) text += ' · ' + t('recovery.after', { parts: job.after.join(', ') });
        if (job.revision) text += ' · ' + job.revision.slice(0, 10);
        if (job.gold || job.mp) text += ' · ' + job.gold + ' G · ' + job.mp + ' MP';
        line('pending', text, job.part + ' · ' + names([job.hero]));
      });
    } else {
      line('completed', names(r.completed));
      line('pending', names(r.pending));
    }
    r.requests.forEach(function (p) {
      line('open', names([p.from]) + ' → ' + names([p.to]) + ' [' + p.condition + ']');
    });
    line('spent', r.gold + ' G · ' + r.mp + ' MP');
    if (r.uncertain) w.appendChild(el('div', 'warn', t('recovery.cost')));
    var actions = el('div');
    if (params.decision) {
      var hero = G.hero(params.hero);
      var resume = params.decision === 'resume';
      var remaining = siege && siege.jobs.filter(function (j) { return j.state !== 'joined'; });
      var promptKey = resume && siege ? (remaining.length ? 'siege' : 'review') : params.decision;
      w.appendChild(el('div', 'recovery-help', t('recovery.confirm.' + promptKey, {
        hero: hero ? hero.name + ' · ' + G.company(hero) : '', gold: r.goldCap,
        jobs: remaining && remaining.map(function (j) {
          var h = G.hero(j.hero);
          return j.part + ' · ' + (h ? h.name + ' (' + G.company(h) + ')' : j.hero);
        }).join(', '),
      })));
      w.appendChild(actions);
      G.menu(actions, [
        { label: t(G.guided() ? 'battleGuide.no' : 'cancel'), action: function () { show(); } },
        { label: t((G.guided() ? 'battleGuide.confirm.' : 'recovery.') + params.decision), disabled: !!s.fighting || (resume && ((!siege && !hero) || !r.resumable)), action: function () {
          var op = resume ? G.cmd('battle', { id: r.quest, recover: r.id, party: siege ? siege.party : [hero.id], confirm: true })
            : G.cmd('dismissRecovery', { id: r.quest, battle: r.id, action: params.decision, confirm: true });
          op.then(function () { G.go(resume ? 'battle' : 'vault'); }).catch(function () { show(); });
        } },
      ], { row: true, small: true });
      return;
    }
    w.appendChild(el('div', 'recovery-help', t('recovery.' + (r.resumable ? (siege ? 'siege' : 'help') : r.kind === 'inPlace' ? 'inPlace' : 'inspectOnly'))));
    var choose = el('select');
    if (r.resumable && !siege) {
      var label = el('label', 'recovery-line', t('recovery.hero'));
      var prompt = el('option', '', t('recovery.choose')); prompt.value = ''; choose.appendChild(prompt);
      s.party.forEach(function (h) {
        var o = el('option', '', h.name + ' · ' + G.company(h) + ' · ' + scope(h));
        o.value = h.id; o.disabled = h.mode === 'unavailable' || h.status.includes('resting'); choose.appendChild(o);
      });
      label.appendChild(choose); w.appendChild(label);
    }
    var details = el('div', 'recovery-files');
    details.setAttribute('aria-live', 'polite');
    var items = [];
    if (r.kind !== 'inPlace') items.push({ label: t('recovery.inspect'), action: function () {
      G.cmd('recoveryInfo', { id: r.quest, battle: r.id }).then(function (info) {
        details.textContent = info.branch + (info.dirty ? ' · ' + t('recovery.dirty') : '') + '\n' + info.summary;
        if (siege) siege.jobs.forEach(function (job) {
          if (job.branch) details.textContent += '\n' + t('recovery.unfinished') + ' · ' + job.part + ' · ' + job.branch;
        });
      }).catch(function () { details.textContent = 'fcrpg/' + r.id + '\n' + r.files.join(', '); });
    } });
    if (r.resumable) items.push({ label: t('recovery.resume'), disabled: !!s.fighting || !q || q.approved === false, action: function () {
      if (!siege && !choose.value) { choose.focus(); return; }
      show({ decision: 'resume', hero: choose.value });
    } });
    items.push({ label: t('recovery.aside'), disabled: !!s.fighting, action: function () { show({ decision: 'aside' }); } });
    if (r.kind === 'relay') items.push({ label: t('recovery.discard'), disabled: !!s.fighting, action: function () { show({ decision: 'discard' }); } });
    items.push({ label: t('later'), action: function () { G.go('town'); } });
    w.appendChild(actions); G.menu(actions, items, { row: true, small: true });
    if (others.length > 1) w.appendChild(smallButton(t('recovery.next'), function () {
      G.go('vault', { recover: others[(others.indexOf(r) + 1) % others.length].id });
    }));
    if (pending.length) w.appendChild(smallButton(t('recovery.reviews'), function () { G.go('vault', { reviews: true }); }));
    w.appendChild(details);
  }

  S.vault = function (params) {
    paintBackdrop('vault');
    if (params && params.losses) { massLoss(params); return; }
    var pending = G.state.battles.filter(function (b) { return b.review === 'pending'; });
    var w = G.win(176, 60, 800, null, 'scroll'); w.style.maxHeight = '528px';
    w.appendChild(el('div', 'h2', t('vaultTitle')));
    // Only the successful Keep command passes this one-shot receipt. Opening
    // an old record, including via Back, must never repeat the celebration.
    if (params.kept) {
      var id = params.kept;
      delete params.kept;
      var kept = G.state.battles.find(function (b) { return b.id === id && b.review === 'kept'; });
      if (kept) {
        if (kept.confirmed) G.playSfx('victory');
        var route = G.state.queue;
        var next = kept.confirmed && route && !route.busy && !route.paused && route.rows.find(function (row) {
          return row.state === 'ready' && row.requires.includes(kept.quest);
        });
        var won = G.quest(kept.quest);
        w.classList.add('kept-result');
        w.style.top = '100px';
        w.style.maxHeight = '396px';
        var party = el('div', 'kept-party');
        kept.party.map(G.hero).filter(Boolean).forEach(function (hero) {
          party.appendChild(G.battleHeroCanvas(hero, kept.confirmed ? 'victory' : 'idle', 2));
        });
        w.appendChild(party);
        w.appendChild(el('div', 'h1 gold', kept.confirmed ? t('cue.kept', { name: won ? won.name : kept.quest }) : t('cue.unfinished')));
        if (next) w.appendChild(el('div', 'label', t('cue.next', { name: next.name })));
        var choices = [{ label: t('vaultTitle'), action: function () { G.go('vault'); } }];
        if (kept.confirmed && G.state.practice && G.showSteps()) {
          choices.push({ label: G.lang() === 'ja' ? '自分のプロジェクトの始め方' : 'How to start my own project', action: G.projectLesson });
        }
        if (next) choices.unshift({ label: t('cue.see'), action: function () { G.go('queue', { id: next.id }); } });
        choices.push({ label: t('toTown'), action: function () { G.go('town'); } });
        G.menu(w, choices);
        return;
      }
    }
    var drafts = G.state.recoveries || [];
    if (drafts.length && !params.reviews) {
      var draft = params.recover ? drafts.find(function (r) { return r.id === params.recover; }) : drafts[0];
      if (draft) { interruptedDraft(w, draft, params, drafts, pending); return; }
      G.go('vault'); return;
    }
    if (drafts.length) w.appendChild(smallButton(t('recovery.title'), function () { G.go('vault'); }));
    if (!pending.length) { w.appendChild(el('div', 'quiet', t('nothingWaiting'))); G.backButton(w); return; }
    var b = params.review ? pending.find(function (x) { return x.id === params.review; }) : pending[pending.length - 1];
    if (!b) { G.go('queue'); return; }
    var q = G.quest(b.quest);
    var frame = w;
    frame.classList.remove('scroll');
    frame.classList.add('vault-review');
    frame.style.cssText = 'left:126px;top:47px;width:900px;height:550px';
    frame.appendChild(el('div', 'h1', q ? q.name : b.quest));
    w = el('div', 'vault-scroll scroll');
    frame.appendChild(w);
    var goals = el('div', 'vault-goals'), bar = el('div', 'vault-bar');
    w.appendChild(goals);
    frame.appendChild(bar);
    if (G.tacticText(b.tactic)) w.appendChild(G.tacticReview(b));
    if (b.pairing && G.synergyText(b.synergy)) w.appendChild(G.synergyReview(b));
    if (b.handoff && b.handoff.turns.length) {
      var team = b.handoff.team;
      if (team && (team.requests.some(function (r) { return r.status === 'player'; }) ||
          team.assignments.some(function (a) { return a.state !== 'joined'; }))) w.appendChild(el('div', 'gold', t('team.stop')));
      w.appendChild(questBrief(b.handoff));
    }
    if (b.notes) { var n = el('div', 'quiet'); n.style.fontSize = '13px'; n.style.lineHeight = '18px';
      var simulated = G.state.practice && /^(?:Mock review\.\s*)+(?:Waiting for you to confirm: [\w, -]+\.)?$/.test(b.notes);
      n.textContent = simulated ? (G.lang() === 'ja' ? '練習用の判定です。' : 'This is a practice review.') : tEngine(b.notes.replace(/Waiting for you to confirm: [^.]+\.$/, '').trim());
      w.appendChild(n);
    }
    if ((b.asked || []).length) {
      w.appendChild(el('div', 'gold', t('note.asked', { n: b.round })));
      b.asked.forEach(function (note) { w.appendChild(el('div', '', '✎ ' + note.text)); });
    }
    (b.pages || []).forEach(function (p) { w.appendChild(pageView(p, b.hasAlternate || G.state.fighting ? null : function () { G.go('notes', { id: b.id, page: p.page }); })); });
    w.appendChild(el('div', 'quiet', t('vaultExplain')));
    var why = el('textarea'); why.rows = 2; why.placeholder = t('whyUndo'); why.setAttribute('aria-label', t('whyUndo')); w.appendChild(why);
    function undo() {
      G.cmd('undo', { id: b.id, why: why.value }).then(function (r) { G.toast(r.message); G.go('vault'); });
    }
    G.vaultGoals(goals, bar, b, q, params.other === true, keepWork, function () {
      if (!G.guided()) { undo(); return; }
      G.askFirst(t('battleGuide.undo'), t(why.value.trim() ? 'battleGuide.undoRule' : 'battleGuide.undoCost'), t('battleGuide.yesUndo'), undo);
    });
  };

  // ---------------- Tavern (recruit) ----------------
  function scope(c) {
    var label = t('ability.' + c.mode);
    if (c.adapter === 'codex' && c.mode === 'edit') label += ' · ' + t('ability.codex');
    return label;
  }
  // Preview the normal four in Setup. The other cards recruit one simulated
  // hero at a time, independently of any live connection selected in the form.
  function practiceCards(parent, setup, joined) {
    function available(list) {
      return (list || []).filter(function (p) {
        return !G.state.party.some(function (c) { return c.id === p.name.toLowerCase() || c.name.toLowerCase() === p.name.toLowerCase(); });
      });
    }
    var familiar = available(G.state.practiceHeroes), specialists = available(G.state.practiceSpecialists);
    if (!familiar.length && !specialists.length) return;
    var box = el('details', 'practice-cards');
    box.open = G.state.party.every(function (c) { return c.adapter === 'mock'; });
    var title = el('summary', 'gold', t('crew.meet'));
    title.style.cursor = 'pointer';
    title.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    var showing = !familiar.length, swap;
    if (familiar.length && specialists.length) {
      swap = smallButton('', function () {
        showing = !showing;
        box.open = true;
        render();
      }, 'rt-btn');
      swap.dataset.crew = 'specialists';
      swap.style.cssText = 'float:right;padding:0 8px;line-height:20px';
      parent.appendChild(swap);
    }
    function row(heroes, team) {
      if (!heroes.length) return;
      if (setup && !showing) box.appendChild(el('div', 'quiet', t(team ? 'crew.team' : 'crew.extra')));
      var line = el('div', 'rt-seats');
      heroes.forEach(function (h) {
        var id = h.name.toLowerCase(), job = t('jobs.' + h.job);
        var role = t('crew.' + h.job), race = t('races.' + h.race);
        if (h.specialty) {
          job = t('specialty.' + h.specialty + '.title');
          role = t('specialty.' + h.specialty + '.role');
        }
        var card = team ? el('div', 'rt-seat') : smallButton('', invite, 'rt-btn rt-seat');
        card.style.textAlign = 'center'; card.dataset.practiceHero = id;
        var face = G.portraitCanvas({ id: id, name: h.name, job: h.job, specialty: h.specialty, tier: 0, adapter: 'mock', look: h });
        face.style.width = face.style.height = '64px';
        face.setAttribute('aria-hidden', 'true');
        card.appendChild(face);
        card.appendChild(el('div', 'gold', (team ? '' : '+ ') + h.name));
        card.appendChild(el('div', '', G.guided() ? role : job));
        card.title = race + ' · ' + job + ' · ' + role;
        if (!team) card.setAttribute('aria-label', t('crew.invite', { name: h.name }) + ' ' + card.title);
        line.appendChild(card);
        function invite() {
          var detail = card.title + '\n' + (h.specialty ? t('specialty.hint', { name: h.name }) + '\n' : '') + t('firstSteps.practice');
          G.askFirst(t('crew.invite', { name: h.name }), detail, t('crew.yes'), function () {
            if (!card.isConnected || card.disabled) return;
            card.disabled = true;
            var add = h.specialty ? G.cmd('recruitPracticeSpecialist', { id: id }) :
              G.cmd('recruit', { name: h.name, job: h.job, provider: 'mock', race: h.race, build: h.build });
            add.then(G.refresh).then(function () {
              if (!box.isConnected) return;
              var message = t('crew.joined', { name: h.name });
              if (card.isConnected) card.replaceWith(el('div', 'rt-seat quiet', message));
              else render();
              if (document.activeElement === document.body) title.focus({ preventScroll: true });
              if (joined && G.hero(id)) joined(G.hero(id));
              G.toast(message);
            }).catch(function () { card.disabled = false; });
          });
        }
      });
      box.appendChild(line);
    }
    function render() {
      title.textContent = t(showing ? 'specialty.meet' : 'crew.meet');
      if (swap) swap.textContent = t(showing ? 'specialty.back' : 'specialty.more');
      box.replaceChildren(title);
      var group = available(showing ? specialists : familiar);
      if (!group.length) box.appendChild(el('div', 'quiet', t('specialty.full')));
      if (showing) {
        row(group.slice(0, 3), false);
        row(group.slice(3), false);
      } else {
        row(group.filter(function (h) { return h.starter; }), setup);
        row(group.filter(function (h) { return !h.starter; }), false);
      }
    }
    render();
    parent.appendChild(box);
  }
  S.tavern = function (params) {
    paintBackdrop('tavern');
    var list = G.win(12, 8, 560, 576, 'scroll');
    list.appendChild(smallButton(t('table.open'), function () { G.go('table', { from: 'tavern' }); }, 'note-btn table-open'));
    list.appendChild(el('div', 'h1', t('tavern')));
    var hint = el('div', 'quiet', t(G.state.party.length ? 'cardHint' : 'tavernEmpty'));
    list.appendChild(hint);
    var gathering = G.illustration('tavern');
    gathering.style.width = G.state.party.length ? '338px' : '296px';
    list.appendChild(gathering);
    var choices = [], badges = [];
    function titleOf(p) { return p.id === 'mock' ? t('practice') : p.label; }
    function detected(p) {
      if (p.id === 'mock') return '';
      return ' · ' + t('ability.' + (p.status !== 'ready' ? 'missing' : p.mode === 'text' ? 'key' : 'detected'));
    }
    practiceCards(list, false, function (c) { hint.textContent = t('cardHint'); member(c); });
    G.state.party.forEach(member);
    function member(c) {
      var row = el('div'); row.style.cssText = 'display:flex;gap:12px;align-items:center;margin:8px 0;cursor:pointer';
      row.setAttribute('role', 'button'); row.tabIndex = 0;
      row.addEventListener('click', function () { G.go('card', { id: c.id }); });
      row.addEventListener('keydown', function (e) { if (e.key === 'Enter') { G.go('card', { id: c.id }); e.preventDefault(); } });
      row.appendChild(G.portraitCanvas(c));
      var d = el('div'); d.innerHTML = '<div class="h1"></div><div class="quiet"></div><div class="label"></div>';
      d.children[0].textContent = c.name + (c.specialty ? ' · ' + t('specialty.' + c.specialty + '.title') : '');
      d.children[1].textContent = G.title(c.title) + ' · ' + t('level') + ' ' + c.level + ' · ' + t('poweredBy') + ' ' + G.company(c);
      d.children[2].textContent = t('trust') + ' ' + G.stars(c.trust) + ' · ' + t(c.specialty ? 'specialty.' + c.specialty + '.role' : 'jobHelp.' + c.job);
      var line = el('div', 'hero-scope', scope(c));
      d.appendChild(line);
      badges.push(function () {
        var p = choices.find(function (p) { return p.id === c.connection; });
        var connection = p ? titleOf(p) + detected(p) : c.connection === 'custom' ? t('ability.custom') : G.company(c);
        d.children[1].textContent = G.title(c.title) + ' · ' + t('level') + ' ' + c.level + ' · ' + connection;
      });
      row.appendChild(d); list.appendChild(row);
      // How rested they are: a subscription's quota comes back with time.
      if (c.mp) {
        var full = c.mp.current >= c.mp.max;
        var left = Math.max(0, c.mp.refillHours - (Date.now() - Date.parse(c.mp.lastRefill)) / 3.6e6);
        d.appendChild(el('div', 'quiet', t('mp') + ' ' + c.mp.current + '/' + c.mp.max + (full ? '' : ' · ' + (c.mp.current <= 0 ? t('resting') + ' · ' : '') + t('refillIn', { h: left.toFixed(1) }))));
      }
    }
    var form = G.win(584, 8, 556, 576, 'scroll tavern-form');
    form.appendChild(el('div', 'h1', t('recruit')));
    if (G.guided()) form.appendChild(el('div', 'quiet', t('firstSteps.pick')));
    function field(label, input) { var l = el('label'); l.style.cssText = 'display:grid;grid-template-columns:150px 1fr;align-items:center;margin:8px 0;gap:8px'; l.appendChild(el('span', 'label', label)); l.appendChild(input); form.appendChild(l); return input; }
    var name = field(t('name'), el('input')); name.maxLength = 24;
    var job = field(t('job'), el('select'));
    Object.keys(I18N.en.jobs).forEach(function (k) { var o = el('option', '', t('jobs.' + k) + ' — ' + t('jobHelp.' + k)); o.value = k; job.appendChild(o); });
    var conn = field(t('connection'), el('select'));
    var race = field(t('race'), el('select'));
    G.RACES.forEach(function (r) { var o = el('option', '', t('races.' + r)); o.value = r; race.appendChild(o); });
    var build = field(t('build'), el('select'));
    ['feminine', 'masculine'].forEach(function (b) { var o = el('option', '', t(b)); o.value = b; build.appendChild(o); });
    var preview = el('div'); preview.style.cssText = 'display:flex;gap:16px;align-items:flex-end;justify-content:center;margin:6px 0;min-height:100px'; form.appendChild(preview);
    function drawPreview() {
      preview.innerHTML = '';
      var selected = choices.find(function (p) { return p.id === conn.value; });
      if (selected) {
        note.replaceChildren(el('div', 'gold', titleOf(selected) + ' · ' + scope(selected)));
        if (selected.mode !== 'practice') note.appendChild(el('div', '', t(selected.mode === 'text' ? 'ability.fee' : 'ability.novice')));
        note.appendChild(el('div', 'quiet', selected.mode === 'practice' ? t('ability.guide') :
          t('ability.tested') + ' · ' + t('ability.local')));
      }
      var fake = { id: (name.value || 'hero').toLowerCase(), name: name.value || '?', job: job.value, tier: 0, adapter: selected ? selected.adapter : 'mock', status: [], look: { race: race.value, build: build.value } };
      preview.appendChild(G.portraitCanvas(fake)); preview.appendChild(G.heroCanvas(fake, 'victory', 2, false));
    }
    [name, job, race, build, conn].forEach(function (i) { i.addEventListener('input', drawPreview); i.addEventListener('change', drawPreview); });
    var note = el('div', 'connection-note', t('ability.guide'));
    note.setAttribute('aria-live', 'polite');
    form.appendChild(note);
    G.api('/api/tavern').then(function (providers) {
      choices = providers;
      badges.forEach(function (render) { render(); });
      choices.forEach(function (p) {
        var o = el('option', '', titleOf(p) + detected(p)); o.value = p.id; o.disabled = p.status !== 'ready'; conn.appendChild(o);
      });
      // Let the player choose a live connection deliberately.
      conn.value = G.guided() ? 'mock' : choices.find(function (p) { return p.status === 'ready'; }).id;
      drawPreview();
    }).catch(function () { note.textContent = t('ability.guide'); });
    var actions = el('div'); form.appendChild(actions);
    G.menu(actions, [
      { label: t('recruit'), action: function () {
        if (!name.value.trim()) { name.focus(); return; }
        if (!conn.value) { conn.focus(); return; }
        G.cmd('recruit', { name: name.value, job: job.value, provider: conn.value, race: race.value, build: build.value })
          .then(function (r) { G.toast(r.message); G.go('tavern'); });
      } },
      { label: t('fromCard'), action: function () { pickFile('image/png,application/json,.json', importFromCard); } },
      { label: t('guildSetup'), action: function () { G.go('setup', { from: 'tavern' }); } },
      { label: t('artForge'), action: function () { G.go('forge', { from: 'tavern' }); } },
      { label: t('toTown'), action: function () { G.go('town'); } },
    ], { row: true, small: true });
    drawPreview();
    if (params.welcome) name.focus();

    // A hero someone shared: show who they are and what they bring, then recruit on this guild's own connection.
    function importFromCard(b64) {
      G.cmd('heroPreview', { data: b64 }).then(function (r) {
        var box = G.win(240, 120, 672, 420); box.setAttribute('role', 'alertdialog');
        box.appendChild(el('div', 'h1', t('traveller')));
        var body = el('div'); body.style.cssText = 'white-space:pre-wrap;font-size:15px;line-height:22px;max-height:250px;overflow:auto'; body.textContent = r.lines.join('\n'); box.appendChild(body);
        var row = el('label'); row.style.cssText = 'display:flex;gap:10px;align-items:center;margin:10px 0';
        row.appendChild(el('span', 'label', t('runsOn')));
        var sel = el('select'); [].forEach.call(conn.options, function (o) { var x = el('option', '', o.textContent); x.value = o.value; x.disabled = o.disabled; sel.appendChild(x); });
        // A shared API adapter does not identify a provider. Require an
        // explicit choice instead of silently billing a different provider.
        var same = [].filter.call(sel.options, function (o) { return o.value === r.adapter && !o.disabled; })[0];
        if (!same) {
          var prompt = el('option', '', t('connection')); prompt.value = ''; prompt.disabled = true;
          sel.prepend(prompt);
        }
        sel.value = same ? same.value : ''; row.appendChild(sel); box.appendChild(row);
        var acts = el('div'); box.appendChild(acts);
        G.menu(acts, [
          { label: t('recruitThem'), action: function () {
            if (!sel.value) { sel.focus(); return; }
            G.cmd('heroImport', { data: b64, provider: sel.value }).then(function (x) { G.toast(x.message); G.go('tavern'); });
          } },
          { label: t('cancel'), action: function () { G.go('tavern'); } },
        ], { row: true, small: true, start: G.guided() ? 1 : 0 });
      }).catch(function () {});
    }
  };

  /** Ask for a file and hand it over as base64. */
  function pickFile(accept, done) {
    var input = el('input'); input.type = 'file'; input.accept = accept; input.style.display = 'none';
    input.addEventListener('change', function () {
      var f = input.files && input.files[0]; input.remove(); if (!f) return;
      if (f.size > 2 * 1024 * 1024) { G.toast(G.t('tooLarge'), true); return; }
      f.arrayBuffer().then(function (buf) { done(G.bytesToBase64(new Uint8Array(buf))); });
    });
    document.body.appendChild(input); input.click();
  }

  // ---- Hero card: the stats screen, with shareable artwork ----
  // ---------------- Party status (S, from anywhere) ----------------
  S.party = function (params) {
    paintBackdrop('hall');
    var back = function () { G.go(params.from && params.from !== 'party' ? params.from : 'town', params.fromParams || {}); };
    var head = G.win(12, 12, 1128, null); head.innerHTML = '<div class="h1"></div><div class="quiet"></div>';
    head.children[0].textContent = t('partyTitle'); head.children[1].textContent = t('partyHelp');
    var list = G.win(12, 100, 1128, 440, 'scroll'); list.classList.add('party-list');
    var heroes = G.state.party;
    if (G.guided() && heroes.length) {
      list.classList.add('party-plain');
      var toggle = smallButton(t('basics.stats'), function () {
        var plain = list.classList.toggle('party-plain');
        toggle.textContent = t(plain ? 'basics.stats' : 'basics.less');
        toggle.setAttribute('aria-expanded', String(!plain));
      }, 'note-btn party-stats');
      toggle.setAttribute('aria-expanded', 'false'); head.prepend(toggle);
    }
    if (!heroes.length) list.appendChild(el('div', 'quiet', t('noHeroes')));
    var may = { read: 'mayRead', write: 'mayWrite', exec: 'mayExec', network: 'mayNetwork', openPr: 'mayPr', merge: 'mayMerge', recruit: 'mayRecruit' };
    var rows = heroes.map(function (c) {
      var row = el('div', 'slot'); row.style.cssText += ';display:grid;grid-template-columns:72px 230px 230px 1fr;gap:14px;align-items:center';
      row.appendChild(G.portraitCanvas(c));
      var a = el('div'); a.appendChild(el('div', 'h1', c.name)); a.appendChild(el('div', 'quiet', G.title(c.title) + ' · ' + t('level') + ' ' + c.level));
      a.appendChild(el('div', 'quiet', t('poweredBy') + ' ' + G.company(c) + (c.status || []).map(function (s) { return ' · ' + t(s); }).join(''))); row.appendChild(a);
      var b = el('div', 'party-numbers');
      b.appendChild(el('div', 'quiet', t('exp') + ' ' + c.xp + '/' + c.xpNext));
      var xb = el('div', 'bar'); var xf = el('b'); xf.style.cssText = 'width:' + Math.min(100, 100 * c.xp / Math.max(1, c.xpNext)) + '%;background:#e0b040'; xb.appendChild(xf); b.appendChild(xb);
      b.appendChild(el('div', 'label', t('trust') + ' ' + G.stars(c.trust) + ' ' + Math.round(c.trust * 100) + '%'));
      b.appendChild(el('div', 'quiet', t('battlesN', { n: c.battles }) + (c.mp ? ' · ' + t('mp') + ' ' + c.mp.current + '/' + c.mp.max : '')));
      row.appendChild(b);
      var d = el('div');
      d.appendChild(el('div', '', (G.guided() ? '' : t('mayNow') + ' ') + (['read', 'edit', 'run'].includes(c.mode) ?
        c.may.map(function (k) { return t(may[k] || k); }).join(', ') : scope(c))));
      d.appendChild(el('div', 'quiet', ['weapon', 'armor', 'accessory'].map(function (s) { return t(s) + ' ' + G.worn(c, s); }).join(' · ')));
      var rank = el('div', 'party-numbers'); d.appendChild(rank);
      if (c.next) {
        var n = c.next, h = n.have;
        var need = [];
        need.push((h.level >= n.level ? '✓ ' : '') + t('level') + ' ' + n.level + ' (' + h.level + ')');
        need.push((h.trust >= n.trust ? '✓ ' : '') + t('trust') + ' ' + Math.round(n.trust * 100) + '% (' + Math.round(h.trust * 100) + '%)');
        need.push((h.battles >= n.battles ? '✓ ' : '') + t('battlesN', { n: n.battles }) + ' (' + h.battles + ')');
        rank.appendChild(el('div', 'gold', t('nextRank', { title: G.title(n.title) })));
        rank.appendChild(el('div', 'quiet', need.join(' · ')));
      } else rank.appendChild(el('div', 'gold', t('topRank')));
      row.appendChild(d);
      row.tabIndex = 0;
      row.addEventListener('click', function () { G.go('card', { id: c.id }); });
      list.appendChild(row); return row;
    });
    // On a wide list, use the vacant right side without shifting its rows.
    if (G.guided() && heroes.length <= 5) {
      var company = G.roomPainting('guild', heroes, 350);
      company.classList.add('party-scene'); list.prepend(company);
      list.classList.add('party-illustrated');
    }
    var cur = 0;
    function sel(i) { if (!rows.length) return; cur = (i + rows.length) % rows.length; rows.forEach(function (r, j) { r.classList.toggle('sel', j === cur); }); rows[cur].scrollIntoView({ block: 'nearest' }); }
    sel(0);
    var foot = G.win(12, 546, 1128, null);
    G.menu(foot, [{ label: t('gear'), action: function () { G.go('gear', { from: 'party' }); } }, { label: t('back'), action: back }], { row: true, small: true });
    G.onKey(function (e) {
      if (e.key === 'ArrowDown') { sel(cur + 1); return true; }
      if (e.key === 'ArrowUp') { sel(cur - 1); return true; }
      if ((e.key === 'Enter' || e.key === 'z' || e.key === 'Z') && rows.length) { G.go('card', { id: heroes[cur].id }); return true; }
      if (e.key === 'Escape' || e.key === 'x' || e.key === 'X' ||
          ((e.key === 's' || e.key === 'S') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)) { back(); return true; }
      return false;
    });
  };

  S.card = function (params) {
    paintBackdrop('tavern');
    var c = G.state.party.filter(function (x) { return x.id === params.id; })[0];
    if (!c) { G.go('tavern'); return; }
    var left = G.win(12, 8, 456, 576); left.style.display = 'flex'; left.style.alignItems = 'center'; left.style.justifyContent = 'center';
    left.appendChild(el('div', 'quiet', '…'));
    G.cardCanvas(c).then(function (cv) {
      left.innerHTML = ''; cv.style.cssText = 'width:386px;height:540px;image-rendering:auto'; cv.setAttribute('aria-label', c.name); left.appendChild(cv);
    });
    var right = G.win(480, 8, 660, 576, 'scroll');
    right.appendChild(el('div', 'h1', t('heroCard') + ' · ' + c.name));
    right.appendChild(el('div', 'hero-scope', scope(c)));
    right.appendChild(el('div', 'quiet', G.title(c.title) + ' · ' + t('level') + ' ' + c.level + ' · ' + t('poweredBy') + ' ' + G.company(c)));
    var k = c.career || { wins: 0, losses: 0, guilds: 1, byType: {} };
    right.appendChild(el('div', '', t('cardRecord', { won: k.wins, lost: k.losses, guilds: k.guilds })));
    Object.keys(k.byType || {}).forEach(function (ty) { right.appendChild(el('div', 'quiet', G.type(ty.charAt(0).toUpperCase() + ty.slice(1)) + ': ' + k.byType[ty].won + ' / ' + (k.byType[ty].won + k.byType[ty].lost))); });
    right.appendChild(el('div', 'label', t('cardSkills')));
    (c.skills || []).forEach(function (sk) { right.appendChild(el('div', '', '• ' + sk)); });
    if (!(c.skills || []).length) right.appendChild(el('div', 'quiet', t('cardNoSkills')));
    right.appendChild(el('div', 'label', t('lib.cardReady')));
    var ready = G.spellNames(c); right.appendChild(el('div', ready.length ? '' : 'quiet', ready.join(' · ') || t('lib.cardNone')));
    if (c.proofCount) {
      right.appendChild(el('div', 'label', t('cardProof', { n: c.proofCount })));
      c.proof.forEach(function (p) {
        var line = el('div', 'quiet', p.quest + ' · ' + p.commit.slice(0, 7));
        if (p.repo) { var a = el('a', '', ' ↗'); a.href = p.repo + '/commit/' + p.commit; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.color = 'var(--gold)'; line.appendChild(a); }
        right.appendChild(line);
      });
    }
    if (c.veteran) right.appendChild(el('div', 'gold', t('cardVeteran')));
    var note = el('div', 'quiet', t('artHelp')); note.style.cssText = 'font-size:13px;line-height:18px;margin-top:10px'; right.appendChild(note);
    var acts = el('div'); acts.style.marginTop = '8px'; right.appendChild(acts);
    var items = [
      { label: t('shareCard'), action: function () {
        function save() { G.shareCard(c).catch(function () { G.toast(t('snapFail'), true); }); }
        if (G.guided()) G.askFirst(t('sideGuide.cardAsk', { name: c.name }), t('sideGuide.cardInfo'), t('sideGuide.cardYes'), save);
        else save();
      } },
      { label: t('setArt'), action: function () { pickFile('image/png,image/jpeg,image/gif,image/webp', function (b64) { G.cmd('setArt', { id: c.id, data: b64 }).then(function (r) { G.toast(r.message); G.go('card', { id: c.id }); }); }); } },
    ];
    if (c.art) items.push({ label: t('removeArt'), action: function () { G.cmd('setArt', { id: c.id, off: true }).then(function () { G.go('card', { id: c.id }); }); } });
    items.push({ label: t('back'), action: function () { G.go('tavern'); } });
    G.menu(acts, items, { small: true });
  };

  S.gear = function (params) {
    paintBackdrop('hall');
    var back = function () { G.go(params.from && params.from !== 'gear' ? params.from : 'party', {}); };
    var left = G.win(12, 8, 560, 540, 'scroll');
    left.appendChild(el('div', 'h1', t('gear')));
    left.appendChild(el('div', 'quiet', t('overdrive') + ' ' + (G.state.overdrive || 0) + '%'));
    var pickHero = G.state.party[0];
    G.state.party.forEach(function (c) {
      var row = el('div', 'slot');
      row.appendChild(G.portraitCanvas(c));
      var d = el('div'); d.innerHTML = '<div class="h1"></div><div class="quiet"></div>';
      d.children[0].textContent = c.name;
      d.children[1].textContent = ['weapon', 'armor', 'accessory'].map(function (s) { return t(s) + ' ' + G.worn(c, s); }).join(' · ');
      row.appendChild(d);
      row.addEventListener('click', function () { pickHero = c; paintInv(); });
      left.appendChild(row);
    });
    if (G.state.party.length <= 4) left.appendChild(G.roomPainting('guild', G.state.party, 238));
    var right = G.win(584, 8, 556, 540, 'scroll');
    function paintInv() {
      right.innerHTML = '';
      right.appendChild(el('div', 'h1', t('equip') + (pickHero ? ' · ' + pickHero.name : '')));
      if (G.guided() && !(G.state.inventory || []).length) right.appendChild(el('div', 'quiet', t('basics.emptyGear')));
      (G.state.inventory || []).forEach(function (item) {
        var line = el('div', 'slot');
        line.appendChild(el('div', 'gold', gearWords(item).name + ' · ' + t(item.slot)));
        var tx = el('div', 'quiet'); tx.style.fontSize = '13px'; tx.textContent = gearWords(item).text; line.appendChild(tx);
        line.addEventListener('click', function () {
          if (!pickHero) return;
          var hero = pickHero;
          function give() { G.cmd('equip', { hero: hero.id, item: item.id }).then(function (r) { G.toast(r.message); G.go('gear', params); }); }
          if (G.guided()) G.askFirst(t('basics.item', { item: gearWords(item).name, name: hero.name }), gearWords(item).text, t('basics.equipYes'), give);
          else give();
        });
        right.appendChild(line);
      });
      right.appendChild(el('div', 'label', t('relics')));
      if (!(G.state.relics || []).length) right.appendChild(el('div', 'quiet', '—'));
      (G.state.relics || []).forEach(function (r) { right.appendChild(el('div', '', '💎 ' + gearWords(r.item).name)); });
    }
    paintInv();
    var foot = G.win(12, 556, 1128); G.menu(foot, [{ label: t('back'), action: back }], { row: true, small: true });
  };

  // ---------------- Settings ----------------
  S.settings = function (params) {
    paintBackdrop('hall');
    var w = G.win(136, 4, 880, 584, 'scroll');
    w.classList.add('settings-win');
    w.appendChild(el('div', 'h2', t('settings')));
    var st = G.state.settings;
    var guided = G.guided();
    function yesNo() {
      return [{ label: t(guided ? 'guided.yes' : 'on'), value: 'on' }, { label: t(guided ? 'guided.no' : 'off'), value: 'off' }];
    }
    function row(label, options, current, onPick, help) {
      var r = el('div', 'settings-row');
      r.appendChild(el('div', 'h1', label));
      var box = el('div'); r.appendChild(box);
      var line = el('div', 'settings-opts');
      options.forEach(function (o) {
        var b = el('button', '', o.label); b.type = 'button';
        if (label === t('knowledge')) b.dataset.detailLevel = o.value;
        b.style.color = o.value === current ? '#f5efe0' : '#a8b8d8';
        b.setAttribute('aria-pressed', String(o.value === current));
        if (G.guided() && o.value === current) b.style.textDecoration = 'underline';
        b.addEventListener('click', function () { G.playSfx('confirm'); onPick(o.value); });
        line.appendChild(b);
      });
      box.appendChild(line);
      if (help) box.appendChild(el('div', 'quiet', help));
      w.appendChild(r);
    }
    row(t('language'), [{ label: 'English', value: 'en' }, { label: '日本語', value: 'ja' }], st.language || 'en',
      function (v) { G.cmd('settings', { language: v }).then(function () { G.go('settings', params); }); });
    row(t('playStyle'), [{ label: t('story'), value: 'story' }, { label: t('adventurer'), value: 'adventurer' }, { label: t('tactician'), value: 'tactician' }], st.playStyle,
      function (v) { G.cmd('settings', { playStyle: v }).then(function () { G.go('settings', params); }); }, t(st.playStyle + 'Help'));
    row(t('knowledge'), ['beginner', 'apprentice', 'adventurer', 'veteran', 'hardcore'].map(function (k) { return { label: G.levelName(k), value: k }; }), G.state.knowledge || 'adventurer',
      function (v) { G.cmd('knowledge', { level: v }).then(function () { G.go('settings', params); }); }, G.knowledgeHelp());
    row(t('checkpoints'), yesNo(), st.checkpoints ? 'on' : 'off',
      function (v) { G.cmd('settings', { checkpoints: v === 'on' }).then(function () { G.go('settings', params); }); }, t('checkpointsHelp'));
    var trust = G.state.trust || { on: false, setup: [] };
    row(t('trustProject'), yesNo(), trust.on ? 'on' : 'off',
      function (v) {
        function save() { G.cmd('trust', { on: v === 'on' }).then(function () { return G.refresh(); }).then(function () { G.go('settings', params); }); }
        if ((guided || G.guided()) && !trust.on && v === 'on')
          G.askFirst(t('firstSteps.allowFiles'), t('trustHelp') + ' ' + trust.setup.join(', '), t('firstSteps.allow'), save);
        else save();
      },
      t('trustHelp') + (trust.setup.length ? ' ' + t('trustFound') + ' ' + trust.setup.join(', ') : ''));
    var seats = [{ label: t('none'), value: '' }].concat(G.state.party.map(function (c) { return { label: c.name, value: c.id }; }));
    row(t('seerSeat'), seats, st.seer || '', function (v) { G.cmd('settings', { seer: v }).then(function () { G.go('settings', params); }); }, t('seerHelp'));
    row(t('windowStyle'), [{ label: t('code'), value: 'code' }, { label: t('classic'), value: 'classic' }], G.pref('window') || 'code',
      function (v) { G.pref('window', v); G.applyPrefs(); G.go('settings', params); });
    row(t('reduceMotion'), yesNo(), G.pref('reduce') || 'off',
      function (v) { G.pref('reduce', v); G.applyPrefs(); G.go('settings', params); }, t('reduceMotionHelp'));
    row(t('battleSpeed'), [{ label: t('battleNormal'), value: 'normal' }, { label: t('battleFast'), value: 'fast' }], G.pref('battleSpeed') === 'fast' ? 'fast' : 'normal',
      function (v) { G.pref('battleSpeed', v); G.applyPrefs(); G.go('settings', params); }, t('battleSpeedHelp'));
    var effects = G.pref('sfx');
    row(t('soundFx'), [{ label: t('sfxAll'), value: 'on' }, { label: t('sfxQuestions'), value: 'questions' }, { label: t('off'), value: 'off' }],
      effects === 'questions' || effects === 'off' ? effects : 'on',
      function (v) { G.pref('sfx', v); G.applySfx(); if (v === 'on') G.playSfx('confirm'); G.go('settings', params); }, t('soundFxHelp'));
    row(t('sfxVolume'), [{ label: t('volLow'), value: 'low' }, { label: t('volMed'), value: 'med' }, { label: t('volHigh'), value: 'high' }], G.pref('sfxVol') || 'med',
      function (v) { G.pref('sfxVol', v); G.applySfx(); G.playSfx('blip'); G.go('settings', params); });
    row(t('music'), yesNo(), G.pref('bgm') === 'on' ? 'on' : 'off',
      function (v) { G.pref('bgm', v); if (G.bgm && G.bgm.unlock) G.bgm.unlock(); G.applyBgm(); G.go('settings', params); }, t('musicHelp'));
    row(t('musicVolume'), [{ label: t('volLow'), value: 'low' }, { label: t('volMed'), value: 'med' }, { label: t('volHigh'), value: 'high' }], G.pref('bgmVolume') || 'med',
      function (v) { G.pref('bgmVolume', v); G.applyBgm(); G.go('settings', params); });
    var settingsMenu = G.menu(w, [
      { label: t('forgeOnline'), action: function () { G.paintOnlineSettings(params); } },
      { label: t('artForge'), action: function () { G.go('forge', { from: 'settings' }); } },
      { label: t('artPack.title'), action: function () { openPack(); } },
      { label: t('toSetup'), action: function () { G.go('setup', { from: 'settings' }); } },
      { label: t('homeButton'), action: function () { G.go('home', { from: 'settings' }); } },
      { label: t('back'), action: function () { G.go(params.from === 'title' ? 'title' : params.from === 'forge' ? 'forge' : 'town'); } },
    ], { small: true, row: true });
    var openPack = artPackSettings(w, settingsMenu.el.children[2]);
    if (params.painters) G.paintOnlineSettings(params);
  };

  // The offline pack is separate from the Art Forge and its online painters.
  function artPackSettings(win, button) {
    var busy = false;
    var picker = el('input', 'art-pack-file');
    picker.type = 'file'; picker.accept = '.fcrpg-art'; picker.hidden = true;
    win.appendChild(picker);
    button.classList.add('art-pack-open');
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      if (!G.guided() && /^(Arrow|[wWsS]$)/.test(e.key)) button.blur();
    });
    function text(key) { return t('artPack.' + key); }
    function ready() { return win.isConnected && !document.querySelector('[role=alertdialog],dialog[open],#forge-online-win'); }
    function notice(key, detail) {
      if (ready()) G.askFirst(text(key), text(detail), '', null, t('back'));
      else G.toast(text(key), detail !== 'restart');
    }
    async function change(file) {
      if (busy || !ready()) return;
      busy = true;
      try {
        var body = { action: file ? 'install' : 'remove' };
        if (file) {
          body.data = await new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(reader.result.split(',')[1]); };
            reader.onerror = reader.onabort = reject;
            reader.readAsDataURL(file);
          });
          if (!ready()) { G.toast(text('cancelled')); return; }
        }
        var result = await G.api('/api/art-pack', body);
        if (result.ok) notice(file ? 'installed' : 'removed', 'restart');
        else notice('failed', file ? 'fileHelp' : 'retry');
      } catch (_) { notice('failed', 'retry'); }
      finally { busy = false; }
    }
    picker.oncancel = function () { G.toast(text('cancelled')); };
    return async function () {
      if (busy || !ready()) return;
      busy = true;
      button.focus();
      try {
        var info = await G.api('/api/art-pack');
        if (!ready()) return;
        if (info.mode === 'built-in') return notice('title', 'included');
        if (info.mode === 'installed') {
          G.askFirst(text('remove'), text('removeHelp') + '\n\n' + text('scope'), text('yesRemove'), function () { change(); });
          return;
        }
        if ((info.mode !== 'classic' && info.mode !== 'damaged') || !Number.isSafeInteger(info.bytes) || info.bytes <= 0) {
          return notice('failed', 'retry');
        }
        G.askFirst(text('title'), text(info.mode) + '\n\n' + text('fileHelp'), text('choose'), function () {
          picker.value = '';
          picker.onchange = function () {
            var file = picker.files[0];
            picker.value = '';
            if (!file || !ready()) return G.toast(text('cancelled'));
            if (!/\.fcrpg-art$/i.test(file.name) || file.size !== info.bytes) return notice('wrong', 'fileHelp');
            G.askFirst(text('install'), text('scope'), text('yesInstall'), function () { change(file); });
          };
          picker.click();
        }, t('back'));
      } catch (_) { notice('failed', 'retry'); }
      finally { busy = false; }
    };
  }

  /** Free online painters live in their own window so the main Settings list still fits. Offline stays the default. */
  G.paintOnlineSettings = function (params) {
    params = params || {};
    var old = document.getElementById('forge-online-win'); if (old) old.remove();
    var box = G.win(136, 24, 880, 560, 'scroll');
    box.id = 'forge-online-win';
    box.classList.add('forge-online-win');
    box.style.zIndex = '18';
    var online = G.state.forgeOnline || { online: false, cloudflare: false, horde: false, cloudflareCap: 60, cloudflareCapMax: 89 };
    function saveOnline(patch) {
      G.cmd('freePrefs', patch).then(function () { return G.refresh(); }).then(function () { G.paintOnlineSettings(params); });
    }
    function row(label, options, current, onPick, help) {
      var r = el('div', 'settings-row');
      r.appendChild(el('div', 'h1', label));
      var cell = el('div'); r.appendChild(cell);
      var line = el('div', 'settings-opts');
      options.forEach(function (o) {
        var b = el('button', '', o.label); b.type = 'button';
        b.style.color = o.value === current ? '#f5efe0' : '#a8b8d8';
        b.setAttribute('aria-pressed', String(o.value === current));
        if (G.guided() && o.value === current) b.style.textDecoration = 'underline';
        b.addEventListener('click', function () { G.playSfx('confirm'); onPick(o.value); });
        line.appendChild(b);
      });
      cell.appendChild(line);
      if (help) cell.appendChild(el('div', 'quiet', help));
      box.appendChild(r);
      return cell;
    }
    /** An "always" can be taken back, so the exact text is shown again before anything goes out. */
    function askAgain(cell, id) {
      if (!online.always || !online.always[id]) return;
      cell.appendChild(el('div', 'quiet', t('forgeAlwaysOn')));
      var b = el('button', 'tinybtn', t('forgeAskAgain')); b.type = 'button'; b.id = 'forge-ask-' + id; b.style.marginTop = '4px';
      b.addEventListener('click', function () { G.playSfx('confirm'); saveOnline({ askAgain: id }); });
      cell.appendChild(b);
    }
    box.appendChild(el('div', 'h2', t('forgeOnline')));
    box.appendChild(el('div', 'quiet', t('forgeOnlineHelp')));
    row(t('forgeOnline'), [{ label: t('off'), value: false }, { label: t('on'), value: true }], !!online.online,
      function (v) { saveOnline({ online: v }); });
    if (online.online && !((online.cloudflare && online.hasCloudflareKey) || online.horde)) {
      box.appendChild(el('div', 'quiet', t('forgeFreeNeedKey')));
    }
    if (online.online) {
      var ownAccount = row(t('forgeCloudflare'), [{ label: t('off'), value: false }, { label: t('on'), value: true }], !!online.cloudflare,
        function (v) { saveOnline({ cloudflare: v }); }, t('forgeCloudflareHelp'));
      askAgain(ownAccount, 'cloudflare');
      if (online.cloudflare) {
        var caps = [10, 20, 40, 60].filter(function (n) { return n <= (online.cloudflareCapMax || 89); }).map(function (n) { return { label: String(n), value: n }; });
        if (!caps.some(function (c) { return c.value === online.cloudflareCap; })) caps.push({ label: String(online.cloudflareCap), value: online.cloudflareCap });
        row(t('forgeCloudflareCap'), caps, online.cloudflareCap, function (v) { saveOnline({ cloudflareCap: v }); },
          t('forgeCloudflareCapHelp', { n: online.cloudflareUsed || 0, cap: online.cloudflareCap, max: online.cloudflareCapMax || 89 }));
        if (!online.hasCloudflareKey || params.replaceKey) {
          if (online.hasCloudflareKey) box.appendChild(el('div', 'quiet', t('forgeFreeKeyOn')));
          box.appendChild(el('div', 'quiet', t('forgeFreeKeyHelp')));
          var account = el('input'); account.placeholder = t('forgeAccount'); account.autocomplete = 'off'; account.id = 'forge-cf-account';
          var token = el('input'); token.type = 'password'; token.placeholder = t('forgeToken'); token.autocomplete = 'off'; token.id = 'forge-cf-token';
          box.appendChild(account); box.appendChild(token);
          var save = el('button', 'tinybtn', t('saveKey')); save.type = 'button'; save.id = 'forge-cf-save';
          save.addEventListener('click', function () {
            G.cmd('freeKey', { account: account.value, token: token.value }).then(function (r) {
              token.value = ''; G.toast(r.message); return G.refresh();
            }).then(function () { G.paintOnlineSettings(Object.assign({}, params, { replaceKey: false })); }).catch(function (e) { G.toast(e.message, true); });
          });
          box.appendChild(save);
          if (online.hasCloudflareKey) {
            var keep = el('button', 'tinybtn', t('cancel')); keep.type = 'button'; keep.id = 'forge-cf-keep';
            keep.addEventListener('click', function () { G.paintOnlineSettings(Object.assign({}, params, { replaceKey: false })); });
            box.appendChild(keep);
          }
        } else {
          box.appendChild(el('div', 'quiet', t('forgeFreeKeyOn')));
          var replace = el('button', 'tinybtn', t('forgeFreeKeyReplace')); replace.type = 'button'; replace.id = 'forge-cf-replace';
          replace.addEventListener('click', function () { G.paintOnlineSettings(Object.assign({}, params, { replaceKey: true })); });
          var remove = el('button', 'tinybtn', t('forgeFreeKeyRemove')); remove.type = 'button'; remove.id = 'forge-cf-remove';
          remove.addEventListener('click', function () {
            G.cmd('freeKey', { remove: true }).then(function (r) {
              G.toast(r.message); return G.refresh();
            }).then(function () { G.paintOnlineSettings(Object.assign({}, params, { replaceKey: false })); }).catch(function (e) { G.toast(e.message, true); });
          });
          box.appendChild(replace); box.appendChild(remove);
        }
      }
      var volunteers = row(t('forgeHordeSetting'), [{ label: t('off'), value: false }, { label: t('on'), value: true }], !!online.horde,
        function (v) {
          if (v && !online.horde) {
            if (G.guided()) {
              G.askFirst(t('forgeHordeWarnTitle'), t('forgeHordeWarn'), t('forgeHordeEnable'), function () { saveOnline({ horde: true }); });
              return;
            }
            var warn = G.win(200, 80, 752, 280, 'scroll');
            warn.id = 'forge-horde-warn';
            warn.style.zIndex = '20';
            warn.appendChild(el('div', 'h1', t('forgeHordeWarnTitle')));
            warn.appendChild(el('div', 'warn', t('forgeHordeWarn')));
            G.menu(warn, [
              { label: t('forgeHordeEnable'), action: function () { warn.remove(); saveOnline({ horde: true }); } },
              { label: t('cancel'), action: function () { warn.remove(); } },
            ], { small: true, row: true });
            return;
          }
          saveOnline({ horde: !!v });
        }, t('forgeHordeWarn'));
      askAgain(volunteers, 'horde');
    }
    G.menu(box, [{ label: t('back'), action: function () { box.remove(); } }], { small: true, row: true });
  };

  function statusLabel(st) {
    return t(st === 'ready' ? 'statusReady' : st === 'needs-login' ? 'statusLogin' : st === 'missing' ? 'statusMissing' : st === 'quota' ? 'statusQuota' : st === 'invalid-key' ? 'statusInvalid' : 'statusUnreachable');
  }
  function setupStatus(p) {
    if (p.kind === 'api') {
      if (p.status === 'missing') return t('firstSteps.keyNeeded');
      if (p.status !== 'ready') return t('statusCheckFailed', { reason: statusLabel(p.status) });
      return t(p.keyChecked ? 'statusChecked' : 'firstSteps.keySaved');
    }
    return p.status === 'ready' ? t(p.signedIn ? 'statusSignedIn' : 'statusDetected') : statusLabel(p.status);
  }
  function osKey(platform) {
    if (platform === 'win32' || /Win/i.test(navigator.platform)) return 'win32';
    if (platform === 'darwin' || /Mac/i.test(navigator.platform)) return 'darwin';
    return 'linux';
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { G.toast(t('copied')); }).catch(function () { G.toast(text); });
    else G.toast(text);
  }

  // ---------------- Guild Setup / Wire Providers ----------------
  S.setup = function (params) {
    paintBackdrop('hall');
    var guided = G.guided();
    var left = G.win(12, 8, 700, 576, 'scroll');
    left.appendChild(el('div', 'h1', t('setupTitle')));
    left.appendChild(el('div', 'quiet', t('setupHelp')));
    left.appendChild(el('div', 'label', t('knowledge')));
    var know = el('div', 'setup-know');
    ['beginner', 'apprentice', 'adventurer', 'veteran', 'hardcore'].forEach(function (lv) {
      var b = el('button', (G.state.knowledge || 'adventurer') === lv ? 'sel' : '', G.levelName(lv));
      b.dataset.detailLevel = lv;
      b.type = 'button';
      b.addEventListener('click', function () {
        G.cmd('knowledge', { level: lv }).then(function () { G.go('setup', params); });
      });
      know.appendChild(b);
    });
    left.appendChild(know);
    practiceCards(left, true);
    var scan = el('div', 'quiet', t('setupScan')); left.appendChild(scan);
    var right = G.win(724, 8, 416, 576, 'scroll');
    right.appendChild(el('div', 'h1', t('starterParty')));
    if (guided) right.appendChild(el('div', 'quiet', t('firstSteps.practice')));
    var acts = el('div'); right.appendChild(acts);
    var partyBox = el('div'); right.appendChild(partyBox);

    function paint(data) {
      if (!left.isConnected) return;
      scan.remove();
      if (!(data.providers || []).length) left.appendChild(G.roomPainting('guild', G.state.party, 530));
      var os = osKey(data.platform);
      (data.providers || []).forEach(function (p) {
        var found = p.status === 'ready' && !p.keyChecked && !p.signedIn;
        var card = el('div', 'pcard' + (p.status === 'ready' && !found ? ' ready' : ''));
        card.dataset.provider = p.id;
        function showCheck(r) {
          if (!left.isConnected) return;
          G.toast(setupStatus(r.card));
          G.go('setup', Object.assign({}, params, { checked: p.id }));
        }
        var head = el('div'); head.style.cssText = 'display:flex;justify-content:space-between;gap:8px';
        head.appendChild(el('div', 'h1', p.label));
        head.appendChild(el('div', 'st st-' + (found ? 'found' : p.status), setupStatus(p)));
        card.appendChild(head);
        if (p.kind === 'api' && p.keyPresent && p.status !== 'ready') card.appendChild(el('div', 'quiet', t('statusRetry')));
        var info = card;
        if (guided) {
          info = el('details');
          info.appendChild(el('summary', 'gold', t('firstSteps.connect')));
          card.appendChild(info);
          info.appendChild(el('div', 'quiet', t(p.kind === 'api' ? 'firstSteps.api' : 'firstSteps.app')));
        }
        info.appendChild(el('div', 'quiet', tEngine(p.reason)));
        if (p.status !== 'ready') info.appendChild(el('div', '', tEngine(p.nextStep)));
        if (p.status === 'missing' || p.status === 'needs-login') {
          var row = el('div', 'cmdrow');
          var cmd = (p.commands && p.commands[os]) || '';
          row.appendChild(el('code', '', cmd));
          var copy = el('button', 'copybtn', t('copyCmd')); copy.type = 'button';
          copy.addEventListener('click', function () { copyText(cmd); });
          row.appendChild(copy); info.appendChild(row);
        }
        if (p.kind === 'api') {
          if (p.keyPresent) info.appendChild(el('div', 'label', t('keyOnFile')));
          var key = el('input'); key.type = 'password'; key.placeholder = t('pasteKey'); key.autocomplete = 'off';
          info.appendChild(key);
          var save = el('button', 'tinybtn', t('saveKey')); save.type = 'button';
          save.addEventListener('click', function () {
            function saveAndTest() {
              G.cmd('saveKey', { provider: p.id, key: key.value }).then(function (r) { key.value = ''; showCheck(r); }).catch(function () {});
            }
            if (guided || G.guided()) G.askFirst(t('firstSteps.saveTest', { name: p.label }), t('firstSteps.api'), t('firstSteps.yesSave'), saveAndTest);
            else saveAndTest();
          });
          info.appendChild(save);
        }
        var test = el('button', 'tinybtn', t('testConn')); test.type = 'button'; test.style.marginTop = '6px';
        test.addEventListener('click', function () {
          function check() { G.cmd('testProvider', { id: p.id }).then(showCheck).catch(function () {}); }
          if ((guided || G.guided()) && p.kind === 'api') G.askFirst(t('firstSteps.test', { name: p.label }), t('firstSteps.testHelp'), t('firstSteps.yesTest'), check);
          else check();
        });
        info.appendChild(test);
        if (p.id === 'claude-code') {
          var paneOn = !!G.state.pane, pane = el('div', 'panerow'), version = 0;
          pane.appendChild(el('div', '', t('guildPane')));
          var help = el('div', 'quiet'), toggle = el('button', 'tinybtn');
          pane.appendChild(help); toggle.type = 'button';
          function showPane(on) {
            paneOn = G.state.pane = on;
            help.textContent = t(on ? 'guildPaneOn' : 'guildPaneHelp');
            toggle.textContent = t(on ? 'guildPaneRemove' : 'guildPaneAdd');
          }
          showPane(paneOn);
          // Other games share this pane. Leave the rest of the form and its unsaved inputs alone.
          var timer = setInterval(function () {
            if (toggle.disabled) return;
            var request = ++version;
            G.api('/api/pane').then(function (r) {
              if (request === version && typeof r.installed === 'boolean' && r.installed !== paneOn) showPane(r.installed);
            }).catch(function () {});
          }, 2000);
          G.cleanup(function () { version++; clearInterval(timer); });
          toggle.addEventListener('click', function () {
            var request = ++version, on = !paneOn;
            toggle.disabled = true;
            G.cmd('pane', { on: on }).then(function () {
              if (request !== version) return;
              showPane(on);
              G.toast(t(on ? 'guildPaneAdded' : 'guildPaneRemoved'));
            }).catch(function () {}).finally(function () { toggle.disabled = false; });
          });
          pane.appendChild(toggle);
          info.appendChild(pane);
        }
        left.appendChild(card);
        if (p.id === params.checked) card.scrollIntoView({ block: 'nearest' });
      });

      var plan = data.starter || { heroes: [], notes: [], practice: true };
      if ((data.providers || []).length) partyBox.appendChild(el('div', 'quiet', t('statusCheckHelp')));
      G.menu(acts, [
        { label: t('practiceMode'), action: function () {
          G.cmd('practiceParty').then(function (r) { G.toast(r.message); G.refresh().then(function () { G.go('town'); }); });
        } },
        { label: t('applyParty'), disabled: !!plan.practice, action: function () {
          function add() { G.cmd('applyStarter').then(function (r) { G.toast(r.message); G.refresh().then(function () { G.go('town'); }); }); }
          if (guided || G.guided()) G.askFirst(t('firstSteps.real'), t('firstSteps.realCost'), t('firstSteps.add'), add);
          else add();
        } },
        { label: t('back'), action: function () { G.go(params.from === 'tavern' ? 'tavern' : params.from === 'settings' ? 'settings' : params.from === 'town' ? 'town' : 'title'); } },
      ], { small: true });
      if (plan.practice) partyBox.appendChild(el('div', 'quiet', t('noProviders')));
      if (guided && !plan.practice && plan.heroes.some(function (h) { return h.adapter !== 'mock'; })) partyBox.appendChild(el('div', 'quiet', t('firstSteps.realCost')));
      (plan.heroes || []).forEach(function (h) {
        var row = el('div'); row.style.margin = '6px 0';
        row.appendChild(el('div', '', h.name + ' · ' + t('jobs.' + h.job) + ' · ' + (h.adapter === 'mock' ? t('simulated') : h.adapter)));
        var cost = h.adapter === 'mock' ? t('practice') : h.billing === 'api' ? t('usesGold') : t('usesMp');
        if (!guided || h.adapter !== 'mock') row.appendChild(el('div', 'quiet', guided ? cost : cost + ' — ' + tEngine(h.why)));
        partyBox.appendChild(row);
      });
      var notes = partyBox;
      if (guided) {
        notes = el('details');
        notes.appendChild(el('summary', 'gold', t('firstSteps.why')));
        partyBox.appendChild(notes);
        (plan.heroes || []).forEach(function (h) { notes.appendChild(el('div', 'quiet', h.name + ' · ' + tEngine(h.why))); });
      }
      (plan.notes || []).forEach(function (n) { notes.appendChild(el('div', 'quiet', tEngine(n))); });
    }

    G.api('/api/providers').then(paint).catch(function () { scan.textContent = t('noProviders'); });
  };

  // ---------------- Decision window (Wait mode) ----------------
  // Pops over whatever scene is open, because a hero is paused until you answer.
  var askEl = null, askId = null, askMenu = null;
  G.closeAsk = function (id) { if (askEl && (!id || id === askId)) { askEl.remove(); askEl = null; askId = null; G.closeModal(askMenu); G.question(null); } };
  G.showAsk = function (a, live) {
    if (!a || askId === a.id) return;
    G.closeAsk();
    var c = G.hero(a.hero) || { id: a.hero, name: a.hero, job: 'fighter', tier: 0, adapter: 'mock', status: [] };
    var shade = el('div'); shade.style.cssText = 'position:absolute;inset:0;background:rgba(9,13,26,.62);z-index:40';
    var w = el('div', 'win'); w.style.cssText = 'left:216px;top:66px;width:720px;z-index:41;display:flex;flex-direction:column;gap:10px';
    w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-label', t('asks', { who: c.name }));
    var head = el('div'); head.style.cssText = 'display:flex;gap:14px;align-items:center';
    head.appendChild(G.portraitCanvas(c));
    var h = el('div', 'h1 gold', '🛡 ' + t('asks', { who: c.name })); head.appendChild(h); w.appendChild(head);
    var what = t('needs.' + a.need) || a.needWords;
    w.appendChild(el('div', 'h1', t('askLine', { who: c.name, what: what })));
    // The short label of the battle screen is not enough to decide on. Left to right always, so no letter can turn the line around.
    var plain = 'white-space:pre-wrap;overflow-wrap:anywhere;direction:ltr;unicode-bidi:isolate-override;user-select:text;';
    if (a.steps) {
      w.style.gap = '6px';
      // Counted outside the list, so nothing can wait unseen further down in it.
      var total = a.steps.length + (a.more || 0);
      if (total > 1) w.appendChild(el('div', 'bad', t('askParts.count', { n: total })));
      var parts = el('div', 'ask-parts'); parts.style.cssText = 'display:grid;grid-template-columns:max-content 1fr;gap:3px 14px;max-height:108px;overflow:auto;font-size:16px;flex:none'; parts.tabIndex = 0;
      a.steps.forEach(function (s) {
        [['does', s.does]].concat(s.folder ? [['folder', s.folder]] : [], s.written !== undefined ? [['written', s.written]] : [['what', s.what.join(', ')], ['where', s.where.join(', ')]]).forEach(function (row) {
          parts.appendChild(el('div', 'quiet', t('askParts.' + row[0])));
          var v = el('div', row[1] ? 'gold' : 'quiet', row[1] || t('askParts.none')); if (row[1]) v.style.cssText = plain; parts.appendChild(v);
        });
        if (s.written !== undefined) { var unsure = el('div', 'bad', t('askParts.unsure')); unsure.style.gridColumn = '1 / -1'; parts.appendChild(unsure); }
      });
      if (a.more) { var more = el('div', 'bad', t('askParts.more', { n: a.more })); more.style.gridColumn = '1 / -1'; parts.appendChild(more); }
      if (a.steps.length) w.appendChild(parts);
      if (a.unclear) w.appendChild(el('div', 'bad', t('askParts.unclear')));
    }
    if (a.tool === 'check') w.appendChild(el('div', 'quiet', tEngine(a.reason)));
    var long = el('div', 'quiet'); w.appendChild(long);
    var tgt = el('div', 'label', a.full || a.target);
    tgt.style.cssText = 'font-size:16px;max-height:' + (a.steps ? 58 : 120) + 'px;overflow:auto;flex:none;' + plain;
    tgt.tabIndex = 0;
    w.style.maxHeight = '560px'; w.style.overflowY = 'auto';
    w.appendChild(tgt);
    var help = el('div', 'quiet'); w.appendChild(help);
    var items = [
      { label: t('allowOnce'), help: t('allowHelp'), action: function () { answer('allow'); } },
      { label: t('deny'), help: t('denyHelp', { who: c.name }), action: function () { answer('deny'); } },
    ];
    (a.helpers || []).slice(0, 2).forEach(function (hp) {
      items.push({ label: t('handTo', { name: hp.name }), help: t('handHelp', { name: hp.name }), action: function () { answer('handoff', hp.id); } });
    });
    if (!G.guided() && !(a.helpers || []).length) items.push({ label: t('handTo', { name: '…' }), disabled: true, help: t('nobodyCan'), action: function () {} });
    var m = askMenu = G.modalMenu(w, items, { start: 1 });
    // Show what the highlighted choice will do.
    function explain() { var i = [].indexOf.call(m.el.children, m.el.querySelector('.sel')); help.textContent = (items[i] || items[0]).help; }
    m.el.addEventListener('focusin', explain);
    m.el.addEventListener('mousemove', explain); var k = m.key; m.key = function (e) { var r = k(e); explain(); return r; }; explain();
    var mins = Math.round(((G.state.settings && G.state.settings.askTimeoutSec) || 300) / 60);
    w.appendChild(el('div', 'quiet', t('askWait', { m: mins })));
    function answer(decision, to) {
      G.cmd('decide', { id: a.id, decision: decision, to: to }).then(function (r) { G.toast(r.message); G.closeAsk(a.id); }).catch(function () {
        // The answer didn't arrive: keep the question for another try, unless the hero has stopped waiting.
        G.refresh().then(function (s) { if (!s.asks.some(function (x) { return x.id === a.id; })) G.closeAsk(a.id); }, function () { G.toast(t('notSent'), true); });
      });
    }
    askEl = el('div'); askEl.appendChild(shade); askEl.appendChild(w); G.stage.appendChild(askEl); askId = a.id;
    var scrolls = tgt.scrollHeight > tgt.clientHeight + 2;
    long.textContent = scrolls ? t('askParts.long', { n: (a.full || a.target).length.toLocaleString() }) : a.steps ? t('askParts.whole') : '';
    if (!long.textContent) long.remove();
    G.question(a.id, live);
    m.el.querySelector('.sel').focus();
  };
})();
