'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { signDir } = require('../scripts/sign');
const { verifyFile } = require('../src/verify');

test('signing is skipped cleanly when the secret is absent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-sign-'));
  assert.deepEqual(signDir(dir, ''), { signed: false, files: [] });
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('signing writes a minisig the verifier accepts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-sign-'));
  for (const name of ['Fantasy-Code-RPG-Setup.exe', 'Fantasy-Code-RPG-Setup.exe.blockmap', 'latest.yml']) fs.writeFileSync(path.join(dir, name), name);
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  const result = signDir(dir, pem);
  assert.equal(result.signed, true);
  const { signBuffer } = require('../scripts/sign');
  const key = require('node:crypto').createPrivateKey(pem);
  const pub = signBuffer(Buffer.from('x'), key, 'x').pub;
  for (const name of ['Fantasy-Code-RPG-Setup.exe', 'Fantasy-Code-RPG-Setup.exe.blockmap', 'latest.yml']) {
    const file = path.join(dir, name);
    assert.equal(verifyFile(file, fs.readFileSync(`${file}.minisig`, 'utf8'), pub).ok, true, name);
  }
});
