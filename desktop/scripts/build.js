'use strict';
// Builds the installer for the version in the game's own package.json, so there is one version number
// to raise for a release. It never publishes: the Release workflow attaches the files.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const version = process.env.FCRPG_BUILD_VERSION || require('../../package.json').version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`"${version}" isn't a plain x.y.z version.`);
const cli = path.join(path.dirname(require.resolve('electron-builder/package.json')), 'cli.js');
execFileSync(process.execPath, [cli, '--config', 'electron-builder.yml', '--publish', 'never', `-c.extraMetadata.version=${version}`,
  `-c.directories.output=${process.env.FCRPG_BUILD_OUT || 'out'}`, ...process.argv.slice(2)],
  { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
