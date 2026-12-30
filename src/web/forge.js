// Art Forge: three ways to make a hero or enemy, a ready-made shelf, live previews, share codes and import.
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

  /** The server speaks English; its sentences are looked up for Japanese. */
  function say(text) { return window.tEngine(text || ''); }

  S.forge = function (params) {
    params = params || {};
    var from = params.from || 'town';
    if (G.paintBackdrop) G.paintBackdrop('forge');
    var left = G.win(12, 8, 430, 576, 'scroll');
    left.appendChild(el('div', 'h1', t('artForge')));
    left.appendChild(el('div', 'quiet', t('artForgeHelp')));

    var kind = params.kind === 'enemy' ? 'enemy' : 'hero';
    var helper = G.state.forgeHelper;
    // Start guided players with the local painter, even with AI connected.
    var mode = params.mode === 'ai' || params.mode === 'free' || params.mode === 'remix' ? params.mode : helper && !G.guided() ? 'guided' : 'remix';
    var preview = null, picked = 0;
    var savedId = params.id || null;

    function field(parent, label, input) {
      var l = el('label'); l.style.cssText = 'display:grid;grid-template-columns:120px 1fr;align-items:center;margin:8px 0;gap:8px';
      l.appendChild(el('span', 'label', label)); l.appendChild(input); parent.appendChild(l); return input;
    }
    var name = field(left, t('name'), el('input')); name.maxLength = 24;
    var desc = el('textarea'); desc.rows = 3; desc.style.cssText = 'width:100%;margin:8px 0'; desc.placeholder = t('forgeDesc'); desc.setAttribute('aria-label', t('forgeDesc'));
    left.appendChild(desc);

    var kindRow = el('div'); left.appendChild(kindRow);
    var modeRow = el('div'); left.appendChild(modeRow);
    var how = el('div', 'quiet'); how.id = 'forge-how';
    var keyBox = el('div'); // placed under the buttons, so FORGE stays in view
    var consentBox = el('div'); consentBox.id = 'forge-consent';

    function onlinePrefs() { return G.state.forgeOnline || { online: false }; }

    function drawOnlineNote() {
      var prefs = onlinePrefs();
      if (!prefs.online) {
        keyBox.appendChild(el('div', 'quiet', t('forgeFreeOff')));
        var open = el('button', 'tinybtn', t('forgeFreeOpenSettings')); open.type = 'button';
        open.addEventListener('click', function () { G.go('settings', { from: 'forge', painters: true }); });
        keyBox.appendChild(open);
        return;
      }
      var prefsNow = onlinePrefs();
      var ready = (prefsNow.cloudflare && prefsNow.hasCloudflareKey) || prefsNow.horde;
      keyBox.appendChild(el('div', 'quiet', ready ? t('forgeFreeOn') : t('forgeFreeNeedKey')));
      var row = el('div', 'quiet', t('forgeTerms') + ' ');
      [['Cloudflare', 'https://www.cloudflare.com/terms/'], ['AI Horde', 'https://aihorde.net/terms']].forEach(function (s, i) {
        if (i) row.appendChild(document.createTextNode(' · '));
        var a = el('a', '', s[0]); a.href = s[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.color = 'var(--gold)'; row.appendChild(a);
      });
      keyBox.appendChild(row);
    }
    var MODES = ['guided', 'remix', 'free', 'ai'];
    function refreshToggles() {
      kindRow.innerHTML = ''; modeRow.innerHTML = '';
      G.menu(kindRow, [
        { label: t('forgeHero'), action: function () { kind = 'hero'; refreshToggles(); } },
        { label: t('forgeEnemy'), action: function () { kind = 'enemy'; refreshToggles(); } },
      ], { row: true, small: true, start: kind === 'hero' ? 0 : 1 });
      G.menu(modeRow, [
        { label: t('forgeGuided'), action: function () { mode = 'guided'; refreshToggles(); } },
        { label: t('forgeRemix'), action: function () { mode = 'remix'; refreshToggles(); } },
        { label: t('forgeFree'), action: function () { mode = 'free'; refreshToggles(); } },
        { label: t('forgeAi'), action: function () { mode = 'ai'; refreshToggles(); } },
      ], { row: true, small: true, start: MODES.indexOf(mode) });
      kindRow.querySelectorAll('button').forEach(function (b, i) { b.style.color = (i === 0 ? kind === 'hero' : kind === 'enemy') ? '#f5efe0' : '#a8b8d8'; });
      modeRow.querySelectorAll('button').forEach(function (b, i) { b.style.color = MODES[i] === mode ? '#f5efe0' : '#a8b8d8'; });
      var keys = G.state.forgeKeys || {}, painted = keys.openai || keys.gemini;
      how.textContent = mode === 'guided' ? (helper ? t('forgeGuidedHelp', { hero: helper }) : t('forgeGuidedNone'))
        : mode === 'free' ? (onlinePrefs().online ? t('forgeFreeHelp') : t('forgeFreeOff')) : mode === 'ai' ? (painted ? t('forgeKeyReady') : t('forgeKeyMissing')) : t('forgeRemixHelp');
      keyBox.innerHTML = '';
      consentBox.innerHTML = '';
      if (mode === 'free') drawOnlineNote();
    }
    refreshToggles();

    // Buttons sit above the help, so BACK TO TOWN stays in view without a hidden scroll.
    function makePreview() {
      busy = true;
      status.textContent = mode === 'guided' && helper ? t('forgeAsking', { hero: helper }) : t('forgeWorking');
      (mode === 'free' ? paintFree() : G.cmd('forgePreview', { kind: kind, mode: mode, description: desc.value, name: name.value })).then(function (r) {
        if (!r || !r.preview) return;
        savedId = null; showPreview(r.preview); status.textContent = say(r.message || r.preview.message);
      }).catch(function (e) { status.textContent = say(e.message) || t('forgeFail'); }).then(function () { busy = false; });
    }
    G.menu(left, [
      { label: t('forgeMake'), action: function () {
        if (busy) { if (job) G.cmd('freeStop', {}).then(function () { status.textContent = t('forgeStopped'); }); return; }
        if (!desc.value.trim()) { desc.focus(); return; }
        if (G.guided() && (mode === 'guided' || mode === 'ai')) {
          var parts = mode === 'guided', draft = desc.value, chosen = mode, title = name.value;
          G.askFirst(t('sideGuide.artAsk'), t(parts ? 'sideGuide.partInfo' : 'sideGuide.paintInfo') +
            '\n\n' + (title ? title + '\n' : '') + draft, t('sideGuide.artYes'), function () {
              if (!busy && mode === chosen && name.value === title && desc.value === draft) makePreview();
            });
        } else makePreview();
      } },
      { label: t('forgeShelf'), action: openShelf },
      { label: t('forgeSave'), action: function () {
        var art = currentArt();
        if (!art) { G.toast(t('forgeEmpty'), true); return; }
        if (savedId && savedId === art.id) { G.toast(t('forgeAlready')); return; }
        G.cmd('forgeSave', { kind: art.kind, id: art.preview || art.id }).then(function (r) { G.toast(r.message); savedId = r.id; })
          .catch(function (e) { G.toast(e.message || t('forgeFail'), true); });
      } },
      { label: t('toTown'), action: function () { G.go(from === 'settings' ? 'settings' : from === 'tavern' ? 'tavern' : 'town', from === 'settings' ? { from: 'town' } : {}); } },
    ], { small: true });

    var status = el('div', 'quiet'); status.setAttribute('role', 'status'); left.appendChild(status);
    left.appendChild(how);

    var right = G.win(454, 8, 686, 576, 'scroll');
    right.appendChild(el('div', 'h1', t('forgePreview')));
    var stage = el('div'); stage.style.cssText = 'display:flex;gap:18px;align-items:flex-end;justify-content:center;min-height:220px;flex-wrap:wrap';
    right.appendChild(stage);
    var shareBox = el('textarea'); shareBox.rows = 3; shareBox.style.cssText = 'width:100%;margin:8px 0'; shareBox.placeholder = t('forgeShareHint');
    right.appendChild(shareBox);

    /** Everything on offer: three takes, one painted picture, a shared piece or a saved one. */
    function choices(p) { return !p ? [] : p.takes || [p.hero || p.enemy || p.art].filter(Boolean); }

    function drawPiece(art, k) {
      var box = el('div'); box.style.cssText = 'display:flex;align-items:flex-end;gap:8px';
      if (art.stages) box.appendChild(paintSprite(art.stages[0], k));
      else { box.appendChild(paintSprite(art.portrait, 1)); box.appendChild(paintSprite(art.sprite, k)); }
      return box;
    }

    var installBox;
    function showPreview(p) {
      if (installBox) { installBox.remove(); installBox = null; }
      preview = p; picked = 0; stage.innerHTML = '';
      if (!p) { stage.append(G.illustration('forge'), el('div', 'quiet', t('forgeEmpty'))); return; }
      status.textContent = say(p.message);
      drawChoices();
    }

    function drawChoices() {
      stage.innerHTML = '';
      var list = choices(preview), art = list[picked];
      if (!art) return;
      var big = el('div'); big.style.cssText = 'display:flex;gap:18px;align-items:flex-end;justify-content:center;width:100%;min-height:210px';
      if (art.stages) {
        art.stages.forEach(function (s, i) {
          var col = el('div'); col.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px';
          col.appendChild(paintSprite(s, 3));
          col.appendChild(el('div', 'quiet', t('stage') + ' ' + i));
          big.appendChild(col);
        });
      } else {
        var port = paintSprite(art.portrait, 3); port.setAttribute('aria-label', art.name);
        big.appendChild(port); big.appendChild(paintSprite(art.sprite, 4));
      }
      stage.appendChild(big);
      stage.appendChild(el('div', 'h1', art.name));
      if (art.mode === 'ai') stage.appendChild(el('div', 'quiet', t('forgeMadeWithAi')));
      if (list.length < 2) return;
      var row = el('div'); row.className = 'forge-takes'; row.style.cssText = 'display:flex;gap:10px;justify-content:center;width:100%;flex-wrap:wrap';
      list.forEach(function (a, i) {
        // Real battle size on the battle screen's own dark, because that is where it has to read.
        var b = el('button'); b.type = 'button';
        b.style.cssText = 'background:#0a1026;padding:8px;cursor:pointer;border:2px solid ' + (i === picked ? '#c8a45c' : '#2a3c6c');
        b.setAttribute('aria-pressed', String(i === picked)); b.setAttribute('aria-label', (preview.shelf ? a.name : t('forgeTake') + ' ' + (i + 1)));
        b.appendChild(drawPiece(a, preview.shelf ? 1 : 2));
        b.addEventListener('click', function () { picked = i; savedId = null; drawChoices(); });
        row.appendChild(b);
      });
      stage.appendChild(row);
    }
    showPreview(null);

    function currentArt() { return choices(preview)[picked] || null; }

    var shelfPage = 0, shelfKind = null, busy = false;
    function openShelf() {
      if (shelfKind !== kind) { shelfKind = kind; shelfPage = 0; }
      G.cmd('forgeShelf', { kind: kind, page: shelfPage }).then(function (r) {
        shelfPage = (r.page + 1) % r.pages; savedId = null;
        showPreview({ takes: r.arts, shelf: true, message: t('forgeShelfPage', { n: r.page + 1, of: r.pages }) });
      }).catch(function (e) { status.textContent = say(e.message) || t('forgeFail'); });
    }

    /** Draw any picture the browser can read onto a canvas and hand back a PNG, no bigger than the converter needs. */
    function toPng(src) {
      return new Promise(function (done, fail) {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
          var cv = el('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
          var x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, cv.width, cv.height);
          done(cv.toDataURL('image/png').split(',')[1]);
        };
        img.onerror = function () { fail(new Error(t('forgeFail'))); };
        img.src = src;
      });
    }

    var job = null, consentMenu = null;
    // The consent window takes the keyboard while it is open. Closing it gives the forge menu back.
    G.cleanup(function () {
      if (consentMenu) { G.closeModal(consentMenu); consentMenu = null; }
      var win = document.getElementById('forge-consent-win');
      if (win) win.remove();
    });
    function showConsent(ask) {
      consentBox.innerHTML = '';
      var box = G.win(180, 40, 792, 560, 'scroll');
      box.id = 'forge-consent-win';
      box.style.zIndex = '20';
      box.appendChild(el('div', 'h1', t('forgeConsentTitle')));
      box.appendChild(el('div', 'quiet', t('forgeConsentHelp', { service: ask.name })));
      box.appendChild(el('div', 'label', t('forgeConsentDest')));
      var url = el('div', 'quiet'); url.id = 'forge-consent-url';
      try { url.textContent = decodeURIComponent(ask.url); } catch (e) { url.textContent = ask.url; }
      box.appendChild(url);
      box.appendChild(el('div', 'label', t('forgeConsentPrompt')));
      var prompt = el('textarea'); prompt.id = 'forge-consent-prompt'; prompt.readOnly = true; prompt.rows = 6; prompt.value = ask.prompt; box.appendChild(prompt);
      if (ask.extra) box.appendChild(el('div', 'quiet', say(ask.extra)));
      return new Promise(function (done) {
        var settled = false;
        function finish(choice) {
          if (settled) return;
          settled = true;
          box.remove();
          G.closeModal(consentMenu);
          consentMenu = null;
          done(choice);
        }
        consentMenu = G.modalMenu(box, [
          { label: t('forgeConsentOnce'), action: function () { finish('once'); } },
          { label: t('forgeConsentAlways'), action: function () { finish('always'); } },
          { label: t(G.guided() ? 'sideGuide.skip' : 'cancel'), action: function () { finish('cancel'); } },
        ], { small: true, start: G.guided() ? 2 : 0 });
      });
    }
    function paintFree() {
      if (!onlinePrefs().online) { status.textContent = t('forgeFreeOff'); return Promise.resolve(null); }
      return G.cmd('freePaint', { kind: kind, description: desc.value, name: name.value }).then(function (r) {
        job = r.job;
        function look() {
          // Leaving the forge gives the place in the queue back.
          if (!document.body.contains(status)) { G.cmd('freeStop', {}); return null; }
          return G.cmd('freeStatus', { job: job }).then(function (s) {
            if (s.gone) return null;
            if (s.needConsent) {
              status.textContent = t('forgeConsentWait');
              return showConsent(s.needConsent).then(function (choice) {
                return G.cmd('freeConsent', { job: job, choice: choice }).then(function () {
                  if (choice === 'cancel') { status.textContent = t('forgeConsentCancel'); return null; }
                  return look();
                });
              });
            }
            if (!s.done) { status.textContent = say(s.message) || t('forgeWorking'); return new Promise(function (next) { setTimeout(next, 400); }).then(look); }
            if (!s.picture) return s;
            return toPng(s.picture).catch(function () { return ''; }).then(function (png) { return G.cmd('freeFinish', { job: job, png: png }); });
          });
        }
        return look();
      }).then(function (r) { job = null; consentBox.innerHTML = ''; return r; });
    }

    left.appendChild(keyBox);
    left.appendChild(consentBox);

    G.menu(right, [
      { label: t('forgeShare'), action: function () {
        var id = savedId;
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
          var target = right;
          if (G.guided()) {
            installBox = target = el('div');
            target.appendChild(el('div', 'quiet', t('forgeInstallAsk')));
            stage.after(target);
          }
          G.menu(target, [
            { label: t('forgeInstall'), action: function () {
              G.cmd('forgeImport', { code: code }).then(function (x) { G.toast(x.message); G.refresh().then(function () { G.go('forge', { from: from }); }); });
            } },
            { label: t(G.guided() ? 'sideGuide.skip' : 'cancel'), action: function () { G.go('forge', { from: from }); } },
          ], { row: true, small: true, start: G.guided() ? 1 : 0 });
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
