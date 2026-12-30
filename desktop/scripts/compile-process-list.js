'use strict';
// Compile on the Windows build machine only. The packaged app never starts a compiler.
const { execFileSync } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');

if (process.platform === 'win32') {
  const compiler = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const dest = path.join(__dirname, '..', 'build', 'node');
  mkdirSync(dest, { recursive: true });
  execFileSync(compiler, [
    '/nologo', '/optimize+', '/target:exe', '/platform:x64',
    '/out:' + path.join(dest, 'ProcessList.exe'), path.join(__dirname, 'ProcessList.cs'),
  ], { cwd: __dirname, stdio: 'inherit', windowsHide: true });
}
