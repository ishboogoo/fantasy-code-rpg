'use strict';
// Stands in for the game: starts one more program and prints both process numbers.
const c = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: process.platform !== 'win32' });
console.log(process.pid, c.pid);
setInterval(() => {}, 1000);
