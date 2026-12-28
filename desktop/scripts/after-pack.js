'use strict';
// Leaves out a 25 MB compiler that Chromium only uses for WebGPU pages. The game draws on plain canvases.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ appOutDir, electronPlatformName }) => {
  if (electronPlatformName === 'win32') fs.rmSync(path.join(appOutDir, 'dxcompiler.dll'), { force: true });
};
