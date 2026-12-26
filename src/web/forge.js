// Art Forge: dual-mode hero/enemy generation, live pixel preview, share codes and import.
(function () {
  var S = G.scenes, t = G.t, el = G.el;

  function paintSprite(sprite, k) {
    return G.paint(el('canvas', 'px'), sprite, k || 3, false);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
    return Promise.resolve();
  }

  S.forge = function (params) {
    params = params || {};
    var from = params.from || 'town';
    if (G.paintBackdrop) G.paintBackdrop('forge');
    var left = G.win(12, 8, 430, 576, 'scroll');
    left.appendChild(el('div', 'h1', t('artForge')));
    left.appendChild(el('div', 'quiet', t('artForgeHelp')));

    var kind = params.kind === 'enemy' ? 'enemy' : 'hero';
    var mode = params.mode === 'ai' ? 'ai' : 'remix';
    var preview = null;
    var savedId = params.id || null;

    function field(parent, label, input) {
      var l = el('label'); l.style.cssText = 'display:grid;grid-template-columns:120px 1fr;align-items:center;margin:8px 0;gap:8px';
      l.appendChild(el('span', 'label', label)); l.appendChild(input); parent.appendChild(l); return input;
    }
    var name = field(left, t('name'), el('input')); name.maxLength = 24;
    var desc = el('textarea'); desc.rows = 4; desc.style.cssText = 'width:100%;margin:8px 0'; desc.placeholder = t('forgeDesc');
    left.appendChild(el('div', 'label', t('forgeDesc')));
    left.appendChild(desc);

    var kindRow = el('div'); left.appendChild(kindRow);
    var modeRow = el('div'); left.appendChild(modeRow);
    function refreshToggles() {
      kindRow.innerHTML = ''; modeRow.innerHTML = '';
      G.menu(kindRow, [
        { label: t('forgeHero'), action: function () { kind = 'hero'; refreshToggles(); } },
        { label: t('forgeEnemy'), action: function () { kind = 'enemy'; refreshToggles(); } },
      ], { row: true, small: true });
      G.menu(modeRow, [
        { label: t('forgeAi'), action: function () { mode = 'ai'; refreshToggles(); } },
        { label: t('forgeRemix'), action: function () { mode = 'remix'; refreshToggles(); } },
      ], { row: true, small: true });
      kindRow.querySelectorAll('button').forEach(function (b, i) { b.style.color = (i === 0 ? kind === 'hero' : kind === 'enemy') ? '#f5efe0' : '#a8b8d8'; });
      modeRow.querySelectorAll('button').forEach(function (b, i) { b.style.color = (i === 0 ? mode === 'ai' : mode === 'remix') ? '#f5efe0' : '#a8b8d8'; });
    }
    refreshToggles();

    var keys = G.state.forgeKeys || {};
    left.appendChild(el('div', 'quiet', (keys.openai || keys.gemini) ? t('forgeKeyReady') : t('forgeKeyMissing')));

    var status = el('div', 'quiet'); left.appendChild(status);

    var right = G.win(454, 8, 686, 576, 'scroll');
    right.appendChild(el('div', 'h1', t('forgePreview')));
    var stage = el('div'); stage.style.cssText = 'display:flex;gap:18px;align-items:flex-end;justify-content:center;min-height:220px;flex-wrap:wrap';
    right.appendChild(stage);
    var shareBox = el('textarea'); shareBox.rows = 3; shareBox.style.cssText = 'width:100%;margin:8px 0'; shareBox.placeholder = t('forgeShareHint');
    right.appendChild(shareBox);

    function showPreview(p) {
      preview = p; stage.innerHTML = '';
      if (!p) { stage.appendChild(el('div', 'quiet', t('forgeEmpty'))); return; }
      status.textContent = p.message || '';
      if (p.hero) {
        var port = paintSprite(p.hero.portrait, 3); port.setAttribute('aria-label', p.hero.name);
        var spr = paintSprite(p.hero.sprite, 4);
        stage.appendChild(port); stage.appendChild(spr);
        stage.appendChild(el('div', 'h1', p.hero.name));
      } else if (p.enemy) {
        p.enemy.stages.forEach(function (s, i) {
          var col = el('div'); col.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px';
          col.appendChild(paintSprite(s, 3));
          col.appendChild(el('div', 'quiet', t('stage') + ' ' + i));
          stage.appendChild(col);
        });
        stage.appendChild(el('div', 'h1', p.enemy.name));
      } else if (p.art) {
        showPreview(p.art.kind === 'hero' ? { hero: p.art, message: p.message } : { enemy: p.art, message: p.message });
      }
    }
    showPreview(null);

    function currentArt() {
      if (preview && preview.hero) return preview.hero;
      if (preview && preview.enemy) return preview.enemy;
      if (preview && preview.art) return preview.art;
      return null;
    }

    G.menu(left, [
      { label: t('forgeMake'), action: function () {
        if (!desc.value.trim()) { desc.focus(); return; }
        status.textContent = t('forgeWorking');
        G.cmd('forgePreview', { kind: kind, mode: mode, description: desc.value, name: name.value }).then(function (r) {
          showPreview(r.preview); savedId = null;
        }).catch(function (e) { status.textContent = e.message || t('forgeFail'); });
      } },
      { label: t('forgeSave'), action: function () {
        if (!desc.value.trim() && !currentArt()) { desc.focus(); return; }
        G.cmd('forgeSave', { kind: kind, mode: mode, description: desc.value || (currentArt() && currentArt().description) || 'hero', name: name.value }).then(function (r) {
          G.toast(r.message); savedId = r.id; showPreview(r.preview);
        });
      } },
      { label: t('toTown'), action: function () { G.go(from === 'settings' ? 'settings' : from === 'tavern' ? 'tavern' : 'town', from === 'settings' ? { from: 'town' } : {}); } },
    ], { small: true });

    G.menu(right, [
      { label: t('forgeShare'), action: function () {
        var art = currentArt();
        var id = savedId || (art && art.id);
        if (!id) { G.toast(t('forgeNeedSave'), true); return; }
        G.cmd('forgeExport', { id: id }).then(function (r) {
          shareBox.value = r.code;
          copyText(r.code).then(function () { G.toast(t('forgeCopied')); });
        });
      } },
      { label: t('forgeImport'), action: function () {
        var code = shareBox.value.trim();
        if (!code) { shareBox.focus(); return; }
        G.cmd('forgeInspect', { code: code }).then(function (r) {
          showPreview({ art: r.art, message: r.message });
          G.menu(right, [
            { label: t('forgeInstall'), action: function () {
              G.cmd('forgeImport', { code: code }).then(function (x) { G.toast(x.message); G.refresh().then(function () { G.go('forge', { from: from }); }); });
            } },
            { label: t('cancel'), action: function () { G.go('forge', { from: from }); } },
          ], { row: true, small: true });
        }).catch(function (e) { G.toast(e.message || t('forgeBadCode'), true); });
      } },
      { label: t('forgeImportFile'), action: function () {
        var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,.fcrpg-art.json,application/json';
        inp.addEventListener('change', function () {
          var f = inp.files && inp.files[0]; if (!f) return;
          var reader = new FileReader();
          reader.onload = function () {
            var text = String(reader.result || '');
            shareBox.value = text;
            G.cmd('forgeInspect', { code: text }).then(function (r) {
              showPreview({ art: r.art, message: r.message });
            }).catch(function (e) { G.toast(e.message || t('forgeBadCode'), true); });
          };
          reader.readAsText(f);
        });
        inp.click();
      } },
    ], { row: true, small: true });

    var saved = G.state.customArt || { heroes: {}, enemies: {} };
    var list = el('div'); right.appendChild(el('div', 'label', t('forgeSaved'))); right.appendChild(list);
    Object.keys(saved.heroes || {}).forEach(function (id) {
      var h = saved.heroes[id];
      var row = el('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0';
      row.appendChild(paintSprite(h.portrait, 1));
      row.appendChild(el('div', '', h.name));
      row.addEventListener('click', function () { savedId = id; showPreview({ hero: h, message: h.name }); });
      list.appendChild(row);
    });
    Object.keys(saved.enemies || {}).forEach(function (id) {
      var e = saved.enemies[id];
      var row = el('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center;cursor:pointer;margin:4px 0';
      row.appendChild(paintSprite(e.stages[0], 1));
      row.appendChild(el('div', '', e.name));
      row.addEventListener('click', function () { savedId = id; showPreview({ enemy: e, message: e.name }); });
      list.appendChild(row);
    });
  };
})();
