'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { expandWindows, gameEnv, joinPaths, parseRegPath } = require('../src/env');

test('reads Path from the registry and fills in %NAMES%', () => {
  const out = '\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin;C:\\Tools\r\n\r\n';
  assert.equal(expandWindows(parseRegPath(out), { UserProfile: 'C:\\Users\\Mai' }), 'C:\\Users\\Mai\\bin;C:\\Tools');
  assert.equal(parseRegPath('ERROR: not found'), '');
});

test('a tool installed a minute ago is found: fresh PATH, known folders, no repeats', async () => {
  const env = { Path: 'C:\\Windows;C:\\Tools\\', LOCALAPPDATA: 'C:\\Users\\Mai\\AppData\\Local', APPDATA: 'C:\\Users\\Mai\\AppData\\Roaming', ProgramFiles: 'C:\\Program Files' };
  const out = await gameEnv({ env, platform: 'win32', home: 'C:\\Users\\Mai', readReg: async (k) => (k.startsWith('HKCU') ? 'c:\\tools;D:\\New' : '') });
  const list = out.Path.split(';');
  assert.deepEqual(list.slice(0, 3), ['C:\\Windows', 'C:\\Tools\\', 'D:\\New']);
  assert.ok(list.includes('C:\\Users\\Mai\\.local\\bin'));
  assert.ok(list.includes('C:\\Program Files\\Git\\cmd'));
  assert.equal(out.NoDefaultCurrentDirectoryInExePath, '1');
});

test('the game never inherits Electron or Node switches, or another battle\'s hero', async () => {
  const env = { PATH: '/bin', ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--inspect', FCRPG_CHARACTER: 'aria', FCRPG_TIMEOUT_MS: '5', HOME: '/home/mai' };
  const out = await gameEnv({ env, platform: 'linux', home: '/home/mai' });
  assert.deepEqual(Object.keys(out).sort(), ['FCRPG_TIMEOUT_MS', 'HOME', 'PATH']);
  assert.equal(joinPaths(['/bin:/bin/', '', '/usr/bin'], 'linux'), '/bin:/usr/bin');
});
