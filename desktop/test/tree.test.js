'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { checkedProcesses, descendants, parseProcesses, stopTree, listProcesses } = require('../src/tree');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function gone(pid) {
  for (let i = 0; i < 100; i++) { if (!(await listProcesses()).some((p) => p.pid === pid)) return true; await wait(100); }
  return false;
}

async function startPair(t, host = false) {
  const marker = mkdtempSync(path.join(tmpdir(), 'fcrpg-pair-'));
  let released = false;
  const cleanup = () => {
    if (!released) rmdirSync(marker);
    released = true;
  };
  // A failed census must not leave the runner waiting on either process.
  // Only signal cleanup after the assertions, without targeting possibly reused PIDs.
  t.after(cleanup);
  const args = [path.join(__dirname, 'pair.cjs'), marker];
  if (host) args.unshift(path.join(__dirname, '..', 'src', 'host.mjs'));
  const child = spawn(process.execPath, args, {
    env: host ? { ...process.env, FCRPG_DESKTOP: '1' } : process.env,
    stdio: [host ? 'pipe' : 'ignore', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout });
  let timer;
  const line = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out starting process pair')), 15_000);
    child.once('error', reject);
    lines.once('close', () => reject(new Error('Process pair exited before reporting its PIDs')));
    lines.once('line', resolve);
  }).finally(() => { clearTimeout(timer); lines.close(); });
  assert.match(line, /^[1-9]\d* [1-9]\d*$/);
  const [a, b] = line.split(' ').map(Number);
  assert.equal(a, child.pid);
  assert.ok(Number.isSafeInteger(b) && b !== a);
  return { child, a, b, cleanup };
}

test('finds everything a program started, and nobody else', () => {
  const list = parseProcesses('1 0\n10 1\n11 10\n12 11\n20 1\nPID PPID\n');
  assert.deepEqual(descendants(list, 10), [11, 12]);
});

test('a failed or empty process list cannot pass as proof of cleanup', () => {
  const out = `${process.pid} 1`;
  assert.throws(() => checkedProcesses({ ok: false, out }));
  assert.throws(() => checkedProcesses({ ok: true, out: '' }));
  assert.equal(checkedProcesses({ ok: true, out })[0].pid, process.pid);
});

test('a wide tree stays in breadth-first order and a cycle cannot bring back the root', () => {
  const list = parseProcesses('1 6\n2 1\n3 1\n4 2\n5 3\n6 4\n7 4\n8 99');
  assert.deepEqual(descendants(list, 1), [2, 3, 4, 5, 6, 7]);
});

test('Windows reuses numbers: an older "child" belongs to someone else', () => {
  assert.deepEqual(descendants(parseProcesses('10 1 500\n11 10 600\n12 10 400\n13 12 700'), 10), [11]);
});

test('the process census retains parent IDs and Windows creation times', async () => {
  const self = (await listProcesses()).find((p) => p.pid === process.pid);
  assert.equal(self.ppid, process.ppid);
  if (process.platform === 'win32') assert.ok(self.start > 0);
});

test('fixture teardown retires both processes without a process census', async (t) => {
  const { child, cleanup } = await startPair(t);
  const exited = once(child, 'exit', { signal: AbortSignal.timeout(15_000) });
  cleanup();
  assert.deepEqual(await exited, [0, null]);
});

test('stops a program and what it started', async (t) => {
  const { a, b } = await startPair(t);
  await stopTree(a);
  assert.ok(await gone(a));
  assert.ok(await gone(b));
});

test('if the app disappears, the game stops itself and its heroes', async (t) => {
  const { child, a, b } = await startPair(t, true);
  child.stdin.end(); // what the game sees when the app crashes
  assert.ok(await gone(a));
  assert.ok(await gone(b));
});
