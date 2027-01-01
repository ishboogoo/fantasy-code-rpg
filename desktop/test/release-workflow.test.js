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
    '    if [[ $2 == */git/ref/tags/v1.2.3 ]]; then echo "$LIVE_OBJECT"; return; fi',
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
  const inputs = { TAG_OBJECT: first, LIVE_OBJECT: first, TESTED_DIGEST: digest, INSTALLER_ID: '202', GITHUB_RUN_ATTEMPT: '3' };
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

const first = 'a'.repeat(40), later = 'b'.repeat(40), annotated = 'c'.repeat(40);
const found = { version: '1.2.3', gitHead: first };
const missing = { error: { code: 'E404', summary: 'No match found for version 1.2.3' } };

// Execute each run step in a fresh subshell. Only the plan's outputs pass between steps.
// Both the original workflow and its replacement run against the same offline services.
function release(t, { sha = first, ref = 'main', tag = '', gitError, npm = missing, npmError,
  assets, draft = false, ghError = 0, lostReply = false, attempt = 1 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcrpg-plan-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.2.3"}');
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '## [1.2.3]\nOnly these notes.\n## [1.2.2]\nEarlier.\n');
  const { jobs } = workflows();
  assert.equal(jobs.release.outputs.go, '${{ steps.plan.outputs.go }}');
  assert.equal(jobs.desktop.if, "needs.release.outputs.go == 'true'");
  const scripts = jobs.release.steps.filter(s => s.run).map(step => {
    const body = step.run.replaceAll('${{ steps.plan.outputs.version }}', '1.2.3');
    if (!step.if) return '(\n' + body + '\n)';
    const [, key] = /^steps\.plan\.outputs\.(\w+) == 'true'$/.exec(step.if);
    return 'if grep -Fxq "' + key + '=true" "$GITHUB_OUTPUT"; then (\n' + body + '\n); fi';
  });
  const stubs = String.raw`
    node() { "$NODE_EXE" "$@"; }
    git() {
      case "$*" in
        "ls-remote --exit-code --tags origin refs/tags/v1.2.3")
          if [[ $GIT_STATUS != 0 ]]; then return "$GIT_STATUS"; fi
          printf '%s\trefs/tags/v1.2.3\n' "$TAG_OBJECT" ;;
        "rev-parse --verify $TAG_OBJECT^{commit}") echo "$TAG_COMMIT" ;;
        "rev-parse HEAD") echo "$GITHUB_SHA" ;;
        *) echo "Unexpected git $*" >&2; exit 90 ;;
      esac
    }
    npm() {
      case "$*" in
        "view fantasy-code-rpg@1.2.3 "*) echo "$NPM_DATA"; return "$NPM_STATUS" ;;
        "ci"|"install"|"run typecheck"|"test"|"publish --access public") echo "npm $*" >> calls ;;
        *) echo "Unexpected npm $*" >&2; exit 91 ;;
      esac
    }
    gh() {
      case "$*" in
        "api "*"repos/example/test/releases?per_page=100"*)
          if [[ $GH_STATUS != 0 ]]; then return "$GH_STATUS"; fi
          echo "$GH_DATA" ;;
        "release view v1.2.3") [[ $HAS_RELEASE == yes && $GH_STATUS == 0 ]] ;;
        "release create "*|"release edit "*)
          echo "gh $*" >> calls
          if [[ $LOSE_REPLY == yes ]]; then return 1; fi ;;
        *) echo "Unexpected gh $*" >&2; exit 92 ;;
      esac
    }
  `;
  const data = { tag_name: 'v1.2.3', draft, assets: assets?.map(name =>
    typeof name === 'string' ? { name, state: 'uploaded', size: 100 } : name) };
  const result = run(dir, [stubs, ...scripts].join('\n'), {
    GITHUB_OUTPUT: 'outputs', RUNNER_TEMP: '.', GITHUB_SHA: sha, GITHUB_REF_NAME: ref,
    GITHUB_REPOSITORY: 'example/test', GITHUB_REF_TYPE: ref.startsWith('v') ? 'tag' : 'branch',
    GITHUB_RUN_ATTEMPT: String(attempt), NODE_EXE: process.execPath, TAG_OBJECT: tag,
    TAG_COMMIT: tag === annotated ? first : tag, GIT_STATUS: String(gitError ?? (tag ? 0 : 2)),
    NPM_DATA: JSON.stringify(npm), NPM_STATUS: String(npmError ?? (npm.error ? 1 : 0)),
    GH_DATA: JSON.stringify([[], assets ? [data] : []]), GH_STATUS: String(ghError),
    HAS_RELEASE: assets ? 'yes' : 'no', LOSE_REPLY: lostReply ? 'yes' : 'no',
  });
  const read = file => fs.existsSync(path.join(dir, file)) ? fs.readFileSync(path.join(dir, file), 'utf8') : '';
  const calls = read('calls').trim().split('\n').filter(Boolean);
  return { status: result.status, log: result.stdout + result.stderr, calls, notes: read('notes.md'),
    writes: calls.filter(c => /^(npm publish|gh release)/.test(c)), build: /^go=true$/m.test(read('outputs')) };
}

function stopped(r, reason) {
  assert.notEqual(r.status, 0, r.log);
  assert.match(r.log, reason);
  assert.deepEqual(r.writes, []);
  assert.equal(r.build, false);
}

test('first release tests before publishing, creates the tag at this commit and builds Windows', { skip }, t => {
  const r = release(t);
  assert.equal(r.status, 0, r.log);
  assert.deepEqual(r.calls, ['npm ci', 'npm run typecheck', 'npm test', 'npm publish --access public',
    'gh release create v1.2.3 --target ' + first + ' --title v1.2.3 --notes-file notes.md']);
  assert.equal(r.notes.trim(), 'Only these notes.');
  assert.equal(r.build, true);
});

test('a failed tag lookup on a later merge stops before any writes', { skip }, t => {
  for (const gitError of [1, 128]) stopped(release(t, { sha: later, gitError, npm: found }), /tag lookup/i);
});

test('a later merge cannot supply a missing tag or app for the version already on npm', { skip }, t => {
  stopped(release(t, { sha: later, npm: found }), /gitHead/);
  for (const gitHead of [undefined, 'abc']) stopped(release(t, { npm: { ...found, gitHead } }), /gitHead/);
  const retry = release(t, { npm: found, attempt: 2 });
  assert.equal(retry.status, 0, retry.log);
  assert.equal(retry.writes.length, 1);
  assert.ok(retry.writes[0].includes('--target ' + first));
  assert.ok(retry.build);
});

test('only npm reporting this exact version absent permits publication', { skip }, t => {
  for (const error of [{ code: 'ECONNRESET' }, { code: 'E403' }, { code: 'E404', summary: 'Registry not found' }]) {
    stopped(release(t, { npm: { error } }), /npm lookup/i);
  }
  stopped(release(t, { npm: found, npmError: 1 }), /npm lookup/i);
  stopped(release(t, { npm: { ...found, version: '1.2.2' } }), /npm lookup/i);
});

test('a failed GitHub release lookup stops before publishing to npm', { skip }, t => {
  stopped(release(t, { ghError: 1 }), /release lookup/i);
  stopped(release(t, { tag: first, assets: [], draft: true }), /check the release/i);
  stopped(release(t, { assets: names }), /check the release/i);
});

test('a later merge skips a complete release and cannot rebuild an incomplete one', { skip }, t => {
  for (const sha of [first, later]) {
    const r = release(t, { tag: first, assets: names, npm: found, sha, attempt: 2 });
    assert.equal(r.status, 0, r.log);
    assert.equal(r.build, false);
    assert.deepEqual(r.calls, []);
  }
  stopped(release(t, { tag: first, assets: [], npm: found, sha: later }), /rerun.*commit/i);
  stopped(release(t, { tag: first, assets: names, npm: { ...found, gitHead: later } }), /gitHead/);
});

test('re-run all jobs at the original commit finishes missing Windows files without editing notes', { skip }, t => {
  const partial = [[], ...names.map(n => names.filter(x => x !== n)), [...names, 'latest.yml.minisig'],
    [...names.slice(1), { name: names[0], state: 'uploaded', size: 0 }],
    [...names.slice(1), { name: names[0], state: 'starter', size: 20 }]];
  for (const assets of partial) {
    const r = release(t, { tag: first, assets, npm: found, attempt: 2 });
    assert.equal(r.status, 0, r.log);
    assert.deepEqual(r.writes, []);
    assert.ok(r.build);
  }
});

test('a lost create reply can leave just a tag or a release awaiting the app', { skip }, t => {
  const lost = release(t, { lostReply: true });
  assert.notEqual(lost.status, 0);
  assert.equal(lost.writes.length, 2);
  for (const assets of [undefined, []]) {
    const r = release(t, { tag: first, assets, npm: found, attempt: 2 });
    assert.equal(r.status, 0, r.log);
    assert.ok(r.build);
    assert.deepEqual(r.writes, assets ? [] : ['gh release create v1.2.3 --target ' + first + ' --title v1.2.3 --notes-file notes.md']);
  }
});

test('manual runs respect the selected branch and the live tag, including annotated tags', { skip }, t => {
  const branch = release(t, { ref: 'other' });
  assert.equal(branch.status, 0, branch.log);
  assert.deepEqual(branch.calls, []);
  assert.ok(!branch.build);
  stopped(release(t, { ref: 'v1.0.0', tag: first }), /match/);
  stopped(release(t, { ref: 'v1.2.3' }), /missing/i);
  const tagged = release(t, { ref: 'v1.2.3', tag: annotated });
  assert.equal(tagged.status, 0, tagged.log);
  assert.ok(tagged.build);
  assert.equal(tagged.writes[0], 'npm publish --access public');
});

test('an attachment-only retry stops if its tag was moved or deleted', { skip }, t => {
  const { jobs, attach } = workflows();
  assert.equal(jobs.release.outputs.tag_object, '${{ steps.plan.outputs.tag_object }}');
  assert.equal(attach.env.TAG_OBJECT, '${{ needs.release.outputs.tag_object }}');
  const f = fixture(t);
  for (const LIVE_OBJECT of ['', later]) assert.notEqual(f.launch({ LIVE_OBJECT }).status, 0);
  assert.deepEqual(f.uploads(), []);
});
