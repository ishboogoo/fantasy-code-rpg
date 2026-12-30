'use strict';
// Puts together what the app carries: the game exactly as npm publishes it, and the Node that runs it.
const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const desktop = path.join(__dirname, '..');
const repo = path.join(desktop, '..');
const build = path.join(desktop, 'build');
const wanted = `v${require('../package.json').bundledNode}`;
const anyNode = process.argv.includes('--any-node'); // for trying things out; releases always check

if (process.version !== wanted && !anyNode) {
  console.error(`The app ships the Node that runs this script. It should be ${wanted} (bundledNode in desktop/package.json), and this is ${process.version}.`);
  process.exit(1);
}
fs.rmSync(build, { recursive: true, force: true });
fs.mkdirSync(path.join(build, 'node'), { recursive: true });
require('./compile-process-list');

// The same files as `npm publish` would send, unpacked. `npm pack` compiles them first.
execSync('npm pack --pack-destination desktop/build', { cwd: repo, stdio: 'inherit' });
const pack = fs.readdirSync(build).find((f) => f.endsWith('.tgz'));
execFileSync('tar', ['-xzf', pack], { cwd: build, stdio: 'inherit' });
fs.renameSync(path.join(build, 'package'), path.join(build, 'game'));
fs.rmSync(path.join(build, pack));

const exe = process.platform === 'win32' ? 'node.exe' : 'node';
const from = path.dirname(process.execPath);
fs.copyFileSync(process.execPath, path.join(build, 'node', exe));
const licence = [path.join(from, 'LICENSE'), path.join(from, '..', 'LICENSE')].find((f) => fs.existsSync(f));
if (licence) fs.copyFileSync(licence, path.join(build, 'node', 'LICENSE'));
else if (!anyNode) throw new Error('Node\'s LICENSE file should ship with it, and was not found.');

// Prove the pair works before anything is packaged.
const said = execFileSync(path.join(build, 'node', exe), [path.join(build, 'game', 'dist', 'cli.js'), '--version'], { encoding: 'utf8' }).trim();
const version = require(path.join(repo, 'package.json')).version;
if (said !== `fcrpg ${version}`) throw new Error(`The packed game says "${said}", not "fcrpg ${version}".`);
console.log(`Ready to package: ${said}, on Node ${process.version}.`);
