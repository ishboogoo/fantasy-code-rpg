'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Settings } = require('../src/settings');
const { available, create, inspect, proposal, validName } = require('../src/projects');

function temp(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-archive-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('recent shortcuts migrate, retain their order and stay on the shelf beyond the sixth entry', (t) => {
  const root = temp(t), file = path.join(root, 'settings.json');
  const dirs = Array.from({ length: 9 }, (_, i) => path.join(root, 'game' + i));
  fs.writeFileSync(file, JSON.stringify({ lang: 'ja', recent: [dirs[0], dirs[1], '', null, dirs[0], {}] }));
  const s = new Settings(file);
  assert.deepEqual(s.data.recent, dirs.slice(0, 2));
  assert.ok(s.edit(s.find(dirs[0]), 'pin'));
  for (const dir of dirs.slice(2)) s.remember(dir);
  const reload = new Settings(file);
  assert.equal(reload.data.lang, 'ja');
  assert.equal(reload.data.projects.length, 9);
  assert.deepEqual(reload.data.recent, dirs.slice(-6).reverse());
  assert.ok(reload.find(dirs[0]).pinned);
  reload.remember(dirs[0]);
  assert.ok(reload.find(dirs[0]).pinned);
  assert.equal(reload.data.recent[0], dirs[0]);
  assert.ok(reload.find(dirs[0]).opened);
});

test('archive, restore, find and remove change only shortcuts, including missing paths', (t) => {
  const root = temp(t), file = path.join(root, 'settings.json');
  const old = path.join(root, 'old'), moved = path.join(root, 'new'), other = path.join(root, 'other');
  fs.mkdirSync(moved);
  const marker = path.join(moved, 'hero.txt');
  fs.writeFileSync(marker, 'resting');
  const s = new Settings(file);
  s.remember(other); s.remember(old);
  const stale = s.find(old);
  assert.equal(inspect(old, {}).error, 'gone');
  assert.equal(new Settings(file).data.recent[0], old);
  assert.ok(s.edit(stale, 'archive'));
  assert.deepEqual(new Settings(file).data.recent, [other]);
  assert.ok(!s.edit(stale, 'pin'));
  assert.ok(!s.edit(s.find(old), 'locate', other));
  assert.ok(s.edit(s.find(old), 'locate', moved));
  assert.ok(s.find(moved).archived);
  assert.ok(s.edit(s.find(moved), 'archive'));
  assert.deepEqual(new Settings(file).data.recent, [moved, other]);
  s.forget(moved);
  assert.equal(new Settings(file).find(moved), undefined);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'resting');
});

test('a name is exactly one portable leaf, never a path', () => {
  for (const name of [null, 12, '', ' ', '..', '.', '.git', '.fcrpg', 'x.', 'x ', '../x', 'a/b', 'a\\b',
    'D:x', 'x:y', 'a?b', 'a\nb', 'CON', 'nul.txt', 'com2', 'lpt¹.js', '\u202egame', 'x'.repeat(81)]) {
    assert.equal(validName(name), false, String(name));
  }
  for (const title of ['Sky Forge', '空の鍛冶場', 'Sky.Forge', 'level-2']) assert.ok(validName(title));
});

test('creating a project requires an exact approved path and never overwrites an existing item', (t) => {
  const root = temp(t), limits = { home: root };
  assert.equal(inspect(root, limits).error, 'broad');
  assert.equal(proposal(root, 'Documents', limits).error, 'broad');
  assert.equal(proposal(null, 'Game', limits).error, 'noParent');
  assert.equal(proposal(root, '../Game', limits).error, 'invalidName');
  const { dir } = proposal(root, '空の鍛冶場', limits);
  assert.equal(dir, path.join(root, '空の鍛冶場'));
  assert.deepEqual(fs.readdirSync(root), []);
  assert.ok(create(root, 'Elsewhere', dir, limits).error);
  assert.deepEqual(create(root, '空の鍛冶場', dir, limits), { dir });
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(create(root, '空の鍛冶場', dir, limits).error, 'taken');
  const late = proposal(root, 'Late', limits);
  fs.writeFileSync(late.dir, 'belongs to the player');
  assert.equal(create(root, 'Late', late.dir, limits).error, 'taken');
  assert.equal(fs.readFileSync(late.dir, 'utf8'), 'belongs to the player');
  assert.equal(available(late.dir), false);
});

test('a new project cannot accidentally join an enclosing repository or guild', (t) => {
  const root = temp(t), child = path.join(root, 'orders', 'apps');
  fs.mkdirSync(child, { recursive: true });
  const { dir } = proposal(child, 'Shop', {});
  assert.ok(dir);
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: linked');
  assert.equal(create(child, 'Shop', dir, {}).error, 'nested');
  fs.mkdirSync(path.join(root, 'orders', '.fcrpg'));
  assert.equal(proposal(child, 'Shop', {}).error, 'nested');
  assert.equal(fs.existsSync(dir), false);
});

test('a switched parent link cannot redirect a confirmed creation', (t) => {
  const root = temp(t), link = path.join(root, 'chosen'), first = path.join(root, 'one'), next = path.join(root, 'two');
  fs.mkdirSync(first); fs.mkdirSync(next);
  fs.symlinkSync(first, link, 'junction');
  const { dir } = proposal(link, 'Shop', {});
  assert.equal(dir, path.join(first, 'Shop'));
  fs.unlinkSync(link);
  fs.symlinkSync(next, link, 'junction');
  assert.equal(create(link, 'Shop', dir, {}).error, 'noParent');
  assert.deepEqual(fs.readdirSync(first), []);
  assert.deepEqual(fs.readdirSync(next), []);
});
