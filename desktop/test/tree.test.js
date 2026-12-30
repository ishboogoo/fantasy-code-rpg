'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { checkedProcesses, descendants, parseProcesses, stopTree, listProcesses } = require('../src/tree');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function gone(pid) {
  for (let i = 0; i < 100; i++) { if (!(await listProcesses()).some((p) => p.pid === pid)) return true; await wait(100); }
  return false;
}
// A program that starts another one and prints both numbers.
const PAIR = `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',detached:process.platform!=='win32'});console.log(process.pid,c.pid);setInterval(()=>{},1000)`;
const first = (child) => new Promise((r) => child.stdout.once('data', (d) => r(String(d).trim().split(' ').map(Number))));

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

test('stops a program and what it started', async () => {
  const child = spawn(process.execPath, ['-e', PAIR], { stdio: ['ignore', 'pipe', 'inherit'] });
  const [a, b] = await first(child);
  await stopTree(a);
  assert.ok(await gone(a));
  assert.ok(await gone(b));
});

test('if the app disappears, the game stops itself and its heroes', async () => {
  const host = path.join(__dirname, '..', 'src', 'host.mjs');
  const child = spawn(process.execPath, [host, path.join(__dirname, 'pair.cjs')], { env: { ...process.env, FCRPG_DESKTOP: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const [a, b] = await first(child);
  child.stdin.end(); // what the game sees when the app crashes
  assert.ok(await gone(a));
  assert.ok(await gone(b));
});
