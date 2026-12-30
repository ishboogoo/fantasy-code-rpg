'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { checkedProcesses, descendants, parseProcesses, stopTree, listProcesses, windowsProcesses, windowsChildren } = require('../src/tree');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function gone(...pids) {
  for (let i = 0; i < 100; i++) {
    if (!(await listProcesses()).some((p) => pids.includes(p.pid))) return true;
    await wait(100);
  }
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

test('Windows snapshots require every row, the caller and its verified reader', () => {
  const self = process.pid, reader = self + 1;
  const rows = [`${self} 1 42`, `${reader} ${self} 43`];
  const read = (lines, footer = `count 2 reader ${reader}`, ok = true) =>
    windowsProcesses({ ok, out: [...lines, footer].join('\r\n') });
  assert.deepEqual(read(rows).map(p => p.pid), [self]);
  assert.throws(() => read(rows, ''));
  assert.throws(() => read(rows, `count 3 reader ${reader}`));
  assert.throws(() => read(rows, `count 2 reader ${reader}`, false));
  assert.throws(() => read([rows[0], rows[0]]));
  assert.throws(() => read([rows[0], `${reader} 0 43`]));
  assert.throws(() => read([rows[0], `${reader} ${self}`]));
  assert.throws(() => read([`${self} 1 0`, rows[1]]));
  assert.throws(() => read([...rows, 'bad row']));
});

test('unrelated protected programs are allowed but an unverifiable child stops cleanup', () => {
  const list = parseProcesses('10 1 133700000000000001\n11 10 133700000000000000\n12 2 0');
  assert.deepEqual(descendants(list, 10), []); // even one tick older is a different family
  assert.throws(() => descendants([...list, ...parseProcesses('13 10 0')], 10), /verify/);
});

test('a disappearing Windows child allows one fresh read only for the same root', async () => {
  const first = parseProcesses('10 1 500\n11 10 0\n12 10 800');
  const retry = (text) => {
    const reads = [first, parseProcesses(text)];
    return windowsChildren(10, async (ms) => {
      assert.ok(ms > 0 && ms <= 15_000);
      assert.ok(reads.length > 0);
      return reads.shift();
    });
  };
  assert.deepEqual(await retry('10 1 500\n12 10 800'), [12]);
  await assert.rejects(retry('10 1 501\n12 10 800'), /verify/);
  await assert.rejects(retry('10 1 500\n11 10 0'), /verify/);
  await assert.rejects(windowsChildren(10, async () => []), /verify/);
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
  assert.ok(await gone(a, b));
});

test('if the app disappears, the game stops itself and its heroes', async (t) => {
  const { child, a, b } = await startPair(t, true);
  child.stdin.end(); // what the game sees when the app crashes
  assert.ok(await gone(a, b));
});
