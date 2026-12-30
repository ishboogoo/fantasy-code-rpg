'use strict';
// Stops a program together with everything it started. A battle is a chain of programs
// (game → claude → hooks, tests, …), and stopping only the first can leave the rest running.
const { execFile } = require('node:child_process');
const path = require('node:path');

function run(cmd, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => resolve({ ok: !error, out: String(stdout || '') }));
  });
}

/** Lines of "pid ppid [start]" → [{ pid, ppid, start }]. `start` is only given on Windows. */
function parseProcesses(text) {
  const list = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(\d+)(?:\s+(\d+))?$/);
    if (m) list.push({ pid: Number(m[1]), ppid: Number(m[2]), start: m[3] ? Number(m[3]) : null });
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

async function listProcesses() {
  if (process.platform === 'win32') {
    const r = await run(path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate -ErrorAction Stop | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 })" }']);
    return checkedProcesses(r);
  }
  const r = await run('ps', ['-A', '-o', 'pid=,ppid=']);
  return checkedProcesses(r);
}

function kill(pid, signal) {
  try { process.kill(pid, signal); return true; } catch { return false; }
}
const alive = (pid) => kill(pid, 0);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Stop everything `root` started, and `root` itself unless told not to. */
async function stopTree(root, { includeRoot = true, graceMs = 1500 } = {}) {
  const pids = descendants(await listProcesses(), root);
  if (includeRoot) pids.unshift(root);
  for (const pid of pids) kill(pid, 'SIGTERM'); // on Windows this ends the program at once
  const until = Date.now() + graceMs;
  while (Date.now() < until && pids.some(alive)) await wait(50);
  for (const pid of pids) if (alive(pid)) kill(pid, 'SIGKILL');
  return pids;
}

module.exports = { checkedProcesses, descendants, listProcesses, parseProcesses, stopTree };
