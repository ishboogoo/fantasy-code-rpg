'use strict';
// Checks on the parts that aren't run here: words, page, commands and packaging.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LINK, pickPort } = require('../src/game');
const { Settings } = require('../src/settings');
const { COMMANDS, LINKS, windowArgs } = require('../src/tools');
const { WORDS, say } = require('../src/shell/words');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

test('every word is there in English and Japanese, with the same blanks, and every word used exists', () => {
  const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort();
  for (const [key, pair] of Object.entries(WORDS)) {
    assert.equal(pair.length, 2, key);
    assert.ok(pair[0] && pair[1], key);
    assert.deepEqual(blanks(pair[0]), blanks(pair[1]), key);
  }
  const script = read('src', 'main.js') + read('src', 'shell', 'shell.js') + read('src', 'shell', 'archive.js');
  const used = [...script.matchAll(/\b(?:t|tell)\('(\w+)'(?:, '(\w+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  assert.ok(used.length > 30);
  for (const key of used) assert.ok(WORDS[key], key);
  assert.equal(say('ja', 'version', { v: '1.2.3' }), 'バージョン 1.2.3');
});

test('finds the game\'s link in what `fcrpg play` prints, and only on this computer', () => {
  assert.equal(`║ http://127.0.0.1:47470/?t=${'a1'.repeat(16)}   ║`.match(LINK)[1], '47470');
  assert.equal(`http://192.168.0.2:47470/?t=${'a1'.repeat(16)}`.match(LINK), null);
});

test('keeps a steady port, and steps aside when it is taken', async () => {
  assert.equal(await pickPort([1, 2, 3], async () => true), 1);
  assert.equal(await pickPort([1, 2, 3], async (p) => p === 3), 3);
  assert.equal(await pickPort([1], async () => false), 0);
});

test('a locked window-size preference cannot interrupt close or mask project errors', () => {
  const file = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'fcrpg-size-')), 'settings.json');
  const s = new Settings(file);
  s.remember('project');
  s.rememberSize([900, 600]);
  let writes = 0;
  s.set = () => { writes++; throw Object.assign(new Error('busy'), { code: 'EBUSY' }); };
  s.rememberSize([900, 600]);
  assert.equal(writes, 0);
  s.rememberSize([1100, 740]);
  assert.equal(writes, 1);
  assert.throws(() => s.forget('project'), { code: 'EBUSY' });
  assert.deepEqual(new Settings(file).data, s.data);
  assert.deepEqual(s.data.size, [900, 600]);
  assert.deepEqual(s.data.recent, ['project']);
});

test('settings survive a damaged file and keep the newest projects first', () => {
  const file = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'fcrpg-set-')), 'settings.json');
  fs.writeFileSync(file, '{broken');
  const s = new Settings(file);
  for (const d of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'b']) s.remember(d);
  assert.deepEqual(new Settings(file).data.recent, ['b', 'g', 'f', 'e', 'd', 'c']);
  s.forget('b');
  assert.equal(new Settings(file).data.recent[0], 'g');
});

test('the commands the app can open are fixed, plain, and the ones the game itself recommends', () => {
  assert.deepEqual(COMMANDS.login, { win32: 'claude auth login', other: 'claude auth login' });
  for (const c of Object.values(COMMANDS)) assert.doesNotMatch(c.win32, /[&|<>^%"]/); // nothing cmd.exe would read as more than one command
  assert.equal(windowArgs('claude auth login').at(-1), 'claude auth login');
  for (const l of Object.values(LINKS)) assert.match(l, /^https:\/\/(git-scm\.com|code\.claude\.com)\//);
});

test('the pictures and font on the start page are where the game keeps them', () => {
  for (const f of read('src', 'shell', 'shell.js').matchAll(/art\}\/([\w.-]+)`/g)) assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'assets', 'scenes', f[1])), f[1]);
  assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'src', 'web', 'fonts', 'dotgothic16.css')));
});

test('no program is started by its bare name', () => {
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'src')).filter((n) => n.endsWith('.js'))) {
    // `ps` is only for macOS and Linux, where the current folder is never searched.
    for (const m of read('src', f).matchAll(/\b(?:spawn|execFile|run|exec)\('([^']+)'/g)) assert.equal(m[1], 'ps', `${f} starts ${m[1]}`);
  }
});

test('the window stays locked down', () => {
  const main = read('src', 'main.js');
  assert.equal((main.match(/new (?:BrowserWindow|WebContentsView)\(/g) || []).length, 2);
  assert.equal((main.match(/contextIsolation: true, nodeIntegration: false, sandbox: true/g) || []).length, 2);
  assert.equal((main.match(/preload:/g) || []).length, 1, 'only the app\'s own page gets the preload');
  const yml = read('electron-builder.yml');
  for (const off of ['runAsNode', 'enableNodeOptionsEnvironmentVariable', 'enableNodeCliInspectArguments']) assert.match(yml, new RegExp(`${off}: false`));
  assert.match(read('src', 'shell', 'index.html'), /default-src 'none'; script-src 'self'/);
});

test('the npm package stays free of the app and of dependencies', () => {
  const pkg = JSON.parse(read('..', 'package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.ok(!pkg.files.some((f) => f.includes('desktop')));
});
