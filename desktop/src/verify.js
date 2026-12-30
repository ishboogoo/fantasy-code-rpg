'use strict';
// Checks a desktop artifact against a minisign (Ed25519) signature. Unsigned files, a wrong key,
// a damaged signature and a changed file are all refused. Auto-install stays off until the app is
// code-signed; this verifier is ready for that day.
const { createHash, createPublicKey, verify } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const KEY_FILE = path.join(__dirname, 'update-key.pub');

function decode(text) {
  return Buffer.from(String(text).replace(/\s+/g, ''), 'base64');
}

function linesOf(text) {
  return String(text).replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l !== '');
}

/** Raw 32-byte Ed25519 key and 8-byte id from a minisign public-key file. */
function parsePublicKey(text) {
  const lines = linesOf(text);
  const body = decode(lines.find((l) => !/^untrusted comment:/i.test(l)) ?? '');
  if (body.length !== 42 || body.subarray(0, 2).toString() !== 'Ed') throw new Error('That is not a minisign public key.');
  return { id: body.subarray(2, 10), key: body.subarray(10) };
}

function parseSignature(text) {
  const lines = linesOf(text);
  const untrusted = lines.findIndex((l) => /^untrusted comment:/i.test(l));
  const trustedAt = lines.findIndex((l) => /^trusted comment:/i.test(l));
  if (trustedAt < 0 || trustedAt + 1 >= lines.length) throw new Error('The signature file is incomplete.');
  const sigLine = lines[untrusted + 1] ?? lines[0];
  const body = decode(sigLine);
  const global = decode(lines[trustedAt + 1]);
  if (body.length !== 74 || global.length !== 64) throw new Error('The signature file is damaged.');
  const alg = body.subarray(0, 2).toString();
  if (alg !== 'ED' && alg !== 'Ed') throw new Error('The signature algorithm is not Ed25519.');
  return {
    alg,
    id: body.subarray(2, 10),
    signature: body.subarray(10),
    trusted: lines[trustedAt].replace(/^trusted comment:\s?/i, ''),
    global,
  };
}

function publicKeyObject(raw) {
  return createPublicKey({
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]),
    format: 'der',
    type: 'spki',
  });
}

function signedBytes(alg, data) {
  return alg === 'ED' ? createHash('blake2b512').update(data).digest() : data;
}

/**
 * @returns {{ ok: true, trusted: string } | { ok: false, reason: string }}
 */
function verifyFile(file, signatureText, publicKeyText) {
  try {
    if (!publicKeyText) return { ok: false, reason: 'unsigned' };
    if (!signatureText) return { ok: false, reason: 'unsigned' };
    const pub = parsePublicKey(publicKeyText);
    const sig = parseSignature(signatureText);
    if (!pub.id.equals(sig.id)) return { ok: false, reason: 'wrong-key' };
    const data = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
    const key = publicKeyObject(pub.key);
    if (!verify(null, signedBytes(sig.alg, data), key, sig.signature)) return { ok: false, reason: 'bad-signature' };
    const globalMsg = Buffer.concat([sig.signature, Buffer.from(sig.trusted, 'utf8')]);
    if (!verify(null, globalMsg, key, sig.global)) return { ok: false, reason: 'bad-signature' };
    return { ok: true, trusted: sig.trusted };
  } catch {
    return { ok: false, reason: 'bad-signature' };
  }
}

function loadPublicKey(file = KEY_FILE) {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}

/** Throws when the file is unsigned or the signature does not match. */
function assertSigned(file, { signatureFile = `${file}.minisig`, publicKey = loadPublicKey() } = {}) {
  let signature = '';
  try { signature = fs.readFileSync(signatureFile, 'utf8'); } catch { /* missing */ }
  const result = verifyFile(file, signature, publicKey);
  if (!result.ok) throw new Error(`Refusing ${path.basename(file)}: ${result.reason}.`);
  return result;
}

module.exports = { KEY_FILE, assertSigned, loadPublicKey, parsePublicKey, parseSignature, verifyFile };
