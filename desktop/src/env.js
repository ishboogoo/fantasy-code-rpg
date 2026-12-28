'use strict';
// The PATH the game and its heroes run with.
// An app opened from the Start menu keeps the PATH from when Windows was signed in, so a tool
// installed a minute ago would look missing. This reads the current PATH and adds the folders
// where Git, Claude Code, npm and WinGet put their commands.
const { execFile } = require('node:child_process');
const path = require('node:path');
const { system } = require('./git');

const DROP = /^(ELECTRON_|NODE_OPTIONS$|NODE_CHANNEL_FD$|FCRPG_(?:CHARACTER|HOME|QUEST|DESK|CWD|CRITERIA|BASE)$)/i;

function expandWindows(text, env) {
  const get = (name) => env[Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase())];
  return text.replace(/%([^%]+)%/g, (all, name) => get(name) ?? all);
}

/** The value of `Path` in the output of `reg query … /v Path`. */
function parseRegPath(out) {
  const m = out.match(/^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im);
  return m ? m[1].trim() : '';
}

function knownFolders(platform, env, home) {
  if (platform === 'win32') {
    const w = path.win32;
    return [
      w.join(home, '.local', 'bin'), // Claude Code's own installer
      env.LOCALAPPDATA && w.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'),
      env.LOCALAPPDATA && w.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'),
      env.APPDATA && w.join(env.APPDATA, 'npm'),
      env.ProgramFiles && w.join(env.ProgramFiles, 'Git', 'cmd'),
      env.LOCALAPPDATA && w.join(env.LOCALAPPDATA, 'Programs', 'Git', 'cmd'),
      env.ProgramFiles && w.join(env.ProgramFiles, 'nodejs'),
    ].filter(Boolean);
  }
  return [path.posix.join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
}

/** Join PATH lists in order, dropping repeats and empty entries. */
function joinPaths(lists, platform) {
  const sep = platform === 'win32' ? ';' : ':';
  const seen = new Set();
  const out = [];
  for (const entry of lists.flatMap((l) => (Array.isArray(l) ? l : String(l || '').split(sep)))) {
    const clean = entry.trim().replace(/^"|"$/g, '');
    const key = platform === 'win32' ? clean.toLowerCase().replace(/[\\/]+$/, '') : clean.replace(/(.)\/+$/, '$1');
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(sep);
}

function reg(key) {
  return new Promise((resolve) => {
    execFile(system('reg.exe'), ['query', key, '/v', 'Path'], { windowsHide: true, timeout: 5000 }, (e, out) => resolve(e ? '' : parseRegPath(String(out))));
  });
}

async function gameEnv({ env = process.env, platform = process.platform, home = require('node:os').homedir(), readReg = reg } = {}) {
  const out = {};
  let pathKey = 'PATH';
  for (const [k, v] of Object.entries(env)) {
    if (DROP.test(k)) continue;
    if (k.toLowerCase() === 'path') { pathKey = k; continue; }
    out[k] = v;
  }
  const fresh = platform === 'win32'
    ? (await Promise.all([
      readReg('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'),
      readReg('HKCU\\Environment'),
    ])).map((p) => expandWindows(p, env))
    : [];
  out[pathKey] = joinPaths([env[pathKey], ...fresh, knownFolders(platform, env, home)], platform);
  // Programs come from the PATH, not from the folder the game is working in.
  if (platform === 'win32') out.NoDefaultCurrentDirectoryInExePath = '1';
  return out;
}

module.exports = { expandWindows, gameEnv, joinPaths, knownFolders, parseRegPath };
