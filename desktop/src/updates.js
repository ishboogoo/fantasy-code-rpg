'use strict';
// Updates from this project's GitHub releases. New versions download in the background and are
// installed when the player closes the game, or at once if they press "Restart to update".
// They are never installed while a battle is under way.
class Updates {
  /** @param load returns electron-updater's autoUpdater, or null where this copy can't update itself */
  constructor({ load, busy, beforeInstall, changed = () => {} }) {
    this.load = load;
    this.busy = busy;
    this.beforeInstall = beforeInstall;
    this.changed = changed;
    this.state = { status: 'idle', version: null, percent: 0 };
    this.updater = null;
  }

  set(status, more = {}) {
    this.state = { status, version: more.version ?? this.state.version, percent: more.percent ?? 0 };
    this.changed(this.state);
  }

  get() {
    if (this.updater) return this.updater;
    const u = this.load();
    if (!u) return null;
    u.autoDownload = true;
    u.autoInstallOnAppQuit = true;
    u.allowPrerelease = false;
    u.allowDowngrade = false;
    u.on('update-not-available', () => this.set('current'));
    u.on('update-available', (i) => this.set('downloading', { version: i.version }));
    u.on('download-progress', (p) => this.set('downloading', { percent: Math.round(p.percent || 0) }));
    u.on('update-downloaded', (i) => this.set('ready', { version: i.version }));
    u.on('error', (e) => this.failed(e));
    this.updater = u;
    return u;
  }

  failed(e) {
    if (this.state.status === 'ready') return; // what's downloaded is still good
    // A release whose app build is still running (or that has none) lists no update file yet.
    this.set(['ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'ERR_UPDATER_NO_PUBLISHED_VERSIONS'].includes(e?.code) ? 'current' : 'error');
  }

  async check() {
    if (['checking', 'downloading', 'ready'].includes(this.state.status)) return;
    const u = this.get();
    if (!u) { this.set('off'); return; }
    this.set('checking');
    try { await u.checkForUpdates(); } catch (e) { this.failed(e); }
  }

  /** Returns 'installing', 'busy' (a battle is under way, so nothing happened) or 'nothing'. */
  async install() {
    if (this.state.status !== 'ready') return 'nothing';
    if (await this.busy()) return 'busy';
    await this.beforeInstall();
    this.updater.quitAndInstall(true, true);
    return 'installing';
  }
}

module.exports = { Updates };
