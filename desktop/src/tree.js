'use strict';
// Stops a program together with everything it started. A battle is a chain of programs
// (game → claude → hooks, tests, …), and stopping only the first can leave the rest running.
const { execFile } = require('node:child_process');
const path = require('node:path');

function run(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    const cwd = path.isAbsolute(cmd) ? path.dirname(cmd) : undefined;
    execFile(cmd, args, { cwd, windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => resolve({ ok: !error, out: String(stdout || '') }));
  });
}

/** Lines of "pid ppid [start]" → [{ pid, ppid, start }]. `start` is only given on Windows. */
function parseProcesses(text) {
  const list = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    if (m) list.push({ pid: Number(m[1]), ppid: Number(m[2]), start: m[3] ? BigInt(m[3]) : null });
  }
  return list;
}

/**
 * Everything started by `root`, directly or not, children before grandchildren.
 * Windows never clears a dead parent's number and can hand it to a new program, so a
 * "child" that is older than its parent is somebody else's and is left alone.
 */
function descendants(list, root) {
  const byParent = Map.groupBy(list, (p) => p.ppid);
  const found = [];
  const seen = new Set([root]);
  const queue = [list.find((p) => p.pid === root) ?? { pid: root, start: null }];
  for (const parent of queue) {
    for (const p of byParent.get(parent.pid) ?? []) {
      if (seen.has(p.pid)) continue;
      if (parent.start === 0n || p.start === 0n) throw new Error('Could not verify a related process.');
      if (parent.start !== null && p.start !== null && p.start < parent.start) continue;
      seen.add(p.pid);
      found.push(p.pid);
      queue.push(p);
    }
  }
  return found;
}

function checkedProcesses(result) {
  const list = parseProcesses(result.out);
  if (!result.ok || !list.some((p) => p.pid === process.pid)) {
    throw new Error('Could not read the running programs.');
  }
  return list;
}

function windowsProcesses(result) {
  const lines = result.out.trimEnd().split(/\r?\n/);
  const end = lines.pop().match(/^count (\d+) reader (\d+)$/);
  const list = checkedProcesses(result);
  const reader = Number(end?.[2]);
  if (!end || lines.length !== Number(end[1]) || list.length !== lines.length ||
      list.some((p) => p.start === null || p.pid > 0xffffffff || p.ppid > 0xffffffff) ||
      new Set(list.map((p) => p.pid)).size !== list.length ||
      !list.some((p) => p.pid === process.pid && p.start > 0n) ||
      !list.some((p) => p.pid === reader && p.ppid === process.pid && p.start > 0n)) {
    throw new Error('Could not verify the Windows process snapshot.');
  }
  // execFile has confirmed that the reader itself already exited.
  return list.filter((p) => p.pid !== reader);
}

async function listProcesses(timeout = 15_000) {
  if (process.platform === 'win32') {
    // The app runs inside app.asar, the standalone host in resources/host.
    // Development and tests use the same executable built under desktop/build.
    const root = path.basename(__dirname) === 'host' ? path.dirname(__dirname)
      : path.basename(path.dirname(__dirname)) === 'app.asar' ? process.resourcesPath
      : path.join(__dirname, '..', 'build');
    const exe = path.join(root, 'node', 'ProcessList.exe');
    return windowsProcesses(await run(exe, [], timeout));
  }
  const r = await run('ps', ['-A', '-o', 'pid=,ppid=']);
  return checkedProcesses(r);
}

function kill(pid, signal) {
  try { process.kill(pid, signal); return true; } catch { return false; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function windowsChildren(root, read = listProcesses) {
  const deadline = performance.now() + 15_000;
  let list = await read(15_000);
  const start = list.find((p) => p.pid === root)?.start;
  if (!start) throw new Error('Could not verify the process to stop.');
  try { return descendants(list, root); }
  catch (error) {
    // A short-lived child can disappear between enumeration and the time
    // lookup. Retry once within the same budget, only for the original root.
    const remaining = Math.floor(deadline - performance.now());
    if (remaining <= 0) throw error;
    list = await read(remaining);
    if (list.find((p) => p.pid === root)?.start !== start) throw error;
    return descendants(list, root);
  }
}

/** Stop everything `root` started, and `root` itself unless told not to. */
async function stopTree(root, { includeRoot = true, graceMs = 1500 } = {}) {
  const pids = process.platform === 'win32' ? await windowsChildren(root) : descendants(await listProcesses(), root);
  if (includeRoot) pids.unshift(root);
  for (const pid of pids) kill(pid, 'SIGTERM'); // on Windows this ends the program at once
  const until = Date.now() + graceMs;
  while (Date.now() < until && pids.some(alive)) await wait(50);
  for (const pid of pids) if (alive(pid)) kill(pid, 'SIGKILL');
  return pids;
}

module.exports = { checkedProcesses, descendants, listProcesses, parseProcesses, stopTree, windowsProcesses, windowsChildren };
