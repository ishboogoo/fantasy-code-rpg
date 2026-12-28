'use strict';
// Updates from this project's GitHub releases.
// AUTO_INSTALL stays off until the Windows app is code-signed: the app only checks for a newer
// release and shows a notice with the version and a link. Flip the switch to download and install
// again; downloaded files must then pass the minisign check in verify.js.
const { assertSigned } = require('./verify');

const AUTO_INSTALL = false;
const RELEASES = 'https://api.github.com/repos/ishboogoo/fantasy-code-rpg/releases/latest';
const RELEASE_PAGE = /^https:\/\/github\.com\/ishboogoo\/fantasy-code-rpg\/releases\//i;

function newer(latest, current) {
  const a = String(latest).replace(/^v/, '').split('.').map(Number);
  const b = String(current).replace(/^v/, '').split('.').map(Number);
  if (a.length < 3 || b.length < 3 || a.some((n) => !Number.isInteger(n)) || b.some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

async function latestRelease(url = process.env.FCRPG_RELEASES_URL || RELEASES) {
  const r = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Fantasy-Code-RPG' }, signal: AbortSignal.timeout(15_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub returned ${r.status}`);
  const j = await r.json();
  const version = String(j.tag_name || j.name || '').replace(/^v/, '');
  const page = String(j.html_url || '');
  if (!/^\d+\.\d+\.\d+$/.test(version) || !RELEASE_PAGE.test(page)) throw new Error('The latest release is not a version of this app.');
  return { version, url: page };
}

class Updates {
  /**
   * @param autoInstall when false, only notify. One switch for the signed-app future.
   * @param load returns electron-updater's autoUpdater, or null where this copy can't update itself
   */
  constructor({
    autoInstall = AUTO_INSTALL,
    currentVersion = () => '0.0.0',
    latest = latestRelease,
    load = () => null,
    busy = async () => false,
    beforeInstall = async () => {},
    verify = assertSigned,
    changed = () => {},
  } = {}) {
    this.autoInstall = autoInstall;
    this.currentVersion = currentVersion;
    this.latest = latest;
    this.load = load;
    this.busy = busy;
    this.beforeInstall = beforeInstall;
    this.verify = verify;
    this.changed = changed;
    this.state = { status: 'idle', version: null, percent: 0, url: null };
    this.updater = null;
    this.downloaded = null;
  }

  set(status, more = {}) {
    this.state = { status, version: more.version ?? this.state.version, percent: more.percent ?? 0, url: more.url ?? this.state.url };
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
    u.on('update-downloaded', (i) => {
      try {
        const file = i.downloadedFile;
        if (!file) throw new Error('no file');
        this.verify(file);
        this.downloaded = file;
        this.set('ready', { version: i.version });
      } catch {
        this.downloaded = null;
        this.set('error');
      }
    });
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
    if (!this.autoInstall) return this.notify();
    const u = this.get();
    if (!u) { this.set('off'); return; }
    this.set('checking');
    try { await u.checkForUpdates(); } catch (e) { this.failed(e); }
  }

  async notify() {
    this.set('checking');
    try {
      const latest = await this.latest();
      if (!latest || !newer(latest.version, this.currentVersion())) { this.set('current', { url: null }); return; }
      this.set('available', { version: latest.version, url: latest.url });
    } catch {
      this.set('error');
    }
  }

  /** Returns 'installing', 'busy' (a battle is under way, so nothing happened) or 'nothing'. */
  async install() {
    if (!this.autoInstall || this.state.status !== 'ready') return 'nothing';
    if (await this.busy()) return 'busy';
    if (this.downloaded) this.verify(this.downloaded);
    await this.beforeInstall();
    this.updater.quitAndInstall(true, true);
    return 'installing';
  }
}

module.exports = { AUTO_INSTALL, RELEASES, Updates, latestRelease, newer };
