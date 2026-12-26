'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { gitStatus, makeSavePoint, savePoints, startSavePoints, tooBroad, unsaved } = require('../src/folders');

const env = process.env;
const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-desk-')));

test('whole drives, home and system folders are too broad', () => {
  const win = { platform: 'win32', home: 'C:\\Users\\Mai', env: {} };
  for (const d of ['C:\\', 'D:\\', 'C:\\Users', 'c:\\users\\mai', 'C:\\Users\\Mai\\Documents', 'C:\\Windows\\System32', 'C:\\Program Files\\App']) assert.equal(tooBroad(d, win), true, d);
  for (const d of ['C:\\Users\\Mai\\Documents\\game', 'D:\\code', 'C:\\Users\\Maiko\\x']) assert.equal(tooBroad(d, win), false, d);
  const mac = { platform: 'darwin', home: '/Users/mai', env: {} };
  assert.equal(tooBroad('/Users/mai', mac), true);
  assert.equal(tooBroad('/Users/mai/code/game', mac), false);
});

test('on Windows, Git counts as ready only with Git Bash, which the Gatekeeper runs in', async () => {
  const exec = async (cmd) => (cmd === 'git' ? { ok: true, out: 'git version 2.51.0' } : { ok: true, out: 'C:\\Program Files\\Git\\cmd\\git.exe' });
  const seen = (f) => f === 'C:\\Program Files\\Git\\bin\\bash.exe';
  assert.deepEqual(await gitStatus({}, { platform: 'win32', exec, exists: seen }), { status: 'ready', version: '2.51.0' });
  assert.deepEqual(await gitStatus({}, { platform: 'win32', exec, exists: () => false }), { status: 'no-bash' });
  assert.deepEqual(await gitStatus({}, { platform: 'win32', exec: async () => ({ ok: false, out: '' }) }), { status: 'missing' });
});

test('turning on save points saves the files, leaves out passwords, and changes nothing the player has', async () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, 'app.js'), 'x');
  fs.writeFileSync(path.join(dir, '.env'), 'KEY=secret');
  fs.mkdirSync(path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'node_modules', 'big.js'), 'x');
  const before = fs.readdirSync(dir).sort();
  assert.equal(await savePoints(dir, env), 'none');
  await startSavePoints(dir, env);
  assert.equal(await savePoints(dir, env), 'ready');
  assert.equal(git(dir, 'ls-files'), 'app.js');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f !== '.git').sort(), before);
  assert.equal(await unsaved(dir, env), false);
});

test('later changes are noticed and saved, still without passwords, even in a repository that forgot to ignore them', async () => {
  const dir = temp();
  git(dir, 'init', '-q');
  assert.equal(await savePoints(dir, env), 'empty');
  fs.writeFileSync(path.join(dir, 'a.txt'), '1');
  await makeSavePoint(dir, env);
  fs.mkdirSync(path.join(dir, 'server'));
  fs.writeFileSync(path.join(dir, 'server', '.env.local'), 'KEY=secret');
  assert.equal(await unsaved(dir, env), false);
  fs.writeFileSync(path.join(dir, 'a.txt'), '2');
  assert.equal(await unsaved(dir, env), true);
  await makeSavePoint(dir, env);
  assert.equal(git(dir, 'ls-files'), 'a.txt');
  assert.equal(await unsaved(dir, env), false);
});
