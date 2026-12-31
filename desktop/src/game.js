'use strict';
// Starts and stops the game: the same local server as `fcrpg play`, on 127.0.0.1 with a one-time key.
const { spawn, execFile } = require('node:child_process');
const net = require('node:net');
const { gameEnv } = require('./env');
const { stopTree } = require('./tree');

const LINK = /http:\/\/127\.0\.0\.1:(\d+)\/\?t=([0-9a-f]{32})/;
// A steady port keeps browser preferences like sound and volume from one launch to the next.
const PORTS = Array.from({ length: 20 }, (_, i) => 47470 + i);

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => resolve(true)));
  });
}
async function pickPort(ports = PORTS, free = portFree) {
  for (const p of ports) if (await free(p)) return p;
  return 0; // any port the system gives
}

class Game {
  /** @param where { node, entry, host } the bundled Node, the game's cli file and host.mjs */
  constructor(where, { onExit = () => {}, stop = stopTree } = {}) {
    this.where = where;
    this.onExit = onExit;
    this.stopProcessTree = stop;
    this.starting = null;
    this.stopping = null;
    this.child = null;
    this.link = null;
    this.tail = '';
  }

  get running() { return !!this.child; }

  /** The game's report on which AI tools this computer has (yes/no and next steps, never keys). */
  async doctor(cwd, env) {
    env ??= await gameEnv();
    return new Promise((resolve, reject) => {
      execFile(this.where.node, [this.where.host, this.where.entry, 'doctor', '--json'],
        { cwd, env, windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
        (error, out) => { try { resolve(JSON.parse(out).providers); } catch (e) { reject(error || e); } });
    });
  }

  async start({ dir, practice = false, language = 'en' }, env) {
    if (this.child || this.starting || this.stopping) throw new Error('The game is already running.');
    const attempt = {};
    this.starting = attempt;
    try {
      return await this.launch(attempt, dir, practice, language, env);
    } finally {
      if (this.starting === attempt) this.starting = null;
    }
  }

  async launch(attempt, dir, practice, language, launchEnv) {
    const env = { ...(launchEnv ?? await gameEnv()), FCRPG_DESKTOP: '1', FCRPG_DESKTOP_LANG: language };
    const args = [this.where.host, this.where.entry, 'play', '--port', String(await pickPort()), ...(practice ? ['--demo'] : [])];
    if (this.starting !== attempt) return null;
    const child = spawn(this.where.node, args, { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.child = child;
    this.tail = '';
    let out = '';
    child.stdin.on('error', () => {});
    child.stderr.setEncoding('utf8').on('data', (d) => { this.tail = (this.tail + d).slice(-2000); });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('The game took too long to start.')); }, 60_000);
      attempt.cancel = () => { clearTimeout(timer); resolve(null); };
      child.stdout.setEncoding('utf8').on('data', (d) => {
        if (this.child !== child || this.stopping || this.link) return; // only the first lines matter; the rest is not kept
        out = (out + d).slice(-8000);
        const m = out.match(LINK);
        if (!m) return;
        clearTimeout(timer);
        this.link = { url: m[0], origin: `http://127.0.0.1:${m[1]}`, key: m[2] };
        out = '';
        resolve(this.link);
      });
      const gone = (why) => {
        if (this.child !== child) return;
        clearTimeout(timer);
        const started = !!this.link;
        this.child = null;
        this.link = null;
        if (this.stopping) return;
        const reason = this.tail.trim().split('\n').slice(-3).join('\n') || why;
        if (started) this.onExit(reason);
        else reject(new Error(reason));
      };
      child.on('error', (e) => gone(e.message));
      child.on('exit', (code) => gone(`The game stopped (code ${code}).`));
    });
  }

  /** A running guild must explicitly say it is idle before we skip the stop question. */
  async busy() {
    if (!this.child || !this.link) return false;
    try {
      const r = await fetch(`${this.link.origin}/api/busy`, {
        headers: { 'x-fcrpg-token': this.link.key }, signal: AbortSignal.timeout(5000), redirect: 'error',
      });
      return r.status !== 200 || (await r.json()).busy !== false;
    } catch { return !!this.child; }
  }

  /** Stop the game and every program its heroes started. */
  async stop() {
    if (this.stopping) return this.stopping;
    this.starting?.cancel?.();
    this.starting = null;
    const child = this.child;
    if (!child) return;
    // Keep the handle and link until cleanup succeeds. If the process census
    // fails, the next close still checks the battle and can retry.
    if (child.exitCode === null && child.pid) {
      this.stopping = this.stopProcessTree(child.pid);
      try { await this.stopping; } finally { this.stopping = null; }
    }
    this.child = null;
    this.link = null;
  }
}

module.exports = { Game, LINK, PORTS, pickPort, portFree };
