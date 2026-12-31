'use strict';
// Renderer state is only selection, the current shelf and unsent text. The main
// process owns every path, saved shortcut, project decision and filesystem action.
function createArchive($, act, t, text) {
  let state, archived = false, selected = null;
  const search = $('project-search'), list = $('project-list'), input = $('project-name');

  function details() {
    const entry = selected;
    $('project-actions').hidden = !entry;
    $('project-visit').hidden = archived;
    $('project-pin').hidden = archived;
    text($('project-pin'), t(entry?.pinned ? 'unpin' : 'pin'));
    text($('project-archive'), t(archived ? 'restore' : 'archive'));
    text($('project-title'), entry?.name ?? t(search.value.trim() ? 'noResults' : 'emptyShelf'));
    text($('project-path'), entry?.dir ?? '');
    text($('project-date'), entry?.opened ? t('opened', { date: new Date(entry.opened).toLocaleDateString(state.lang) }) : '');
  }

  function rows() {
    const query = search.value.trim().toLowerCase();
    const projects = state.projects.filter((p) => p.archived === archived && p.dir.toLowerCase().includes(query));
    if (!archived) projects.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    selected = projects.find((p) => p.dir === selected?.dir) ?? projects[0] ?? null;
    const focused = list.contains(document.activeElement);
    const offset = list.scrollTop;
    list.replaceChildren(...projects.map((entry) => {
      const button = document.createElement('button'), name = document.createElement('span'), parent = document.createElement('small');
      button.type = 'button';
      button.title = entry.dir;
      name.textContent = (entry.pinned ? '★ ' : '') + entry.name;
      parent.textContent = entry.parent;
      button.append(name, parent);
      button.setAttribute('aria-pressed', String(selected === entry));
      button.onclick = () => {
        list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        selected = entry;
        details();
      };
      return button;
    }));
    list.scrollTop = offset;
    if (focused) (list.querySelector('[aria-pressed="true"]') ?? search).focus();
    $('project-active').setAttribute('aria-pressed', String(!archived));
    $('project-archived').setAttribute('aria-pressed', String(archived));
    details();
  }

  function filter(value) {
    archived = value;
    search.value = '';
    rows();
    list.scrollTop = 0;
  }

  function review() {
    $('project-create').disabled = !state.parent || !input.value.trim();
  }

  for (const name of ['new', 'library']) $(name).onclick = () => act(name);
  $('project-active').onclick = () => filter(false);
  $('project-archived').onclick = () => filter(true);
  $('project-back').onclick = () => act('home');
  $('project-new').onclick = () => act('new');
  $('project-parent').onclick = () => act('parent');
  for (const name of ['visit', 'pin', 'archive', 'locate', 'forget']) {
    $('project-' + name).onclick = () => {
      if (selected) act(name === 'forget' ? 'remove' : name, selected.index);
    };
  }
  input.oninput = review;
  search.oninput = rows;
  $('project-form').onsubmit = (event) => {
    event.preventDefault();
    if (!$('project-create').disabled) void window.desk.create(input.value);
  };

  return function draw(next) {
    const previous = state;
    state = next;
    const home = state.shelf === 'home', creating = state.shelf === 'new';
    const changed = previous?.shelf !== state.shelf;
    $('logo').hidden = !home;
    document.querySelector('.panels').hidden = !home;
    $('shelf').hidden = home;
    $('ledger').hidden = creating;
    $('project-form').hidden = !creating;
    $('project-new').hidden = creating;
    $('new').disabled = $('library').disabled = state.opening;
    if (previous?.lang !== state.lang || changed) {
      const labels = {
        new: 'newProject', library: 'library', 'project-back': 'toHome', 'project-new': 'newProject',
        'shelf-title': creating ? 'newProject' : 'library', 'project-intro': 'newNote', 'project-label': 'newName',
        'project-parent': 'parent', 'project-create': 'create', 'project-active': 'active', 'project-archived': 'archived',
        'project-visit': 'visit', 'project-locate': 'locate', 'project-forget': 'forget', 'project-note': 'shortcuts',
      };
      for (const [id, key] of Object.entries(labels)) text($(id), t(key));
      search.placeholder = t('findProject');
      search.setAttribute('aria-label', search.placeholder);
      input.placeholder = t('exampleName');
    }
    if (home) {
      if (changed && previous && !state.playing) $(previous.shelf === 'new' ? 'new' : 'library').focus();
      return;
    }
    if (creating) {
      text($('parent-path'), state.parent || t('parentNote'));
      if (changed) { input.value = ''; input.focus(); }
      review();
    } else if (changed) {
      selected = null;
      filter(false);
      search.focus();
    } else if (previous.lang !== state.lang || previous.projects.length !== state.projects.length ||
        state.projects.some((p, i) => {
          const old = previous.projects[i];
          return p.dir !== old.dir || p.pinned !== old.pinned || p.archived !== old.archived || p.opened !== old.opened;
        })) rows();
  };
}
