'use strict';
// Checks on the folder a player picks, and the one thing battles need from it: save points (Git).
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function run(cmd, args, { cwd, env, timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, env, timeout, windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: !error, out: String(stdout || '').trim(), err: String(stderr || '').trim() }));
  });
}

/** A folder heroes should never be let loose in: a whole drive, the home folder or a system folder. */
function tooBroad(dir, { platform = process.platform, home, env = process.env }) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const same = (a, b) => (platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const inside = (child, parent) => { const r = p.relative(parent, child); return r === '' || (!r.startsWith('..') && !p.isAbsolute(r)); };
  const full = p.resolve(dir);
  if (same(full, p.parse(full).root)) return true;
  if (home && (same(full, p.resolve(home)) || inside(p.resolve(home), full))) return true;
  if (home && ['Desktop', 'Documents', 'Downloads', 'AppData', '.claude', '.ssh'].some((n) => same(full, p.join(p.resolve(home), n)))) return true;
  const system = platform === 'win32' ? [env.SystemRoot || 'C:\\Windows', env.ProgramFiles || 'C:\\Program Files', env['ProgramFiles(x86)']].filter(Boolean) : ['/etc', '/usr', '/bin', '/System', '/Library'];
  return system.some((s) => inside(full, p.resolve(s)));
}

/**
 * Is Git ready? On Windows heroes also need the Git Bash that comes with Git for Windows:
 * Claude Code runs the Gatekeeper's check in it before every tool a hero uses.
 */
async function gitStatus(env, { platform = process.platform, exists = fs.existsSync, exec = run } = {}) {
  const v = await exec('git', ['--version'], { env, timeout: 10_000 });
  if (!v.ok) return { status: 'missing' };
  if (platform === 'win32') {
    const w = await exec('where.exe', ['git'], { env, timeout: 10_000 });
    const bash = w.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).some((git) => {
      let dir = path.win32.dirname(git);
      for (let i = 0; i < 3; i++) {
        dir = path.win32.dirname(dir);
        if (exists(path.win32.join(dir, 'bin', 'bash.exe'))) return true;
      }
      return false;
    });
    if (!bash) return { status: 'no-bash' };
  }
  return { status: 'ready', version: v.out.replace(/^git version /, '') };
}

/** 'ready' (has a commit), 'empty' (Git folder with no commit yet) or 'none' (not a Git folder). */
async function savePoints(dir, env) {
  if ((await run('git', ['rev-parse', '--verify', 'HEAD'], { cwd: dir, env })).ok) return 'ready';
  return (await run('git', ['rev-parse', '--git-dir'], { cwd: dir, env })).ok ? 'empty' : 'none';
}

const SECRETS = ['.env', '.env.*', '*.pem', '*.key', 'secrets.env'];
// Left out when the app turns Git on for a folder. This goes in .git/info/exclude, so none of the player's files change.
const LEAVE_OUT = ['.fcrpg/', 'node_modules/', '.venv/', 'venv/', '__pycache__/', 'dist/', 'build/', '.next/', '.DS_Store', 'Thumbs.db', ...SECRETS];
// Files that usually hold passwords never go into a save point the app makes, whatever the project ignores.
const ALL_BUT_SECRETS = ['--', '.', ...['.fcrpg/**', ...SECRETS].map((f) => `:(exclude,glob)**/${f}`)];

async function must(dir, env, ...args) {
  const r = await run('git', args, { cwd: dir, env, timeout: 300_000 });
  if (!r.ok) throw new Error(r.err || `git ${args[0]} failed`);
  return r.out;
}

/** Has the player changed files since the last save point? Heroes only see what's in it. */
async function unsaved(dir, env) {
  const r = await run('git', ['status', '--porcelain', ...ALL_BUT_SECRETS], { cwd: dir, env });
  return r.ok && r.out !== '';
}

/** Save the folder as it is now (a normal commit on the current branch). Nothing is uploaded anywhere. */
async function makeSavePoint(dir, env, message = 'Save point (Fantasy Code RPG)') {
  await must(dir, env, 'add', '-A', ...ALL_BUT_SECRETS);
  await must(dir, env, '-c', 'user.name=Fantasy Code RPG', '-c', 'user.email=fcrpg@localhost', '-c', 'commit.gpgsign=false',
    'commit', '-q', '--allow-empty', '-m', message);
}

/** Turn on Git in the folder and make the first save point. */
async function startSavePoints(dir, env) {
  if ((await savePoints(dir, env)) === 'none') await must(dir, env, 'init', '-q');
  const info = path.join(path.resolve(dir, await must(dir, env, 'rev-parse', '--git-dir')), 'info');
  fs.mkdirSync(info, { recursive: true });
  const file = path.join(info, 'exclude');
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const add = LEAVE_OUT.filter((l) => !now.split(/\r?\n/).includes(l));
  if (add.length) fs.writeFileSync(file, `${now}${now && !now.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`);
  await makeSavePoint(dir, env, 'First save point (Fantasy Code RPG)');
}

module.exports = { gitStatus, makeSavePoint, savePoints, startSavePoints, tooBroad, unsaved };
