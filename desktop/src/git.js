'use strict';
// Finds Git and runs it with the same plain settings in every folder.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WIN = process.platform === 'win32';

const SAFE = [
  '-c', 'core.fsmonitor=false',
  '-c', `core.hooksPath=${os.devNull}`,
  '-c', 'commit.gpgsign=false',
  '-c', 'safe.bareRepository=explicit',
  '--no-pager',
];

function run(file, args, { cwd, env, timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { cwd, env, timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: !error, out: String(stdout || '').trim(), err: String(stderr || '').trim() }));
  });
}

/** Windows' own programs, by full path. */
function system(name, env = process.env) {
  return path.win32.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', name);
}

/**
 * The full path of a program on the PATH, or null. The current folder never counts, wherever it is
 * written ("." or an empty entry), and neither does a relative entry.
 */
function findOnPath(name, env, { platform = process.platform, exists = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } } } = {}) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const list = String(env[Object.keys(env).find((k) => k.toLowerCase() === 'path')] || '').split(platform === 'win32' ? ';' : ':');
  for (const dir of list) {
    if (!dir || !p.isAbsolute(dir)) continue;
    const file = p.join(dir, platform === 'win32' ? `${name}.exe` : name);
    if (exists(file)) return file;
  }
  return null;
}

/** The names of the filters in a list of Git settings. */
function filterNames(out) {
  return [...new Set(out.split('\0').map((k) => k.match(/^filter\.(.+)\.(?:clean|smudge|process)$/is)?.[1]).filter(Boolean))];
}

/** Settings passed beside the command, so any name is safe in them. They win over the folder's own. */
function withConfig(env, pairs) {
  const out = { ...env };
  let n = Number(env.GIT_CONFIG_COUNT) || 0;
  for (const [key, value] of pairs) { out[`GIT_CONFIG_KEY_${n}`] = key; out[`GIT_CONFIG_VALUE_${n}`] = value; n++; }
  out.GIT_CONFIG_COUNT = String(n);
  return out;
}

class Git {
  /** @param file the full path of git, from findOnPath */
  constructor(file, env) {
    this.file = file;
    // Nothing the app asks of Git needs a remote.
    this.env = { ...env, GIT_ALLOW_PROTOCOL: 'none', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' };
  }

  run(dir, args, env = this.env) { return run(this.file, [...SAFE, ...args], { cwd: dir, env, timeout: 300_000 }); }

  /** The filters this folder brings itself. The player's own (such as Git LFS, set up for all projects) don't count. */
  async ownFilters(dir) {
    const lists = await Promise.all(['--local', '--worktree'].map((where) => this.run(dir, ['config', where, '--includes', '--name-only', '--null', '--list'])));
    return [...new Set(lists.flatMap((r) => (r.ok ? filterNames(r.out) : [])))];
  }

  /** The same command with the folder's own filters switched off. */
  async quiet(dir, args) {
    const off = (await this.ownFilters(dir)).flatMap((n) => [...['clean', 'smudge', 'process'].map((k) => [`filter.${n}.${k}`, '']), [`filter.${n}.required`, 'false']]);
    return this.run(dir, args, withConfig(this.env, off));
  }
}

module.exports = { Git, SAFE, WIN, filterNames, findOnPath, run, system };
