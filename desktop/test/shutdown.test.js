'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { setImmediate: tick } = require('node:timers/promises');
const { Game } = require('../src/game');
const { createShutdown } = require('../src/shutdown');

function fixture({ active = true, answer = true, cleanup } = {}) {
  const calls = [];
  const shutdown = createShutdown({
    active: () => active,
    mayStop: () => { calls.push('ask'); return answer; },
    stop: () => { calls.push('stop'); return cleanup; },
    quit: () => calls.push('quit'),
    home: () => calls.push('home'),
    failed: () => calls.push('failed'),
  });
  function close() {
    let prevented = false;
    const accepted = shutdown.request({ preventDefault() { prevented = true; } });
    assert.equal(accepted, !prevented);
    return accepted;
  }
  return { calls, shutdown, close };
}

test('an idle launcher accepts the native close and subsequent Quit without reissuing either', () => {
  const { calls, close } = fixture({ active: false });
  assert.ok(close());
  assert.ok(close());
  assert.deepEqual(calls, []);
});

test('repeated close requests share a decision and wait for the whole tree to stop', async () => {
  const answer = Promise.withResolvers();
  const cleanup = Promise.withResolvers();
  const { calls, close } = fixture({ answer: answer.promise, cleanup: cleanup.promise });
  assert.equal(close(), false);
  assert.equal(close(), false);
  assert.deepEqual(calls, ['ask']);
  answer.resolve(true);
  await tick();
  assert.equal(close(), false);
  assert.deepEqual(calls, ['ask', 'stop']);
  cleanup.resolve();
  await tick();
  assert.ok(close());
  assert.deepEqual(calls, ['ask', 'stop', 'quit']);
});

test('Keep playing cancels every outstanding close and a later request asks again', async () => {
  const { calls, close, shutdown } = fixture({ answer: false });
  close();
  close();
  await tick();
  assert.equal(shutdown.closing, false);
  close();
  await tick();
  assert.deepEqual(calls, ['ask', 'ask']);
});

test('closing on the way back to the launcher waits without starting new tool checks', async () => {
  const cleanup = Promise.withResolvers();
  const { calls, close, shutdown } = fixture({ cleanup: cleanup.promise });
  const returning = shutdown.leave();
  await tick();
  assert.equal(close(), false);
  cleanup.resolve();
  await returning;
  assert.deepEqual(calls, ['ask', 'stop', 'quit']);
});

test('returning to the launcher alone keeps the app available', async () => {
  const { calls, shutdown } = fixture();
  await shutdown.leave();
  assert.deepEqual(calls, ['ask', 'stop', 'home']);
  assert.equal(shutdown.closing, false);
});

test('failed cleanup never approves a close', async () => {
  const cleanup = Promise.withResolvers();
  const { calls, close, shutdown } = fixture({ cleanup: cleanup.promise });
  close();
  await tick();
  cleanup.reject(new Error('could not stop'));
  await tick();
  assert.deepEqual(calls, ['ask', 'stop', 'failed']);
  assert.equal(shutdown.closing, false);
});

test('only an explicit idle reply from the guild skips the stop question', async (t) => {
  const game = new Game({});
  game.child = { pid: 42 };
  game.link = { origin: 'http://127.0.0.1:47470', key: 'play-key' };
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ busy: false }));
  assert.equal(await game.busy(), false);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, game.link.origin + '/api/busy');
  assert.equal(options.headers['x-fcrpg-token'], game.link.key);
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  for (const reply of [
    Response.json({ busy: true }), Response.json({ busy: false }, { status: 403 }),
    Response.json({}), Response.json({ busy: 0 }), new Response('invalid'),
  ]) {
    request.mock.mockImplementationOnce(async () => reply);
    assert.equal(await game.busy(), true);
  }
  request.mock.mockImplementation(async () => { throw new Error('unreachable'); });
  assert.equal(await game.busy(), true);
});

test('a close during launch cancels preparation before it can spawn a late server', async () => {
  const game = new Game({});
  const starting = game.start({ dir: __dirname, practice: true });
  await game.stop();
  assert.equal(await starting, null);
  assert.equal(game.running, false);
});

test('failed process lookup keeps the game attached for another close attempt', async () => {
  const first = Promise.withResolvers();
  let calls = 0;
  const game = new Game({}, { stop: () => ++calls === 1 ? first.promise : Promise.resolve() });
  const child = { pid: 42, exitCode: null };
  const link = { origin: 'http://127.0.0.1' };
  game.child = child;
  game.link = link;
  const one = game.stop();
  const two = game.stop();
  assert.equal(calls, 1);
  first.reject(new Error('incomplete snapshot'));
  await Promise.all([one, two].map((p) => assert.rejects(p, /incomplete snapshot/)));
  assert.equal(game.child, child);
  assert.equal(game.link, link);
  await game.stop();
  assert.equal(calls, 2);
  assert.equal(game.running, false);
  assert.equal(game.link, null);
});
