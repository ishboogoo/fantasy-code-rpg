'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Updates } = require('../src/updates');

function setUp({ busy = false } = {}) {
  const u = Object.assign(new EventEmitter(), { calls: [], checkForUpdates: async () => { u.calls.push('check'); }, quitAndInstall: (...a) => u.calls.push(['install', ...a]) });
  const at = { busy };
  const updates = new Updates({ load: () => u, busy: async () => at.busy, beforeInstall: async () => { u.calls.push('stop game'); } });
  return { u, at, updates };
}

test('a new version downloads by itself and waits', async () => {
  const { u, updates } = setUp();
  await updates.check();
  u.emit('update-available', { version: '0.5.0' });
  u.emit('download-progress', { percent: 41.6 });
  assert.deepEqual(updates.state, { status: 'downloading', version: '0.5.0', percent: 42 });
  u.emit('update-downloaded', { version: '0.5.0' });
  assert.equal(updates.state.status, 'ready');
  assert.deepEqual(u.calls, ['check']);
  assert.equal(u.autoInstallOnAppQuit, true);
});

test('never installs during a battle; afterwards the game stops first', async () => {
  const { u, at, updates } = setUp({ busy: true });
  assert.equal(await updates.install(), 'nothing');
  await updates.check();
  u.emit('update-downloaded', { version: '0.5.0' });
  assert.equal(await updates.install(), 'busy');
  assert.deepEqual(u.calls, ['check']);
  at.busy = false;
  assert.equal(await updates.install(), 'installing');
  assert.deepEqual(u.calls, ['check', 'stop game', ['install', true, true]]);
});

test('a release without an app yet is not an error; no internet is; a finished download survives both', async () => {
  const { u, updates } = setUp();
  u.checkForUpdates = async () => { throw Object.assign(new Error('Cannot find latest.yml'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }); };
  await updates.check();
  assert.equal(updates.state.status, 'current');
  u.checkForUpdates = async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); };
  await updates.check();
  assert.equal(updates.state.status, 'error');
  u.emit('update-downloaded', { version: '0.5.0' });
  u.emit('error', new Error('net::ERR'));
  assert.equal(updates.state.status, 'ready');
});

test('a copy that can\'t update itself says so', async () => {
  const updates = new Updates({ load: () => null, busy: async () => false, beforeInstall: async () => {} });
  await updates.check();
  assert.equal(updates.state.status, 'off');
});
