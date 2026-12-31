'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('a late cleanup answer cannot pass, even when a synchronous probe delays the timer', async (t) => {
  const { until } = await import('./app/drive.mjs');
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const budgets = [];
  await assert.rejects(until('cleanup', left => {
    budgets.push(left);
    now += 35_000;
    return true;
  }, 20_000), /Timed out waiting for cleanup/);
  assert.deepEqual(budgets, [20_000]);
  assert.equal(await until('cleanup', () => 'done', 20_000), 'done');
});

test('a stalled cleanup probe is bounded, and probe errors do not count as success', async () => {
  const { until } = await import('./app/drive.mjs');
  await assert.rejects(until('cleanup', () => new Promise(() => {}), 30), /Timed out waiting for cleanup/);
  await assert.rejects(until('cleanup', () => { throw new Error('unreadable'); }, 30), /unreadable/);
});

test('installed-process checks keep their path and time bounds and require a confirmed snapshot', async () => {
  const { installedStopped } = await import('./app/drive.mjs');
  const dir = "C:\\Games\\Player's [guild]";
  const read = (stdout) => async (_exe, args, options) => {
    assert.equal(options.env.FCRPG_CHECK_DIR, dir + '\\');
    assert.equal(args.join(' ').includes(dir), false);
    assert.equal(options.timeout, 317);
    return { stdout };
  };
  for (const nodeOnly of [true, false]) {
    const check = output => installedStopped(dir, 317, nodeOnly, read(output));
    assert.equal(await check('node'), false);
    assert.equal(await check('other'), nodeOnly);
    assert.equal(await check('clear\r\n'), true);
    for (const text of ['', 'unknown', 'clear\nnode']) await assert.rejects(check(text), /Unconfirmed/);
  }
});

test('launcher checks wait for both rendered results and an enabled recheck button', async () => {
  const { waitForChecks } = await import('./app/drive.mjs');
  const { runInNewContext } = require('node:vm');
  const frames = [
    [undefined, undefined, false], // static HTML before the renderer paints
    ['ready', 'wait', false],
    ['ready', 'todo', true],
    ['ready', 'todo', false],
  ];
  let polls = 0;
  await waitForChecks({
    eval(source) {
      const [git, ai, disabled] = frames[Math.min(polls++, frames.length - 1)];
      const rows = { 'need-git': { dataset: { is: git } }, 'need-claude': { dataset: { is: ai } }, again: { disabled } };
      return runInNewContext(source, { document: { getElementById: id => rows[id] } });
    },
  });
  assert.equal(polls, frames.length);
});

test('flags what got clearly worse, forgives noise, and ignores numbers with no record', async () => {
  const { compare, report } = await import('./app/measure.mjs');
  const budgets = { room: { size: 3, memory: 25, time: 75 }, numbers: { installerMB: 100, idleMB: 200, startMs: 1000, updateMB: 1.6 } };
  assert.deepEqual(compare({ installerMB: 102, idleMB: 240, startMs: 1700, updateMB: 2.5, battleMB: 9999 }, budgets), []);
  assert.equal(compare({ installerMB: 104, idleMB: 260, startMs: 1800, updateMB: 2.7 }, budgets).length, 4);
  assert.match(report({ installerMB: 90 }, budgets), /Installer download \| 90 MB \| 100 MB \| -10%/);
});
