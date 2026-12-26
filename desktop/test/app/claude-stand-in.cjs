'use strict';
// Stands in for Claude Code so the app can be tested without an account: signed in, and when a battle
// sends it a prompt it asks the Gatekeeper about a forbidden write the way Claude Code does on Windows
// (through Git Bash), starts another program, and then works until it is stopped.
const fs = require('node:fs');
const { spawn, spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })); process.exit(0); }
if (args[0] === '--version') { console.log('2.1.358 (Claude Code)'); process.exit(0); }
const settings = JSON.parse(fs.readFileSync(args[args.indexOf('--settings') + 1], 'utf8'));
const command = settings.hooks.PreToolUse[0].hooks[0].command;
const bash = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
const gate = spawnSync(bash, ['-c', command], { input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: '.fcrpg/world.json' }, cwd: process.cwd() }), encoding: 'utf8' });
const helper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
fs.writeFileSync(process.env.STAND_IN_LOG, JSON.stringify({ pid: process.pid, helper: helper.pid, gate: gate.stdout, gateCode: gate.status, gateErr: gate.stderr, node: process.execPath, cwd: process.cwd() }));
setInterval(() => {}, 1000);
