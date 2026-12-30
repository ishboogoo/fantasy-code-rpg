'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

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
