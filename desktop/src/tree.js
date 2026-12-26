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
  const byPid = new Map(list.map((p) => [p.pid, p]));
  const found = [];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const parent = queue.shift();
    const born = byPid.get(parent)?.start ?? null;
    for (const p of list) {
      if (p.ppid !== parent || seen.has(p.pid)) continue;
      if (born !== null && p.start !== null && p.start < born) continue;
      seen.add(p.pid);
      found.push(p.pid);
      queue.push(p.pid);
    }
  }
  return found;
}

async function listProcesses() {
  if (process.platform === 'win32') {
    const r = await run(path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 })" }']);
    return parseProcesses(r.out);
  }
  const r = await run('ps', ['-A', '-o', 'pid=,ppid=']);
  return parseProcesses(r.out);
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

module.exports = { descendants, listProcesses, parseProcesses, stopTree };
