'use strict';
const { spawn } = require('node:child_process');
const { statSync } = require('node:fs');
const [, , marker, role] = process.argv;
if (!marker) throw new Error('Missing test directory');

// Both processes independently observe teardown, even if the parent was killed.
// Neither may time out or exit on its own while the test is checking stopTree.
const watch = setInterval(() => {
  try {
    if (statSync(marker, { throwIfNoEntry: false })) return;
  } catch { return; } // A transient filesystem error is not the cleanup signal.
  clearInterval(watch);
  process.stdin.unref?.(); // The host may still have its parent pipe open.
}, 100);

if (role === 'leaf') {
  process.stdout.write('R');
} else {
  const child = spawn(process.execPath, [__filename, marker, 'leaf'], {
    stdio: ['ignore', 'pipe', 'inherit'], detached: process.platform !== 'win32',
  });
  // Don't count a failed launch as a child successfully stopped by the test.
  child.stdout.once('data', (data) => {
    if (String(data) === 'R') console.log(process.pid, child.pid);
  });
  child.once('exit', (code) => { if (code !== 0) process.exitCode = 1; });
}
