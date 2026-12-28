'use strict';
// The app's own small settings file: recent projects, language, window size. Nothing about guilds or keys.
const fs = require('node:fs');
const path = require('node:path');

class Settings {
  constructor(file) {
    this.file = file;
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { /* first run, or an unreadable file: start fresh */ }
    this.data = {
      recent: Array.isArray(saved.recent) ? saved.recent.filter((d) => typeof d === 'string').slice(0, 6) : [],
      lang: saved.lang === 'en' || saved.lang === 'ja' ? saved.lang : null,
      size: Array.isArray(saved.size) && saved.size.length === 2 && saved.size.every((n) => Number.isFinite(n)) ? saved.size : null,
    };
  }

  set(patch) {
    Object.assign(this.data, patch);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }

  remember(dir) { this.set({ recent: [dir, ...this.data.recent.filter((d) => d !== dir)].slice(0, 6) }); }
  forget(dir) { this.set({ recent: this.data.recent.filter((d) => d !== dir) }); }
}

module.exports = { Settings };
