'use strict';
// Exercise the real two workflows without a checkout token, a network call or a release.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const desktop = path.join(__dirname, '..');
const skip = !fs.existsSync(path.join(desktop, 'node_modules')) && 'Run npm ci in desktop to test the workflows';
const names = ['Fantasy-Code-RPG-Setup.exe', 'Fantasy-Code-RPG-Setup.exe.blockmap', 'latest.yml'];
const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles, 'Git/bin/bash.exe') : 'bash';

function workflows() {
  // Use the YAML parser installed with the desktop builder.
  const { load } = createRequire(require.resolve('app-builder-lib'))('js-yaml');
  const read = name => load(fs.readFileSync(path.join(desktop, '../.github/workflows', name + '.yml'), 'utf8'));
  const producer = read('desktop'), jobs = read('release').jobs;
  const steps = producer.jobs.windows.steps;
  const record = steps.find(step => step.id === 'record');
  const check = steps.find(step => step.run?.startsWith('sha256sum'));
  const [requireId, download, verify, attach] = jobs['desktop-release'].steps;
  return { producer, jobs, steps, record, check, requireId, download, verify, attach };
}

test('only a tested Windows artifact ID and its original checksums reach the write job', { skip }, () => {
  const { producer, jobs, steps, record, check, requireId, download, verify, attach } = workflows();
  const windows = producer.jobs.windows;
  const smoke = steps.findIndex(s => s.run?.includes('test/app/windows.mjs'));
  const upload = steps.find(s => s.id === 'installer');
  assert.ok(steps.indexOf(record) < smoke && smoke < steps.indexOf(check) && steps.indexOf(check) < steps.indexOf(upload));
  for (const step of [record, steps[smoke], check, upload]) {
    assert.ok(!step.if && !step['continue-on-error']);
  }
  assert.equal(producer.permissions.contents, 'read');
  assert.equal(jobs.desktop.permissions.contents, 'read');
  assert.equal(jobs.desktop.uses, './.github/workflows/desktop.yml');
  assert.match(upload.with.name, /github\.run_attempt/);
  assert.match(upload.with.path, /\*\.minisig/);
  assert.deepEqual(windows.outputs, {
    installer_id: '${{ steps.installer.outputs.artifact-id }}',
    tested_digest: '${{ steps.record.outputs.digest }}',
  });
  const outputs = producer.on.workflow_call.outputs;
  for (const key of Object.keys(windows.outputs)) {
    assert.equal(outputs[key].value, '${{ jobs.windows.outputs.' + key + ' }}');
  }
  const publish = jobs['desktop-release'];
  assert.deepEqual(publish.needs, ['release', 'desktop']);
  assert.ok(!publish.if && !publish['continue-on-error']);
  assert.deepEqual(publish.steps.filter(s => s.uses).map(s => s.uses.split('@')[0]), ['actions/download-artifact']);
  assert.equal(publish.steps.length, 4);
  assert.ok(publish.steps.every(s => !s.if && !s['continue-on-error']));
  assert.equal(download.with['artifact-ids'], '${{ needs.desktop.outputs.installer_id }}');
  assert.equal(download.with['artifact-ids'], requireId.env.INSTALLER_ID);
  assert.equal(download.with.name, undefined);
  assert.equal(download.with['digest-mismatch'], 'error');
  assert.equal(download.with['merge-multiple'], true);
  assert.equal(verify.env.TESTED_DIGEST, '${{ needs.desktop.outputs.tested_digest }}');
  assert.equal(verify.env.TESTED_DIGEST, requireId.env.TESTED_DIGEST);
  assert.equal(download.with.path, verify['working-directory']);
  assert.equal(verify['working-directory'], attach['working-directory']);
});

// Run Git Bash on Windows just as the producer does. Only the fake gh below can receive a call.
function run(dir, script, extra = {}) {
  const shell = [
    'set -eo pipefail',
    'PATH=/usr/bin:/bin:/mingw64/bin',
    'gh() {',
    '  if [[ $1 == api ]]; then',
    '    if [[ $4 == ".assets[].name" ]]; then cut -f1 ../remote; else cat ../remote; fi',
    '    return',
    '  fi',
    '  [[ $1 == release && $2 == upload && $3 == v1.2.3 ]] || exit 2',
    '  printf "%s\\n" "$*" >> ../uploads',
    '}',
    script,
  ].join('\n');
  const result = spawnSync(bash, ['--noprofile', '--norc', '-c', shell], {
    cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 30000,
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, HOME: dir,
      GITHUB_OUTPUT: '../outputs', VERSION: '1.2.3', TAG: 'v1.2.3', GH_REPO: 'example/test', ...extra },
  });
  if (result.error) throw result.error;
  return result;
}

function fixture(t, signed = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'app');
  fs.mkdirSync(dir);
  const data = Buffer.from([1, 2, 3, 0, 10, 13]);
  const checksum = createHash('sha512').update(data).digest('base64');
  const contents = {
    [names[0]]: data, [names[1]]: 'block map',
    'latest.yml': ['version: 1.2.3', 'files:', '  - url: ' + names[0], '    sha512: ' + checksum,
      '    size: ' + data.length, 'path: ' + names[0], 'sha512: ' + checksum, ''].join('\n'),
  };
  if (signed) for (const name of names) contents[name + '.minisig'] = 'test signature for ' + name;
  const remote = [];
  for (const [name, body] of Object.entries(contents)) {
    fs.writeFileSync(path.join(dir, name), body);
    remote.push(name + '\tsha256:' + createHash('sha256').update(body).digest('hex'));
  }
  fs.writeFileSync(path.join(root, 'remote'), remote.join('\n') + '\n');
  const { record, check, requireId, verify, attach } = workflows();
  const output = run(dir, record.run);
  assert.equal(output.status, 0, output.stderr);
  const digest = fs.readFileSync(path.join(root, 'outputs'), 'utf8').trim().split('=')[1];
  assert.match(digest, /^[a-f0-9]{64}$/);
  const inputs = { TESTED_DIGEST: digest, INSTALLER_ID: '202', GITHUB_RUN_ATTEMPT: '3' };
  const launch = (extra = {}) => run(dir, [requireId.run, verify.run, attach.run].join('\n'), { ...inputs, ...extra });
  const uploads = () => fs.existsSync(path.join(root, 'uploads')) ? fs.readFileSync(path.join(root, 'uploads'), 'utf8').trim().split('\n') : [];
  return { dir, root, launch, uploads, check: () => run(dir, check.run) };
}

for (const signed of [false, true]) {
  test('an attachment-only retry uses the successful producer and publishes the manifest last, signed=' + signed, { skip }, t => {
    const f = fixture(t, signed);
    assert.equal(f.check().status, 0);
    const result = f.launch();
    assert.equal(result.status, 0, result.stderr);
    const calls = f.uploads();
    assert.equal(calls.length, 2);
    assert.equal(calls[1], 'release upload v1.2.3 latest.yml --clobber');
    const want = [...names.slice(0, 2), ...(signed ? names.map(n => n + '.minisig') : [])];
    assert.deepEqual(calls[0].split(' ').slice(3, -1).sort(), want.sort());
  });
}

test('missing outputs, multiple IDs and a same-version build from a failed attempt cannot publish', { skip }, t => {
  const f = fixture(t);
  for (const INSTALLER_ID of ['', '0', '101,202', '202x']) assert.notEqual(f.launch({ INSTALLER_ID }).status, 0);
  assert.notEqual(f.launch({ TESTED_DIGEST: '' }).status, 0);
  assert.notEqual(f.launch({ VERSION: '1.2.2' }).status, 0);
  fs.writeFileSync(path.join(f.dir, names[0]), 'other attempt');
  assert.notEqual(f.check().status, 0);
  assert.notEqual(f.launch().status, 0);
  assert.deepEqual(f.uploads(), []);
});

test('a partial signature set or a changed blockmap cannot publish', { skip }, t => {
  const f = fixture(t, true);
  const blockmap = path.join(f.dir, names[1]);
  fs.appendFileSync(blockmap, 'changed');
  assert.notEqual(f.launch().status, 0);
  fs.writeFileSync(blockmap, 'block map');
  fs.unlinkSync(blockmap + '.minisig');
  assert.notEqual(f.launch().status, 0);
  assert.deepEqual(f.uploads(), []);
});

test('a remote digest mismatch stops before latest.yml', { skip }, t => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, 'remote'), 'wrong build\n');
  assert.notEqual(f.launch().status, 0);
  assert.equal(f.uploads().length, 1);
  assert.ok(!f.uploads()[0].includes('latest.yml'));
});

test('an unsigned retry cannot strand signatures from a prior build on GitHub', { skip }, t => {
  const f = fixture(t);
  fs.appendFileSync(path.join(f.root, 'remote'), 'latest.yml.minisig\tsha256:prior\n');
  assert.notEqual(f.launch().status, 0);
  assert.deepEqual(f.uploads(), []);
});
