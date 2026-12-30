// Raid Bounty Board: post a shared Boss, join by invite code, pitch in together.
// All rules live on the server (src/raids.ts); this file only draws the board.
(function () {
  var S = G.scenes, t = G.t, el = G.el;
  var JOBS = ['fighter', 'mage', 'cleric', 'thief', 'bard'];
  var boardMenu = null;
  var KINDS = ['dragon', 'lich', 'golem', 'wyvern', 'orc', 'hydra'];
  var COLORS = ['#e05a38', '#e0b040', '#4890e0', '#80b060', '#9a68e0', '#e06088', '#90d0ff', '#ff9a70'];

  function raidsApi(path, body) {
    return G.api(path, body).then(function (r) {
      if (r && r.ok === false) { G.toast(r.message || t('raidFail'), true); throw new Error(r.message || 'raid'); }
      return r;
    });
  }

  function heroOf(p) {
    return { id: (p.by || 'hero') + '-' + (p.job || 'fighter'), name: p.by, job: p.job || 'fighter', tier: 1, adapter: 'mock', status: [], look: p.look || {} };
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { G.toast(t('copied')); }, function () { fallback(text); });
    }
    fallback(text);
    return Promise.resolve();
  }
  function fallback(text) {
    var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); G.toast(t('copied')); } catch (e) { G.toast(text); }
    ta.remove();
  }

  function field(parent, label, input) {
    var lab = el('label'); lab.style.cssText = 'display:block;margin:4px 0;font-size:13px;line-height:18px';
    lab.appendChild(el('div', 'quiet', label)); lab.appendChild(input); parent.appendChild(lab); return input;
  }

  function hpBar(raid) {
    var wrap = el('div', 'raid-hp');
    wrap.setAttribute('role', 'meter');
    wrap.setAttribute('aria-valuemin', '0'); wrap.setAttribute('aria-valuemax', String(raid.maxHp)); wrap.setAttribute('aria-valuenow', String(raid.hp));
    wrap.setAttribute('aria-label', t('raidHp') + ' ' + raid.hp + '/' + raid.maxHp);
    var dealt = 0;
    (raid.board || []).forEach(function (row, i) {
      var seg = el('b');
      var w = Math.max(0, (row.damage / raid.maxHp) * 100);
      seg.style.cssText = 'left:' + ((dealt / raid.maxHp) * 100) + '%;width:' + w + '%;background:' + COLORS[i % COLORS.length];
      seg.title = row.by + ' · ' + row.damage;
      wrap.appendChild(seg); dealt += row.damage;
    });
    var rest = el('i');
    rest.style.width = Math.max(0, (raid.hp / raid.maxHp) * 100) + '%';
    wrap.appendChild(rest);
    return wrap;
  }

  function paintBoss(box, raid) {
    box.innerHTML = '';
    if (!raid) { box.append(G.roomPainting('raid', [], 360), el('div', 'quiet', t('raidPick'))); return; }
    var foe = G.foeCanvas({ id: raid.id, name: raid.title, kind: raid.kind === 'hydra' ? 'dragon' : raid.kind, stage: raid.stage }, 3);
    foe.style.cssText = 'display:block;margin:0 auto 6px;max-width:180px;max-height:140px';
    box.appendChild(foe);
    var name = el('div', 'h1 gold', raid.title); name.style.cssText = 'overflow-wrap:anywhere;text-align:center';
    box.appendChild(name);
    box.appendChild(el('div', 'quiet', G.speciesName(raid) + ' · ' + t('stage') + ' ' + raid.stage + ' · ' + t('raidHp') + ' ' + raid.hp + '/' + raid.maxHp));
    box.appendChild(hpBar(raid));
    if (raid.status === 'defeated') box.appendChild(el('div', 'gold', t('raidVictory')));
    var bounty = el('div', 'badge', t('raidBounty') + ': ' + raid.bounty); bounty.style.whiteSpace = 'normal';
    box.appendChild(bounty);
    if (raid.repo) { var repo = el('div', 'quiet', raid.repo); repo.style.overflowWrap = 'anywhere'; box.appendChild(repo); }
    var desc = el('div', '', raid.description); desc.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:18px;margin-top:6px';
    box.appendChild(desc);
    box.appendChild(el('div', 'quiet', t('raidCreator') + ': ' + raid.creator));
    var code = el('div', 'raid-code', raid.short || ''); code.title = raid.invite || '';
    box.appendChild(code);
  }

  function paintRoster(box, raid) {
    box.innerHTML = '';
    box.appendChild(el('div', 'label', t('raidRoster')));
    if (!raid) return;
    if (!(raid.pitches || []).length) { box.appendChild(el('div', 'quiet', t('raidNoPitch'))); return; }
    (raid.board || []).forEach(function (row, i) {
      var line = el('div', 'raid-hero');
      var pic = G.portraitCanvas(heroOf(row)); pic.style.cssText += ';width:36px;height:36px';
      line.appendChild(pic);
      var info = el('div');
      info.appendChild(el('div', '', row.by));
      var meta = el('div', 'quiet', (t('jobs.' + row.job) || row.job) + ' · ' + row.damage + ' ' + t('raidDmg') + ' · ' + Math.round(row.share * 100) + '%');
      meta.style.fontSize = '12px'; info.appendChild(meta);
      (row.prs || []).forEach(function (pr) {
        var a = el('a', 'quiet', pr.replace(/^https:\/\//, '')); a.href = pr; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.style.cssText = 'display:block;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#90d0ff';
        info.appendChild(a);
      });
      line.appendChild(info);
      var chip = el('span', 'raid-dot'); chip.style.background = COLORS[i % COLORS.length]; line.appendChild(chip);
      box.appendChild(line);
    });
    box.appendChild(el('div', 'label', t('raidLog')));
    (raid.pitches || []).slice().reverse().forEach(function (p) {
      var row = el('div', 'raid-strike');
      var pic = G.portraitCanvas(heroOf(p)); pic.style.cssText += ';width:28px;height:28px';
      row.appendChild(pic);
      var txt = el('div');
      txt.appendChild(el('div', '', p.by + ' · ' + p.damage + ' ' + t('raidDmg')));
      var n = el('div', 'quiet', p.note); n.style.cssText = 'font-size:12px;line-height:16px;overflow-wrap:anywhere';
      txt.appendChild(n);
      if (p.pr) { var a = el('a', '', t('raidPr')); a.href = p.pr; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.color = '#90d0ff'; txt.appendChild(a); }
      row.appendChild(txt); box.appendChild(row);
    });
  }

  function modal(title, build) {
    var shade = el('div'); shade.style.cssText = 'position:absolute;inset:0;background:rgba(9,13,26,.62);z-index:40';
    var w = el('div', 'win scroll'); w.style.cssText = 'left:216px;top:48px;width:720px;max-height:500px;z-index:41';
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', title);
    w.appendChild(el('div', 'h1 gold', title));
    var close = function () {
      shade.remove(); w.remove();
      if (boardMenu) G.setMenu(boardMenu);
    };
    build(w, close);
    G.sceneEl.appendChild(shade); G.sceneEl.appendChild(w);
    shade.addEventListener('click', close);
    return close;
  }

  S.raids = function (params) {
    params = params || {};
    var head = G.win(12, 8, 1128); head.innerHTML = '<span class="h1"></span> <span class="quiet"></span>';
    head.children[0].textContent = t('raidBoard'); head.children[1].textContent = '· ' + t('raidHelp');
    var list = G.win(12, 74, 280, 440, 'scroll');
    var boss = G.win(304, 74, 420, 440, 'scroll');
    var roster = G.win(736, 74, 404, 440, 'scroll');
    var foot = G.win(12, 526, 1128);
    var raids = [], cur = 0;
    boardMenu = null;

    function selected() { return raids[cur]; }

    function paintList() {
      list.innerHTML = '';
      list.appendChild(el('div', 'label', t('raidOpenList')));
      if (!raids.length) { list.appendChild(el('div', 'quiet', t('raidEmpty'))); return; }
      raids.forEach(function (r, i) {
        var row = el('div', 'slot' + (i === cur ? ' sel' : ''));
        row.setAttribute('role', 'button'); row.tabIndex = 0;
        var mini = G.foeCanvas({ id: r.id, name: r.title, kind: r.kind === 'hydra' ? 'dragon' : r.kind, stage: r.stage }, 1);
        mini.style.cssText = 'width:36px;height:36px';
        row.appendChild(mini);
        var d = el('div'); d.style.minWidth = '0';
        var n = el('div', '', r.title); n.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        d.appendChild(n);
        d.appendChild(el('div', 'quiet', r.hp + '/' + r.maxHp + ' HP · ' + (r.status === 'defeated' ? t('raidDefeated') : t('open'))));
        row.appendChild(d);
        row.addEventListener('click', function () { cur = i; paint(); });
        list.appendChild(row);
      });
    }

    function paint() {
      if (cur >= raids.length) cur = Math.max(0, raids.length - 1);
      paintList(); paintBoss(boss, selected()); paintRoster(roster, selected());
    }

    function reload(keepId) {
      return raidsApi('/api/raids').then(function (r) {
        raids = r.raids || [];
        if (keepId) { var i = raids.findIndex(function (x) { return x.id === keepId; }); if (i >= 0) cur = i; }
        else if (params.id) { var j = raids.findIndex(function (x) { return x.id === params.id; }); if (j >= 0) cur = j; }
        paint();
      });
    }

    function openPost() {
      modal(t('raidPost'), function (w, close) {
        var title = field(w, t('raidTitle'), el('input')); title.maxLength = 80;
        var repo = field(w, t('raidRepo'), el('input')); repo.placeholder = 'owner/name';
        var desc = field(w, t('raidDesc'), el('textarea')); desc.rows = 3;
        var hp = field(w, t('raidHits'), el('input')); hp.type = 'number'; hp.min = '1'; hp.max = '99'; hp.value = '5';
        var bounty = field(w, t('raidBounty'), el('input')); bounty.value = '20 G';
        var creator = field(w, t('raidCreator'), el('input'));
        creator.value = (G.state.party[0] && G.state.party[0].name) || '';
        var kind = field(w, t('raidKind'), el('select'));
        KINDS.forEach(function (k) { var o = el('option', '', G.kind(k) || k); o.value = k; kind.appendChild(o); });
        kind.value = 'dragon';
        if (G.guided()) w.appendChild(el('div', 'quiet', t('sideGuide.raidSave')));
        G.menu(w, [
          { label: t(G.guided() ? 'sideGuide.raidYes' : 'raidPost'), action: function () {
            raidsApi('/api/raids', { title: title.value, repo: repo.value, description: desc.value, hp: Number(hp.value), bounty: bounty.value, creator: creator.value, kind: kind.value, stage: 2 })
              .then(function (r) { G.toast(t('raidPosted')); close(); return reload(r.raid.id); });
          } },
          { label: t(G.guided() ? 'sideGuide.skip' : 'cancel'), action: close },
        ], { small: true, start: G.guided() ? 1 : 0 });
        title.focus();
      });
    }

    function openJoin() {
      modal(t('raidJoin'), function (w, close) {
        var code = field(w, t('raidCode'), el('textarea')); code.rows = 3; code.placeholder = 'FCRPG-RAID-...';
        if (G.guided()) w.appendChild(el('div', 'quiet', t('sideGuide.raidImport')));
        G.menu(w, [
          { label: t(G.guided() ? 'sideGuide.raidImportYes' : 'raidJoin'), action: function () {
            raidsApi('/api/raids/import', { code: code.value }).then(function (r) { G.toast(t('raidJoined')); close(); return reload(r.raid.id); });
          } },
          { label: t(G.guided() ? 'sideGuide.skip' : 'cancel'), action: close },
        ], { small: true, start: G.guided() ? 1 : 0 });
        code.focus();
      });
    }

    function openPitch() {
      var raid = selected();
      if (!raid) { G.toast(t('raidPick'), true); return; }
      if (raid.status === 'defeated') { G.toast(t('raidVictory'), true); return; }
      modal(t('raidPitch'), function (w, close) {
        var by = field(w, t('raidBy'), el('input'));
        by.value = (G.state.party[0] && G.state.party[0].name) || '';
        var job = field(w, t('raidJob'), el('select'));
        JOBS.forEach(function (j) { var o = el('option', '', t('jobs.' + j)); o.value = j; job.appendChild(o); });
        job.value = (G.state.party[0] && G.state.party[0].job) || 'fighter';
        var note = field(w, t('raidNote'), el('textarea')); note.rows = 3;
        var pr = field(w, t('raidPr'), el('input')); pr.placeholder = 'https://github.com/.../pull/1';
        var dmg = field(w, t('raidDamage'), el('input')); dmg.type = 'number'; dmg.min = '1'; dmg.value = '1';
        if (G.guided()) w.appendChild(el('div', 'quiet', t('sideGuide.raidCount')));
        G.menu(w, [
          { label: t(G.guided() ? 'sideGuide.raidCountYes' : 'raidPitch'), action: function () {
            raidsApi('/api/raids/' + encodeURIComponent(raid.id) + '/pitch', { by: by.value, job: job.value, note: note.value, pr: pr.value, damage: Number(dmg.value) })
              .then(function (r) { G.toast(r.raid.status === 'defeated' ? t('raidVictory') : t('raidStruck')); close(); G.playSfx('confirm'); return reload(raid.id); });
          } },
          { label: t(G.guided() ? 'sideGuide.skip' : 'cancel'), action: close },
        ], { small: true, start: G.guided() ? 1 : 0 });
        note.focus();
      });
    }

    boardMenu = G.menu(foot, [
      { label: t('raidPost'), action: openPost },
      { label: t('raidJoin'), action: openJoin },
      { label: t('raidCopy'), action: function () {
        var r = selected();
        if (!r) { G.toast(t('raidPick'), true); return; }
        if (G.guided()) G.askFirst(t('sideGuide.inviteAsk', { title: r.title }), t('sideGuide.inviteInfo'), t('sideGuide.inviteYes'), function () { copyText(r.invite); });
        else copyText(r.invite);
      } },
      { label: t('raidPitch'), action: openPitch },
      { label: t('toTown'), action: function () { G.go('town'); } },
    ], { small: true, row: true });

    G.onKey(function (e) {
      if (e.key === 'ArrowDown') { if (raids.length) { cur = (cur + 1) % raids.length; paint(); } return true; }
      if (e.key === 'ArrowUp') { if (raids.length) { cur = (cur - 1 + raids.length) % raids.length; paint(); } return true; }
      return false;
    });

    reload();
  };
})();
