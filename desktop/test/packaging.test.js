'use strict';
// The Windows installer does not exercise the archiver or native rebuild path.
// Check the actual copies selected by npm, including the pre-v7 callable API.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');

const desktop = path.join(__dirname, '..');
const skip = !fs.existsSync(path.join(desktop, 'node_modules')) && 'Run npm ci in desktop to test the build tools';

test('desktop build tools select the game files and keep the older matching API', { skip }, () => {
  const builder = createRequire(require.resolve('app-builder-lib'));
  const { FileMatcher } = builder('./fileMatcher');
  const filter = new FileMatcher(desktop, desktop, x => x, ['src/**/*', 'assets/icon.png', 'package.json']).createFilter();
  const included = file => filter(file, fs.statSync(file));
  assert.ok(included(path.join(desktop, 'src', 'main.js')));
  assert.ok(included(path.join(desktop, 'assets', 'icon.png')));
  assert.equal(included(path.join(desktop, 'test', 'app.test.js')), false);
  const universal = createRequire(builder.resolve('@electron/universal'));
  assert.ok(universal('minimatch').minimatch('src/main.js', 'src/**/*.js'));
  const asar = createRequire(builder.resolve('@electron/asar'));
  assert.ok(asar('minimatch')('src/main.js', 'src/**/*.js'));
});

test('builder archives work with both file and streaming node-gyp extraction', { skip }, async t => {
  const builder = createRequire(require.resolve('app-builder-lib'));
  const rebuild = createRequire(builder.resolve('@electron/rebuild'));
  const gyp = createRequire(rebuild.resolve('node-gyp'));
  assert.equal(typeof rebuild('node-gyp')().commands.install, 'function');
  const requested = rebuild('node-gyp/package.json').dependencies.tar;
  assert.ok(gyp('semver').satisfies(gyp('tar/package.json').version, requested), 'node-gyp must support the installed tar API');
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'guild archive '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = path.join(dir, 'source');
  const file = path.join(dir, 'fixture.tar');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, '冒険.h'), 'guild');
  fs.writeFileSync(path.join(cwd, 'other.txt'), 'omit');
  await builder('tar').create({ cwd, file, portable: true, prefix: 'headers' }, ['.']);
  for (const mode of ['file', 'stream']) {
    const out = path.join(dir, mode);
    fs.mkdirSync(out);
    const opts = { cwd: out, strip: 1, filter: name => name.endsWith('.h') };
    if (mode === 'file') await gyp('tar').extract({ ...opts, file });
    else await gyp('tar').extract({ ...opts, input: fs.createReadStream(file) });
    assert.deepEqual(fs.readdirSync(out), ['冒険.h']);
    assert.equal(fs.readFileSync(path.join(out, '冒険.h'), 'utf8'), 'guild');
  }
});
