// Where a project lives: a private home on GitHub, or only this computer. Asked once for a new project, and always in Settings.
(function () {
  var el = G.el, t = G.t;
  var COMMANDS = {
    'needs-git': { win32: 'winget install --id Git.Git', darwin: 'xcode-select --install', linux: 'sudo apt install git' },
    'needs-gh': { win32: 'winget install --id GitHub.cli', darwin: 'brew install gh', linux: 'sudo apt install gh' },
  };
  function os() { return /Win/i.test(navigator.platform) ? 'win32' : /Mac/i.test(navigator.platform) ? 'darwin' : 'linux'; }
  function link(url, text) {
    var a = el('a', '', text || url.replace(/^https:\/\//, '')); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.color = 'var(--gold)'; return a;
  }
  function copyRow(text) {
    var row = el('div', 'cmdrow'); row.appendChild(el('code', '', text));
    var copy = el('button', 'copybtn', t('copyCmd')); copy.type = 'button';
    copy.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { G.toast(t('copied')); }).catch(function () { G.toast(text); });
      else G.toast(text);
    });
    row.appendChild(copy); return row;
  }

  G.scenes.home = function (params) {
    if (G.paintBackdrop) G.paintBackdrop('hall');
    var alive = true, busy = false;
    G.cleanup(function () { alive = false; G.cmd('homeSignInStop').catch(function () {}); });
    var w = G.win(216, 40, 720, 420, 'scroll');
    w.appendChild(el('div', 'h1', t('homeTitle')));
    var body = el('div'); w.appendChild(body);
    var note = el('div', 'quiet home-note'); note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); note.style.margin = '10px 0';
    function leave() { G.go(params.from === 'settings' ? 'settings' : 'town', params.from === 'settings' ? { from: 'town' } : {}); }
    function here() { G.cmd('homeHere').then(function (r) { G.toast(window.tEngine ? window.tEngine(r.message) : r.message); leave(); }); }
    var stay = { label: t('homeHere'), action: here };
    function say(text) { note.textContent = window.tEngine ? window.tEngine(text) : text; }
    /** A little air between the words and the choices. */
    function menu(items, opts) { var gap = el('div'); gap.style.height = '12px'; body.appendChild(gap); G.menu(body, items, opts || {}); }
    function clear() { body.innerHTML = ''; body.appendChild(note); say(''); }

    /** Nothing leaves while something looks wrong: show it, and let the player decide. */
    function look(r, again) {
      clear(); say(r.message);
      menu([
        { label: t('homeStop'), action: function () { G.go('home', params); } },
        { label: t('homeAnyway'), action: again },
      ], {});
    }
    function made(r) {
      clear(); say(r.message);
      var where = el('div'); where.style.margin = '10px 0'; where.appendChild(link(r.url)); body.appendChild(where);
      menu([{ label: params.from === 'settings' ? t('back') : t('enterTown'), action: leave }], {});
    }
    function run(cmd, extra, then) {
      if (busy) return;
      busy = true; say(t('homeWorking'));
      G.cmd(cmd, extra).then(function (r) {
        busy = false; if (!alive) return;
        if (r.state === 'look') look(r, function () { run(cmd, Object.assign({}, extra, { looked: true }), then); }); else then(r);
      }).catch(function (e) { busy = false; if (alive) say(e.message); });
    }

    function signIn() {
      clear(); say(t('homeWorking'));
      G.cmd('homeSignIn').then(function tick() {
        if (!alive) return null;
        return G.cmd('homeSignInStatus').then(function (s) {
          if (!alive) return null;
          if (s.done) { if (s.failed) G.toast(s.failed, true); G.go('home', params); return null; }
          if (s.code && !document.getElementById('home-code')) {
            clear(); say(t('homeCodeHelp'));
            var row = copyRow(s.code); row.id = 'home-code'; row.firstChild.style.fontSize = '28px'; body.appendChild(row);
            var where = el('div'); where.style.margin = '12px 0'; where.appendChild(link('https://github.com/login/device', t('homeOpenGithub'))); body.appendChild(where);
            menu([{ label: t('cancel'), action: function () { G.go('home', params); } }], { small: true });
          }
          return new Promise(function (next) { setTimeout(next, 1500); }).then(tick);
        });
      }).catch(function (e) { if (alive) say(e.message); });
    }

    function paint(s) {
      clear();
      var mine = G.state.settings && G.state.settings.home;
      if (s.step === 'has-home') {
        say(t('homeStep.' + s.step));
        if (s.url) { var where = el('div'); where.style.margin = '10px 0'; where.appendChild(link(s.url)); body.appendChild(where); }
        var items = [];
        if (mine && mine.on === 'github') {
          body.appendChild(el('div', 'quiet', t('homeSendHelp')));
          items.push({ label: t('homeSend'), action: function () { run('homeSend', {}, function (r) { paint(s); say(r.message); }); } });
        }
        items.push({ label: params.from === 'settings' ? t('back') : t('enterTown'), action: leave });
        menu(items, {});
        return;
      }
      body.insertBefore(el('div', '', t('homeWhy')), note);
      if (s.step === 'ready') {
        var l = el('label'); l.style.cssText = 'display:grid;grid-template-columns:160px 1fr;align-items:center;margin:14px 0;gap:8px';
        l.appendChild(el('span', 'label', t('homeName'))); var name = el('input'); name.value = s.name; name.maxLength = 80; l.appendChild(name); body.appendChild(l);
        body.appendChild(el('div', 'quiet', t('homeReady', { account: s.account })));
        menu([
          { label: t('homePrivate'), action: function () { run('homeMake', { name: name.value }, made); } }, stay,
        ], {});
        return;
      }
      say(t('homeStep.' + s.step));
      if (s.step === 'needs-sign-in') {
        body.appendChild(el('div', 'quiet', t('homeSignInHelp')));
        menu([{ label: t('homeSignIn'), action: signIn }, stay], {});
        return;
      }
      if (COMMANDS[s.step]) {
        body.appendChild(el('div', '', t('homeInstall')));
        body.appendChild(copyRow(COMMANDS[s.step][os()]));
        var more = el('div'); more.style.margin = '10px 0'; more.appendChild(link(s.step === 'needs-gh' ? 'https://cli.github.com' : 'https://git-scm.com/downloads')); body.appendChild(more);
        menu([{ label: t('homeAgain'), action: function () { G.go('home', params); } }, stay], {});
        return;
      }
      menu([stay], {});
    }

    clear(); say(t('homeLooking'));
    G.cmd('homeStatus').then(function (s) { if (alive) paint(s); }).catch(function (e) { if (alive) { say(e.message); menu([stay], {}); } });
  };
})();
