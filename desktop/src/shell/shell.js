'use strict';
// Draws the app's own page from the state the app sends.
(function () {
  const $ = (id) => document.getElementById(id);
  let s = null;
  let shown = null; // the question on screen
  const t = (key, vars) => WORDS.say(s.lang, key, vars);
  const act = (name, index) => window.desk.act(name, index).then((next) => { if (next) draw(next); });
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const archive = createArchive($, act, t, text);
  let beforeQuestion;

  function need(id, is, name, note, button, action) {
    const el = $(id), b = el.querySelector('button');
    el.dataset.is = is;
    text(el.querySelector('i'), is === 'ready' ? '✔' : is === 'todo' ? '!' : '…');
    text(el.querySelector('b'), name);
    text(el.querySelector('span'), note);
    b.hidden = !button;
    text(b, button || '');
    b.onclick = action ? () => act(action) : null;
  }

  function updateWords() {
    const u = s.update, v = { v: u.version, p: u.percent };
    switch (u.status) {
      case 'idle': return t('updCheck');
      case 'off': return t('updOff');
      case 'checking': return t('updChecking');
      case 'current': return t('updCurrent');
      case 'downloading': return t('updDownloading', v);
      case 'ready': return t('updReady', v);
      case 'available': return t('updAvailable', v);
      default: return t('updError');
    }
  }

  // Background checks push fresh objects. Keep the focused button when the list is unchanged.
  function drawRecent(previous) {
    if (previous && previous.lang === s.lang && previous.opening === s.opening &&
        previous.recent.length === s.recent.length &&
        s.recent.every((r, i) => r.dir === previous.recent[i].dir && r.name === previous.recent[i].name)) return;
    text($('recent-title'), s.recent.length ? t('recent') : '');
    const forget = t('forget');
    $('recent').replaceChildren(...s.recent.map((r, i) => {
      const li = document.createElement('li'), go = document.createElement('button'), x = document.createElement('button');
      go.type = x.type = 'button';
      go.textContent = r.name; go.title = r.dir; go.disabled = s.opening; go.onclick = () => act('recent', i);
      x.textContent = '×'; x.title = forget; x.setAttribute('aria-label', `${forget}: ${r.name}`); x.onclick = () => act('forget', i);
      li.append(go, x);
      return li;
    }));
  }

  function draw(next) {
    const previous = s;
    s = next;
    document.documentElement.lang = s.lang;
    if (!$('font')) {
      const l = document.createElement('link');
      l.id = 'font'; l.rel = 'stylesheet'; l.href = s.font;
      document.head.appendChild(l);
      $('vista').src = `${s.art}/title-vista.webp`;
      $('logo').src = `${s.art}/title-logo.webp`;
    }
    const open = !!s.playing;
    $('bar').hidden = !open;
    $('home').hidden = open;
    text($('leave'), t('leave'));
    text($('guild'), open ? (s.playing.practice ? t('practiceTag') : s.playing.name) : '');
    $('bar-update').hidden = s.update.status !== 'ready' && s.update.status !== 'available';
    const notice = updateWords();
    text($('bar-update'), notice);

    text($('play-title'), s.opening ? t('starting') : t('play'));
    text($('practice').querySelector('b'), t('practice'));
    text($('practice').querySelector('small'), t('practiceNote'));
    text($('open').querySelector('b'), t('open'));
    text($('open').querySelector('small'), t('openNote'));
    for (const id of ['practice', 'open']) $(id).disabled = s.opening;
    drawRecent(previous);
    archive(s);

    const { git, ais, busy } = s.checks;
    const gitName = s.windows ? t('gitName') : t('gitNameOther');
    if (!git) need('need-git', 'wait', gitName, t('checking'));
    else if (git.status === 'ready') need('need-git', 'ready', gitName, t('gitReady'));
    else need('need-git', 'todo', gitName, t(git.status === 'no-bash' ? 'gitNoBash' : 'gitMissing'), t('gitGet'), 'git');

    const claude = Array.isArray(ais) ? ais.find((c) => c.id === 'claude-code') : null;
    if (!ais) need('need-claude', 'wait', t('claudeName'), t('checking'));
    else if (!claude) need('need-claude', 'todo', t('claudeName'), t('doctorFail'));
    else if (claude.status === 'ready') need('need-claude', 'ready', t('claudeName'), t('claudeReady'));
    else if (claude.status === 'missing') need('need-claude', 'todo', t('claudeName'), t('claudeMissing'), t('claudeInstall'), 'install');
    else if (claude.status === 'quota') need('need-claude', 'todo', t('claudeName'), t('claudeQuota'));
    else need('need-claude', 'todo', t('claudeName'), t('claudeLogin'), t('claudeSignIn'), 'login');

    const more = Array.isArray(ais) ? ais.filter((c) => c.id !== 'claude-code' && c.status === 'ready').map((c) => c.label) : [];
    const set = git && git.status === 'ready' && claude && claude.status === 'ready';
    text($('needs-title'), t('ready'));
    text($('others'), more.length ? t('others', { list: more.join(', ') }) : set ? t('allSet') : t('othersNone'));
    text($('again'), busy ? t('checking') : t('again'));
    $('again').disabled = busy;

    text($('version'), t('version', { v: s.version }));
    text($('update'), notice);
    $('update').classList.toggle('ready', s.update.status === 'ready' || s.update.status === 'available');
    text($('lang'), s.lang === 'ja' ? 'English' : '日本語');
    $('lang').disabled = s.opening;

    if (s.ask && !shown) beforeQuestion = document.activeElement;
    $('veil').hidden = !s.ask;
    $('home').inert = $('bar').inert = !!s.ask;
    if ((s.ask && s.ask.id) !== shown) {
      shown = s.ask ? s.ask.id : null;
      if (s.ask) {
        text($('ask-title'), s.ask.title);
        text($('ask-body'), s.ask.body);
        text($('ask-detail'), s.ask.detail || '');
        $('ask-buttons').replaceChildren(...s.ask.buttons.map((label, i) => {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = label; b.onclick = () => act('answer', i);
          return b;
        }));
        // Enter shouldn't stop a battle or skip save points by accident: start on the safe choice.
        $('ask-buttons').lastElementChild.focus();
      } else if (beforeQuestion?.isConnected && beforeQuestion.getClientRects().length) {
        beforeQuestion.focus();
      }
    }
  }

  for (const id of ['practice', 'open', 'leave', 'again', 'update', 'lang']) $(id).onclick = () => act(id === 'again' ? 'check' : id);
  $('bar-update').onclick = () => act('update');
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing || !s) return;
    if (s.ask) act('answer', s.ask.buttons.length - 1);
    else if (!s.playing && s.shelf !== 'home' && !(e.target.type === 'search' && e.target.value)) act('home');
  });
  window.desk.onState(draw);
  act('state');
})();
