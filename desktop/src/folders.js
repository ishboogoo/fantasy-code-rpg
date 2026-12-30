'use strict';
// Checks on the folder a player picks, and the one thing battles need from it: save points (Git).
const fs = require('node:fs');
const path = require('node:path');
const { Git, findOnPath } = require('./git');

// The folders everything lands in. OneDrive moves some of them, and Windows names them in the player's language.
const CATCH_ALL = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'AppData', 'デスクトップ', 'ドキュメント', 'ダウンロード', '書類', '.claude', '.ssh'];

/**
 * A folder heroes should never be let loose in: a whole drive, the home folder, OneDrive, Desktop,
 * Documents and the like, or a system folder. One project's folder inside them is fine.
 * @param known where this computer really keeps those folders (Windows and macOS can tell)
 */
function tooBroad(dir, { platform = process.platform, home, env = process.env, known = [] }) {
  const win = platform === 'win32';
  const p = win ? path.win32 : path.posix;
  const plain = (d) => { const r = p.resolve(d); return (win ? r.toLowerCase() : r).normalize('NFC'); };
  const inside = (child, parent) => { const r = p.relative(parent, child); return r === '' || (!r.startsWith('..') && !p.isAbsolute(r)); };
  const full = plain(dir);
  if (full === plain(p.parse(p.resolve(dir)).root)) return true;
  const get = (name) => env[Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase())];
  const clouds = win ? ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial'].map(get).filter(Boolean) : [];
  if (home && win) clouds.push(p.join(home, 'OneDrive'));
  const roots = [home, ...clouds].filter(Boolean);
  const broad = [...roots, ...roots.flatMap((r) => CATCH_ALL.map((n) => p.join(r, n))), ...known.filter(Boolean)].map(plain);
  // The folder itself, or anything that contains one of them (such as C:\\Users).
  if (broad.some((b) => inside(b, full))) return true;
  const system = win ? [get('SystemRoot') || 'C:\\Windows', get('ProgramFiles') || 'C:\\Program Files', get('ProgramFiles(x86)'), get('ProgramData')].filter(Boolean) : ['/etc', '/usr', '/bin', '/System', '/Library'];
  return system.some((s) => inside(full, plain(s)));
}

/**
 * Is Git ready? On Windows heroes also need the Git Bash that comes with Git for Windows:
 * Claude Code runs the Gatekeeper's check in it before every tool a hero uses.
 */
async function gitStatus(env, { platform = process.platform, exists = fs.existsSync, find = findOnPath } = {}) {
  const file = find('git', env);
  if (!file) return { status: 'missing' };
  if (platform === 'win32') {
    let dir = path.win32.dirname(file), bash = false;
    for (let i = 0; i < 3 && !bash; i++) {
      dir = path.win32.dirname(dir);
      bash = exists(path.win32.join(dir, 'bin', 'bash.exe'));
    }
    if (!bash) return { status: 'no-bash' };
  }
  return { status: 'ready', git: new Git(file, env) };
}

/** 'ready' (has a commit), 'empty' (Git folder with no commit yet) or 'none' (not a Git folder). */
async function savePoints(dir, git) {
  if ((await git.run(dir, ['rev-parse', '--verify', 'HEAD'])).ok) return 'ready';
  return (await git.run(dir, ['rev-parse', '--git-dir'])).ok ? 'empty' : 'none';
}

const SECRETS = ['.env', '.env.*', '*.pem', '*.key', 'secrets.env'];
// Left out when the app turns Git on for a folder. This goes in .git/info/exclude, so none of the player's files change.
const LEAVE_OUT = ['.fcrpg/', 'node_modules/', '.venv/', 'venv/', '__pycache__/', 'dist/', 'build/', '.next/', '.DS_Store', 'Thumbs.db', ...SECRETS];
// Files that usually hold passwords never go into a save point the app makes, whatever the project ignores.
const ALL_BUT_SECRETS = ['--', '.', ...['.fcrpg/**', ...SECRETS].map((f) => `:(exclude,glob)**/${f}`)];

async function must(git, dir, args) {
  const r = await git.run(dir, args);
  if (!r.ok) throw new Error(r.err || `git ${args[0]} failed`);
  return r.out;
}

/** Has the player changed files since the last save point? Heroes only see what's in it. */
async function unsaved(dir, git) {
  const r = await git.quiet(dir, ['status', '--porcelain', '--ignore-submodules=all', ...ALL_BUT_SECRETS]);
  return r.ok && r.out !== '';
}

/**
 * Save the folder as it is now (a normal commit on the current branch). Nothing is uploaded anywhere.
 * A project with filters of its own is left to the player's Git tool, which knows how to use them.
 */
async function makeSavePoint(dir, git, message = 'Save point (Fantasy Code RPG)') {
  const own = await git.ownFilters(dir);
  if (own.length) throw new Error(`This project changes files as it saves them, with Git filters of its own (${own.join(', ')}). Save your changes with the Git tool you normally use, then open the project again.`);
  // A partial commit still replaces the selected paths in Git's index. Don't
  // overwrite a separately staged version. v2 preserves both status columns
  // when command output is trimmed. NUL separates paths even with newlines.
  const status = await must(git, dir, ['status', '--porcelain=v2', '-z', '--no-renames', '--untracked-files=no', ...ALL_BUT_SECRETS]);
  if (status.split('\0').some((line) => /^(?:u |1 [^.][^.])/.test(line))) {
    throw Object.assign(new Error('Review staged and unsaved edits in Git before creating a save point.'), { code: 'MIXED_EDITS' });
  }
  await must(git, dir, ['add', '-A', ...ALL_BUT_SECRETS]);
  // A plain commit would include anything the player staged elsewhere, including
  // excluded files. --only also works without paths for an empty first save.
  const changes = await must(git, dir, ['diff', '--cached', '--name-only', '-z', ...ALL_BUT_SECRETS]);
  await must(git, dir, ['-c', 'user.name=Fantasy Code RPG', '-c', 'user.email=fcrpg@localhost',
    'commit', '-q', '--only', '--allow-empty', '-m', message, ...(changes ? ALL_BUT_SECRETS : [])]);
}

/** Turn on Git in the folder and make the first save point. */
async function startSavePoints(dir, git) {
  if ((await savePoints(dir, git)) === 'none') await must(git, dir, ['init', '-q', '--template=']);
  const info = path.join(path.resolve(dir, await must(git, dir, ['rev-parse', '--git-dir'])), 'info');
  fs.mkdirSync(info, { recursive: true });
  const file = path.join(info, 'exclude');
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const add = LEAVE_OUT.filter((l) => !now.split(/\r?\n/).includes(l));
  if (add.length) fs.writeFileSync(file, `${now}${now && !now.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`);
  await makeSavePoint(dir, git, 'First save point (Fantasy Code RPG)');
}

module.exports = { gitStatus, makeSavePoint, savePoints, startSavePoints, tooBroad, unsaved };
