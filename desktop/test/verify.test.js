'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { signBuffer } = require('../scripts/sign');
const { assertSigned, verifyFile } = require('../src/verify');

function pair() {
  const { privateKey } = generateKeyPairSync('ed25519');
  return privateKey;
}

test('a matching minisign signature is accepted', () => {
  const key = pair();
  const data = Buffer.from('Fantasy-Code-RPG-Setup.exe contents');
  const { pub, minisig } = signBuffer(data, key, 'Fantasy-Code-RPG-Setup.exe');
  assert.deepEqual(verifyFile(data, minisig, pub), { ok: true, trusted: verifyFile(data, minisig, pub).trusted });
  assert.match(verifyFile(data, minisig, pub).trusted, /file:Fantasy-Code-RPG-Setup\.exe/);
});

test('unsigned, tampered, and wrong-key files are refused', () => {
  const key = pair();
  const other = pair();
  const data = Buffer.from('good installer');
  const { pub, minisig } = signBuffer(data, key, 'Setup.exe');
  const otherPub = signBuffer(data, other, 'Setup.exe').pub;
  assert.equal(verifyFile(data, '', pub).ok, false);
  assert.equal(verifyFile(data, minisig, '').reason, 'unsigned');
  assert.equal(verifyFile(Buffer.from('changed installer'), minisig, pub).ok, false);
  assert.equal(verifyFile(data, minisig, otherPub).reason, 'wrong-key');
  assert.equal(verifyFile(data, minisig.replace(/[A-Za-z0-9+/]{20}/, 'AAAAAAAAAAAAAAAAAAAA'), pub).ok, false);
});

test('assertSigned reads the .minisig beside the file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-sig-'));
  const file = path.join(dir, 'Setup.exe');
  const key = pair();
  fs.writeFileSync(file, 'installer');
  assert.throws(() => assertSigned(file, { publicKey: signBuffer(Buffer.from('installer'), key, 'Setup.exe').pub }), /unsigned|Refusing/);
  const { pub, minisig } = signBuffer(fs.readFileSync(file), key, 'Setup.exe');
  fs.writeFileSync(`${file}.minisig`, minisig);
  assert.equal(assertSigned(file, { publicKey: pub }).ok, true);
  fs.writeFileSync(file, 'changed');
  assert.throws(() => assertSigned(file, { publicKey: pub }), /bad-signature/);
});
