'use strict';
// Local shortcuts only. Removing a record never touches the folder or its contents.
const fs = require('node:fs');
const path = require('node:path');

const key = (dir) => process.platform === 'win32' ? dir.toLowerCase() : dir;
function shortcuts(saved) {
  const rows = Array.isArray(saved.projects) ? saved.projects
    : Array.isArray(saved.recent) ? saved.recent.map((dir) => ({ dir })) : [];
  const seen = new Set();
  return rows.flatMap((r) => {
    if (typeof r?.dir !== 'string' || !r.dir || r.dir.includes('\0') || seen.has(key(r.dir))) return [];
    seen.add(key(r.dir));
    return [{ dir: r.dir, pinned: r.pinned === true, archived: r.archived === true,
      opened: Number.isSafeInteger(r.opened) && r.opened > 0 && r.opened < 8.64e15 ? r.opened : null }];
  });
}
const recent = (projects) => projects.filter((p) => !p.archived).slice(0, 6).map((p) => p.dir);

class Settings {
  constructor(file) {
    this.file = file;
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { /* first run, or an unreadable file: start fresh */ }
    const projects = shortcuts(saved);
    this.data = {
      projects, recent: recent(projects),
      lang: saved.lang === 'en' || saved.lang === 'ja' ? saved.lang : null,
      size: Array.isArray(saved.size) && saved.size.length === 2 && saved.size.every((n) => Number.isFinite(n)) ? saved.size : null,
    };
  }

  set(patch) {
    const next = { ...this.data, ...patch };
    if (patch.projects) next.recent = recent(patch.projects);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(next, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
    this.data = next;
  }

  // Only window geometry is optional. A busy profile at shutdown must not
  // interrupt an already approved close. Project edits still report errors.
  rememberSize(size) {
    if (size.every((value, i) => value === this.data.size?.[i])) return;
    try { this.set({ size }); } catch (error) {
      if (!['EACCES', 'EBUSY', 'EPERM', 'ENOSPC', 'EROFS', 'EIO'].includes(error.code)) throw error;
    }
  }

  find(dir) { return this.data.projects.find((p) => key(p.dir) === key(dir)); }
  remember(dir, opened = Date.now()) {
    const old = this.find(dir);
    const entry = { dir, pinned: old?.pinned ?? false, archived: false, opened };
    this.set({ projects: [entry, ...this.data.projects.filter((p) => p !== old)] });
  }
  forget(dir) {
    const old = this.find(dir);
    if (old) this.set({ projects: this.data.projects.filter((p) => p !== old) });
  }
  edit(entry, action, dir) {
    if (!this.data.projects.includes(entry)) return false;
    let change;
    if (action === 'pin') change = { pinned: !entry.pinned };
    else if (action === 'archive') change = { archived: !entry.archived };
    else if (action === 'locate' && dir && (!this.find(dir) || this.find(dir) === entry)) change = { dir };
    else return false;
    this.set({ projects: this.data.projects.map((p) => p === entry ? { ...p, ...change } : p) });
    return true;
  }
}

module.exports = { Settings };
