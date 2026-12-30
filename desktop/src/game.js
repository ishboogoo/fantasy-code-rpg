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
  constructor(where, { onExit = () => {} } = {}) {
    this.where = where;
    this.onExit = onExit;
    this.child = null;
    this.link = null;
    this.tail = '';
  }

  get running() { return !!this.child; }

  /** The game's report on which AI tools this computer has (yes/no and next steps, never keys). */
  async doctor(cwd) {
    const env = await gameEnv();
    return new Promise((resolve, reject) => {
      execFile(this.where.node, [this.where.host, this.where.entry, 'doctor', '--json'],
        { cwd, env, windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
        (error, out) => { try { resolve(JSON.parse(out).providers); } catch (e) { reject(error || e); } });
    });
  }

  async start({ dir, practice = false, language = 'en' }) {
    if (this.child) throw new Error('The game is already running.');
    const env = { ...(await gameEnv()), FCRPG_DESKTOP: '1', FCRPG_DESKTOP_LANG: language };
    const args = [this.where.host, this.where.entry, 'play', '--port', String(await pickPort()), ...(practice ? ['--demo'] : [])];
    const child = spawn(this.where.node, args, { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.child = child;
    this.tail = '';
    let out = '';
    child.stdin.on('error', () => {});
    child.stderr.setEncoding('utf8').on('data', (d) => { this.tail = (this.tail + d).slice(-2000); });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('The game took too long to start.')); void this.stop(); }, 60_000);
      child.stdout.setEncoding('utf8').on('data', (d) => {
        if (this.link) return; // only the first lines matter; the rest is not kept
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
        const reason = this.tail.trim().split('\n').slice(-3).join('\n') || why;
        if (started) this.onExit(reason);
        else reject(new Error(reason));
      };
      child.on('error', (e) => gone(e.message));
      child.on('exit', (code) => gone(`The game stopped (code ${code}).`));
    });
  }

  /** Is a battle under way? If the game runs but can't answer, the careful answer is yes. */
  async busy() {
    if (!this.child || !this.link) return false;
    try {
      const r = await fetch(`${this.link.origin}/api/state`, { headers: { 'x-fcrpg-token': this.link.key }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) return true;
      return !!(await r.json()).fighting;
    } catch { return !!this.child; }
  }

  /** Stop the game and every program its heroes started. */
  async stop() {
    const child = this.child;
    this.child = null;
    this.link = null;
    if (!child || child.exitCode !== null) return;
    if (child.pid) await stopTree(child.pid);
  }
}

module.exports = { Game, LINK, PORTS, pickPort, portFree };
