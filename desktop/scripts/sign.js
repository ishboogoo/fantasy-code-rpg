'use strict';
// Signs desktop artifacts with the Ed25519 key in DESKTOP_UPDATE_SIGNING_KEY.
// When the secret is absent, this prints a note and exits 0 so a pull request still builds.
const { createHash, createPrivateKey, createPublicKey, sign } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FILES = ['Fantasy-Code-RPG-Setup.exe', 'Fantasy-Code-RPG-Setup.exe.blockmap', 'latest.yml'];

function rawPublic(privateKey) {
  const der = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return der.subarray(der.length - 32);
}

function keyId(pub) {
  return createHash('sha256').update(pub).digest().subarray(0, 8);
}

function loadPrivate(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  if (trimmed.includes('BEGIN')) return createPrivateKey(trimmed);
  const buf = Buffer.from(trimmed, 'base64');
  if (buf.length === 32) {
    const pkcs8 = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), buf]);
    return createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  }
  throw new Error('DESKTOP_UPDATE_SIGNING_KEY must be a PKCS#8 Ed25519 PEM or a base64 32-byte seed.');
}

function publicKeyFile(pub, id) {
  const body = Buffer.concat([Buffer.from('Ed'), id, pub]).toString('base64');
  return `untrusted comment: minisign public key ${id.toString('hex').toUpperCase()}\n${body}\n`;
}

function signBuffer(data, privateKey, name) {
  const pub = rawPublic(privateKey);
  const id = keyId(pub);
  const digest = createHash('blake2b512').update(data).digest();
  const signature = sign(null, digest, privateKey);
  const trusted = `timestamp:${Math.floor(Date.now() / 1000)}\tfile:${name}\thashed`;
  const global = sign(null, Buffer.concat([signature, Buffer.from(trusted, 'utf8')]), privateKey);
  const body = Buffer.concat([Buffer.from('ED'), id, signature]).toString('base64');
  return {
    pub: publicKeyFile(pub, id),
    minisig: `untrusted comment: signature from Fantasy Code RPG desktop key\n${body}\ntrusted comment: ${trusted}\n${global.toString('base64')}\n`,
  };
}

function signDir(dir, secret = process.env.DESKTOP_UPDATE_SIGNING_KEY) {
  const key = loadPrivate(secret);
  if (!key) {
    console.log('No DESKTOP_UPDATE_SIGNING_KEY secret; skipping desktop artifact signatures.');
    return { signed: false, files: [] };
  }
  const signed = [];
  for (const name of FILES) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) throw new Error(`Missing ${file}`);
    const { minisig } = signBuffer(fs.readFileSync(file), key, name);
    fs.writeFileSync(`${file}.minisig`, minisig);
    signed.push(`${name}.minisig`);
  }
  console.log(`Signed ${signed.join(', ')}`);
  return { signed: true, files: signed };
}

if (require.main === module) {
  const dir = path.resolve(process.argv[2] || 'out');
  try { signDir(dir); } catch (e) { console.error(e.message); process.exit(1); }
}

module.exports = { FILES, loadPrivate, publicKeyFile, signBuffer, signDir };
