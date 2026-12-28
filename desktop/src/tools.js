'use strict';
// The two set-up steps a player can start from the app. Each command is fixed here, is shown to the
// player first, and runs in a window they can see.
const { spawn } = require('node:child_process');
const { system } = require('./git');

const COMMANDS = {
  install: { win32: 'winget install --id Anthropic.ClaudeCode -e', other: 'curl -fsSL https://claude.ai/install.sh | bash' },
  login: { win32: 'claude auth login', other: 'claude auth login' },
};
const LINKS = {
  git: 'https://git-scm.com/downloads/win',
  gitOther: 'https://git-scm.com/downloads',
  claude: 'https://code.claude.com/docs/en/setup',
};

const commandText = (what, platform = process.platform) => COMMANDS[what][platform === 'win32' ? 'win32' : 'other'];

/** Windows: open a visible Command Prompt that runs the command and stays open so its result can be read. */
function windowArgs(command) {
  return ['/d', '/c', 'start', '"Fantasy Code RPG"', 'cmd.exe', '/d', '/k', command];
}
function openWindow(what, { env, cwd }) {
  const child = spawn(system('cmd.exe'), windowArgs(commandText(what, 'win32')), { env, cwd, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  child.on('error', () => {});
  child.unref();
}

module.exports = { COMMANDS, LINKS, commandText, openWindow, windowArgs };
