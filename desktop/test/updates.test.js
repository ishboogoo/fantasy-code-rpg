'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Updates, newer } = require('../src/updates');

function setUp({ busy = false, autoInstall = true } = {}) {
  const u = Object.assign(new EventEmitter(), { calls: [], checkForUpdates: async () => { u.calls.push('check'); }, quitAndInstall: (...a) => u.calls.push(['install', ...a]) });
  const at = { busy };
  const updates = new Updates({
    autoInstall,
    currentVersion: () => '0.4.0',
    latest: async () => ({ version: '0.5.0', url: 'https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0' }),
    load: () => u,
    busy: async () => at.busy,
    beforeInstall: async () => { u.calls.push('stop game'); },
    verify: () => ({ ok: true }),
  });
  return { u, at, updates };
}

test('until the app is signed, a newer release is only a notice with a link', async () => {
  const { u, updates } = setUp({ autoInstall: false });
  await updates.check();
  assert.deepEqual(updates.state, { status: 'available', version: '0.5.0', percent: 0, url: 'https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0' });
  assert.equal(await updates.install(), 'nothing');
  assert.deepEqual(u.calls, []);
});

test('notify-only stays quiet when this copy is already the latest', async () => {
  const updates = new Updates({
    autoInstall: false,
    currentVersion: () => '0.5.0',
    latest: async () => ({ version: '0.5.0', url: 'https://github.com/ishboogoo/fantasy-code-rpg/releases/tag/v0.5.0' }),
  });
  await updates.check();
  assert.equal(updates.state.status, 'current');
});

test('a new version downloads by itself and waits', async () => {
  const { u, updates } = setUp();
  await updates.check();
  u.emit('update-available', { version: '0.5.0' });
  u.emit('download-progress', { percent: 41.6 });
  assert.equal(updates.state.status, 'downloading');
  assert.equal(updates.state.percent, 42);
  u.emit('update-downloaded', { version: '0.5.0', downloadedFile: 'Setup.exe' });
  assert.equal(updates.state.status, 'ready');
  assert.deepEqual(u.calls, ['check']);
  assert.equal(u.autoInstallOnAppQuit, true);
});

test('never installs during a battle; afterwards the game stops first', async () => {
  const { u, at, updates } = setUp({ busy: true });
  assert.equal(await updates.install(), 'nothing');
  await updates.check();
  u.emit('update-downloaded', { version: '0.5.0', downloadedFile: 'Setup.exe' });
  assert.equal(await updates.install(), 'busy');
  assert.deepEqual(u.calls, ['check']);
  at.busy = false;
  assert.equal(await updates.install(), 'installing');
  assert.deepEqual(u.calls, ['check', 'stop game', ['install', true, true]]);
});

test('a downloaded file that fails the signature check is not offered', async () => {
  const { u, updates } = setUp();
  updates.verify = () => { throw new Error('bad-signature'); };
  await updates.check();
  u.emit('update-downloaded', { version: '0.5.0', downloadedFile: 'Setup.exe' });
  assert.equal(updates.state.status, 'error');
  assert.equal(await updates.install(), 'nothing');
});

test('a release without an app yet is not an error; no internet is; a finished download survives both', async () => {
  const { u, updates } = setUp();
  u.checkForUpdates = async () => { throw Object.assign(new Error('Cannot find latest.yml'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }); };
  await updates.check();
  assert.equal(updates.state.status, 'current');
  u.checkForUpdates = async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); };
  await updates.check();
  assert.equal(updates.state.status, 'error');
  u.emit('update-downloaded', { version: '0.5.0', downloadedFile: 'Setup.exe' });
  u.emit('error', new Error('net::ERR'));
  assert.equal(updates.state.status, 'ready');
});

test('a copy that can\'t update itself says so', async () => {
  const updates = new Updates({ autoInstall: true, load: () => null, busy: async () => false, beforeInstall: async () => {} });
  await updates.check();
  assert.equal(updates.state.status, 'off');
});

test('version compare only accepts plain x.y.z', () => {
  assert.equal(newer('0.5.0', '0.4.0'), true);
  assert.equal(newer('v0.4.0', '0.4.0'), false);
  assert.equal(newer('0.4.0', '0.5.0'), false);
  assert.equal(newer('latest', '0.4.0'), false);
});
