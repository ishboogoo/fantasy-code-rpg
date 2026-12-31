'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Git, findOnPath } = require('../src/git');
const { gitStatus, makeSavePoint, savePoints, startSavePoints, tooBroad, unsaved } = require('../src/folders');

const env = process.env;
const REAL = findOnPath('git', env);
const safe = new Git(REAL, env);
const git = (dir, ...a) => execFileSync(REAL, a, { cwd: dir, encoding: 'utf8' }).trim();
const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-desk-')));

test('whole drives, home and system folders are too broad', () => {
  const win = { platform: 'win32', home: 'C:\\Users\\Mai', env: {} };
  for (const d of ['C:\\', 'D:\\', 'C:\\Users', 'c:\\users\\mai', 'C:\\Users\\Mai\\Documents', 'C:\\Windows\\System32', 'C:\\Program Files\\App']) assert.equal(tooBroad(d, win), true, d);
  for (const d of ['C:\\Users\\Mai\\Documents\\game', 'D:\\code', 'C:\\Users\\Maiko\\x']) assert.equal(tooBroad(d, win), false, d);
  const mac = { platform: 'darwin', home: '/Users/mai', env: {} };
  assert.equal(tooBroad('/Users/mai', mac), true);
  assert.equal(tooBroad('/Users/mai/code/game', mac), false);
});

test('OneDrive, and Desktop and Documents wherever Windows keeps them, are too broad; one project inside is fine', () => {
  const at = { platform: 'win32', home: 'C:\\Users\\Mai', env: { OneDrive: 'C:\\Users\\Mai\\OneDrive', OneDriveCommercial: 'D:\\OneDrive - Dance Co' }, known: ['E:\\Moved\\Documents', null] };
  for (const d of ['C:\\Users\\Mai\\OneDrive', 'c:\\users\\mai\\onedrive\\desktop', 'C:\\Users\\Mai\\OneDrive\\ドキュメント', 'C:\\Users\\Mai\\OneDrive\\デスクトップ', 'D:\\OneDrive - Dance Co', 'D:\\OneDrive - Dance Co\\Documents', 'E:\\Moved\\Documents', 'E:\\Moved']) assert.equal(tooBroad(d, at), true, d);
  for (const d of ['C:\\Users\\Mai\\OneDrive\\ドキュメント\\game', 'D:\\OneDrive - Dance Co\\site', 'E:\\Moved\\Documents\\game', 'C:\\Users\\Mai\\OneDrive\\Desktop\\my game']) assert.equal(tooBroad(d, at), false, d);
  assert.equal(tooBroad('C:\\Users\\Mai\\OneDrive', { platform: 'win32', home: 'C:\\Users\\Mai', env: {} }), true, 'even when the environment does not name it');
});

test('Git is taken from the PATH by its full path, never from the current folder', () => {
  const at = (exists) => ({ platform: 'win32', exists: (f) => exists.includes(f) });
  const PATH = ';.;tools;C:\\Windows;C:\\Program Files\\Git\\cmd';
  assert.equal(findOnPath('git', { Path: PATH }, at(['git.exe', 'tools\\git.exe', 'C:\\Program Files\\Git\\cmd\\git.exe'])), 'C:\\Program Files\\Git\\cmd\\git.exe');
  assert.equal(findOnPath('git', { Path: PATH }, at(['git.exe'])), null);
  assert.equal(findOnPath('git', { PATH: '/opt/x:/usr/bin' }, { platform: 'linux', exists: (f) => f === '/usr/bin/git' }), '/usr/bin/git');
});

test('on Windows, Git counts as ready only with Git Bash, which the Gatekeeper runs in', async () => {
  const at = { platform: 'win32', find: () => 'C:\\Program Files\\Git\\cmd\\git.exe' };
  assert.equal((await gitStatus({}, { ...at, exists: (f) => f === 'C:\\Program Files\\Git\\bin\\bash.exe' })).status, 'ready');
  assert.equal((await gitStatus({}, { ...at, exists: () => false })).status, 'no-bash');
  assert.equal((await gitStatus({}, { ...at, find: () => null })).status, 'missing');
});

test('a project with filters of its own is left to the player\'s Git tool, and nothing is saved', async () => {
  const dir = temp();
  git(dir, 'init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), '1');
  await makeSavePoint(dir, safe);
  git(dir, 'config', 'filter.own.clean', 'cat');
  fs.writeFileSync(path.join(dir, 'a.txt'), '2');
  assert.equal(await unsaved(dir, safe), true);
  await assert.rejects(makeSavePoint(dir, safe), /Git tool you normally use/);
  assert.equal(git(dir, 'rev-list', '--count', 'HEAD'), '1');
});

test('an empty new project gets its own first save point', async () => {
  const dir = temp();
  await startSavePoints(dir, safe);
  assert.equal(await savePoints(dir, safe), 'ready');
  assert.equal(git(dir, 'ls-tree', '-r', '--name-only', 'HEAD'), '');
});

test('a staged version survives separate edits to the same file, even a return to the original', async () => {
  const dir = temp(), file = path.join(dir, 'note.txt');
  fs.writeFileSync(file, 'original');
  await startSavePoints(dir, safe);
  fs.writeFileSync(file, 'staged version');
  git(dir, 'add', 'note.txt');
  for (const later of ['another draft', 'original']) {
    fs.writeFileSync(file, later);
    await assert.rejects(makeSavePoint(dir, safe), { code: 'MIXED_EDITS' });
    assert.equal(git(dir, 'show', ':note.txt'), 'staged version');
    assert.equal(fs.readFileSync(file, 'utf8'), later);
    assert.equal(git(dir, 'rev-list', '--count', 'HEAD'), '1');
  }
});

test('saving one project leaves staged sibling changes and excluded files out of the commit', async () => {
  const dir = temp(), shop = path.join(dir, 'apps', 'shop'), account = path.join(dir, 'apps', 'account');
  fs.mkdirSync(shop, { recursive: true });
  fs.mkdirSync(account, { recursive: true });
  fs.writeFileSync(path.join(account, 'a.txt'), 'original');
  fs.writeFileSync(path.join(shop, 'old.txt'), 'remove me');
  await startSavePoints(dir, safe);
  fs.writeFileSync(path.join(account, 'a.txt'), 'staged only');
  fs.writeFileSync(path.join(shop, '.env'), 'private example');
  git(dir, 'add', '-f', 'apps/account/a.txt', 'apps/shop/.env');
  fs.writeFileSync(path.join(account, 'a.txt'), 'later work');
  fs.unlinkSync(path.join(shop, 'old.txt'));
  fs.writeFileSync(path.join(shop, 'new.txt'), 'approved');
  await makeSavePoint(shop, safe);
  assert.equal(git(dir, 'diff', 'HEAD~', 'HEAD', '--name-only'), 'apps/shop/new.txt\napps/shop/old.txt');
  assert.equal(git(dir, 'diff', '--cached', '--name-only'), 'apps/account/a.txt\napps/shop/.env');
  assert.equal(git(dir, 'show', ':apps/account/a.txt'), 'staged only');
  assert.equal(fs.readFileSync(path.join(account, 'a.txt'), 'utf8'), 'later work');
  // Also preserve the index when there is nothing in the chosen folder to save.
  await makeSavePoint(shop, safe);
  assert.equal(git(dir, 'diff', 'HEAD~', 'HEAD', '--name-only'), '');
  assert.equal(git(dir, 'diff', '--cached', '--name-only'), 'apps/account/a.txt\napps/shop/.env');
});

test('turning on save points saves the files, leaves out passwords, and changes nothing the player has', async () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, 'app.js'), 'x');
  fs.writeFileSync(path.join(dir, '.env'), 'KEY=secret');
  fs.mkdirSync(path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'node_modules', 'big.js'), 'x');
  const before = fs.readdirSync(dir).sort();
  assert.equal(await savePoints(dir, safe), 'none');
  await startSavePoints(dir, safe);
  assert.equal(await savePoints(dir, safe), 'ready');
  assert.equal(git(dir, 'ls-files'), 'app.js');
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f !== '.git').sort(), before);
  assert.equal(await unsaved(dir, safe), false);
});

test('later changes are noticed and saved, still without passwords, even in a repository that forgot to ignore them', async () => {
  const dir = temp();
  git(dir, 'init', '-q');
  assert.equal(await savePoints(dir, safe), 'empty');
  fs.writeFileSync(path.join(dir, 'a.txt'), '1');
  await makeSavePoint(dir, safe);
  fs.mkdirSync(path.join(dir, 'server'));
  fs.writeFileSync(path.join(dir, 'server', '.env.local'), 'KEY=secret');
  assert.equal(await unsaved(dir, safe), false);
  fs.writeFileSync(path.join(dir, 'a.txt'), '2');
  assert.equal(await unsaved(dir, safe), true);
  await makeSavePoint(dir, safe);
  assert.equal(git(dir, 'ls-files'), 'a.txt');
  assert.equal(await unsaved(dir, safe), false);
});
