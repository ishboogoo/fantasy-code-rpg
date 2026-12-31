'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');

test('startup observations separate target polling, attachment and readiness without logging the page', async () => {
  const { observed } = await import('./app/measure.mjs');
  const page = { polls: 4, discoveredAt: 420, url: 'private', ws: {} };
  assert.deepEqual(observed(100, page, 429, 539), {
    targetPolls: 4, targetWaitMs: 320, debuggerMs: 9, readyWaitMs: 110,
  });
});

test('the browser probe reports only reached milestones and keeps the original page size', async () => {
  const { pageSample } = await import('./app/measure.mjs');
  const resource = [{ name: 'private', decodedBodySize: 1280 }, {}];
  const navigation = [{ name: 'private', decodedBodySize: 768, responseStart: 7.1, domInteractive: 76.9, loadEventEnd: 0 }];
  const performance = { timeOrigin: 1555.7, getEntriesByType: type => ({ resource, navigation })[type] };
  // Exercise the same standalone function that the debugger evaluates in Chromium.
  const sample = runInNewContext(`(${pageSample})(performance, 1000)`, { performance });
  assert.deepEqual(JSON.parse(JSON.stringify(sample)), {
    pageKB: 2, timing: { clickToNavigationMs: 556, responseStartMs: 7, domInteractiveMs: 77 },
  });
  performance.timeOrigin = 999;
  navigation.length = 0;
  assert.deepEqual(pageSample(performance, 1000), { pageKB: 1, timing: {} });
  Object.defineProperty(performance, 'timeOrigin', { get() { throw new Error('unavailable'); } });
  assert.deepEqual(pageSample(performance, 1000), { pageKB: 1, timing: {} });
  performance.getEntriesByType = () => { throw new Error('size probe failed'); };
  assert.throws(() => pageSample(performance, 1000), /size probe failed/);
});
