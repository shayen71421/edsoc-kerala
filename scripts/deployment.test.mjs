import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import lockfile from 'proper-lockfile';
import { activate, backup, cleanup, exists, health, inventory, noSymlinks, parseMapping, paths, validateStage, verifyBackup } from './cpanel-worker.mjs';
import { createHash } from 'node:crypto';

const commit = 'a'.repeat(40);
const release = 'r-' + commit + '-1-1';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'edsoc-deploy-test-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const p = paths(home, release);
  for (const directory of [p.app, p.stage, p.data, path.join(home, 'public_html/kerala-edsoc')]) {
    await fs.mkdir(directory, { recursive: true });
  }
  await fs.writeFile(path.join(p.app, 'app.js'), 'previous application');
  await fs.writeFile(path.join(p.stage, 'app.js'), 'new application');
  await fs.writeFile(p.config, 'PRIVATE_TEST_CONFIGURATION');
  await fs.writeFile(path.join(p.data, 'accounts.json'), '[{"email":"local-test@example.invalid"}]');
  await fs.writeFile(path.join(p.data, 'published.json'), '{"title":"before"}');
  await fs.mkdir(path.join(p.data, 'media'));
  await fs.writeFile(path.join(p.data, 'media/test.webp'), 'original media');
  const relative = 'public_html/kerala-edsoc/.htaccess';
  const routing = 'PassengerAppRoot ' + p.app + '\nPassengerBaseURI /kerala-edsoc\n';
  await fs.writeFile(path.join(home, relative), routing);
  const inspection = { basePath: '/kerala-edsoc', routing: { [relative]: digest(routing) }, configHash: digest('PRIVATE_TEST_CONFIGURATION') };
  return { p, inspection, relative, routing };
}

test('successful activation retains shared records, accounts, media and private configuration', async t => {
  const { p, inspection } = await fixture(t);
  const before = await inventory(p.data);
  const saved = await backup(p, lockfile, inspection);
  await verifyBackup(saved);
  let checked = 0;
  await activate(p, saved, inspection, commit, async (base, version) => {
    assert.equal(base, '/kerala-edsoc');
    assert.equal(version, commit);
    assert.equal(await fs.readFile(path.join(p.app, 'app.js'), 'utf8'), 'new application');
    checked++;
  });
  assert.equal(checked, 1);
  assert.deepEqual(await inventory(p.data), before);
  assert.equal(await fs.readFile(p.config, 'utf8'), 'PRIVATE_TEST_CONFIGURATION');
  assert.ok(await exists(path.join(p.app, 'tmp/restart.txt')));
  assert.equal((await fs.stat(saved)).mode & 0o777, 0o700);
});

test('health failure rolls back application and routing while retaining edits made after snapshot', async t => {
  const { p, inspection, relative, routing } = await fixture(t);
  const saved = await backup(p, lockfile, inspection);
  let calls = 0;
  await assert.rejects(activate(p, saved, inspection, commit, async () => {
    calls++;
    if (calls === 1) {
      await fs.writeFile(path.join(p.data, 'published.json'), '{"title":"edited during deployment"}');
      await fs.writeFile(path.join(p.data, 'media/new.webp'), 'new upload');
      await fs.writeFile(path.join(p.home, relative), 'broken routing');
      throw new Error('health failed');
    }
    assert.equal(await fs.readFile(path.join(p.app, 'app.js'), 'utf8'), 'previous application');
  }), /previous application restored/);
  assert.equal(calls, 2);
  assert.equal(await fs.readFile(path.join(p.home, relative), 'utf8'), routing);
  assert.equal(await fs.readFile(path.join(p.data, 'published.json'), 'utf8'), '{"title":"edited during deployment"}');
  assert.equal(await fs.readFile(path.join(p.data, 'media/new.webp'), 'utf8'), 'new upload');
  assert.equal(await fs.readFile(path.join(saved, 'data/published.json'), 'utf8'), '{"title":"before"}');
  await verifyBackup(saved);
});

test('failed move after original directory rename restores original path', async t => {
  const { p, inspection } = await fixture(t);
  const saved = await backup(p, lockfile, inspection);
  await fs.rm(p.stage, { recursive: true });
  await assert.rejects(activate(p, saved, inspection, commit, async () => {}), /previous application restored/);
  assert.equal(await fs.readFile(path.join(p.app, 'app.js'), 'utf8'), 'previous application');
});

test('failed backup leaves the original application in place', async t => {
  const { p, inspection } = await fixture(t);
  await fs.symlink('/tmp', path.join(p.data, 'unsafe'));
  await assert.rejects(backup(p, lockfile, inspection), /Symlink/);
  assert.equal(await fs.readFile(path.join(p.app, 'app.js'), 'utf8'), 'previous application');
  assert.equal(await exists(p.previous), false);
});

test('corrupt extracted files and missing required files stop staging validation', async t => {
  const { p, inspection } = await fixture(t);
  const request = { commit, inspection };
  const manifest = { commit, basePath: inspection.basePath, nodeVersion: process.versions.node,
    platform: process.platform, arch: process.arch, files: await inventory(p.stage) };
  await fs.writeFile(path.join(p.stage, 'release-manifest.json'), JSON.stringify(manifest));
  await assert.rejects(validateStage(p, request), /Required release file missing/);
  await fs.writeFile(path.join(p.stage, 'app.js'), 'corrupted after extraction');
  await assert.rejects(validateStage(p, request), /integrity failed/);
  assert.equal(await fs.readFile(path.join(p.app, 'app.js'), 'utf8'), 'previous application');
});

test('snapshot shares the application write lock and excludes a concurrent writer', async t => {
  const { p, inspection } = await fixture(t);
  const unlock = await lockfile.lock(p.data);
  let finished = false;
  const snapshot = backup(p, lockfile, inspection).then(saved => { finished = true; return saved; });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(finished, false);
  await fs.writeFile(path.join(p.data, 'published.json'), '{"title":"complete write"}');
  await unlock();
  const saved = await snapshot;
  assert.equal(await fs.readFile(path.join(saved, 'data/published.json'), 'utf8'), '{"title":"complete write"}');
});

function healthy(url, version = commit) {
  if (url.includes('/deployment?')) return { status: 200, body: JSON.stringify({ commit: version }), type: 'application/json' };
  if (url.includes('/sitemap.xml?')) return { status: 200, body: '<urlset><url><loc>https://edsockc.ieeekerala.org/kerala-edsoc/awards</loc></url></urlset>', type: 'application/xml' };
  if (url.includes('/media/') || url.endsWith('.jpg')) return { status: 200, body: 'image', type: 'image/webp' };
  return { status: 200, body: '<h1>Editor sign in</h1><input type="password"><img src="/kerala-edsoc/media/test.webp">', type: 'text/html' };
}

test('health checks every required route, media and both process markers', async () => {
  const urls = [];
  await health('/kerala-edsoc', commit, { request: async url => { urls.push(url); return healthy(url); }, attempts: 1 });
  for (const route of ['/awards?', '/achievements?', '/execom?', '/gallery?', '/papers?', '/fundings-received?', '/admin?', '/sitemap.xml?', '/media/', '/images/']) {
    assert.ok(urls.some(url => url.includes(route)), route);
  }
  assert.equal(urls.filter(url => url.includes('/deployment?')).length, 2);
});

test('stale process marker and incorrect sitemap fail health verification', async () => {
  await assert.rejects(health('/kerala-edsoc', commit, { request: async url => healthy(url, 'old'), attempts: 1 }), /Health verification failed/);
  await assert.rejects(health('/education-society', commit, { request: async url => healthy(url), attempts: 1 }), /Health verification failed/);
});

test('health read failures retry with bounded backoff', async () => {
  let failed = false;
  const delays = [];
  await health('/kerala-edsoc', commit, { request: async url => {
    if (!failed) { failed = true; throw new Error('temporary failure'); }
    return healthy(url);
  }, attempts: 2, delay: async ms => delays.push(ms) });
  assert.deepEqual(delays, [5000]);
});

test('legacy rollback does not require a marker that did not exist in the old app', async () => {
  await health('/kerala-edsoc', null, { request: async url => {
    assert.ok(!url.includes('/deployment?'));
    return healthy(url);
  }, attempts: 1 });
});

test('mapping preserves public URI; missing or conflicting URI requires explicit configuration', () => {
  assert.equal(parseMapping('PassengerBaseURI /education-society\n').basePath, '/education-society');
  assert.throws(() => parseMapping('PassengerAppRoot /example\n'), /DEPLOY_BASE_PATH/);
  assert.equal(parseMapping('', '/kerala-edsoc').basePath, '/kerala-edsoc');
  assert.throws(() => parseMapping('PassengerBaseURI /kerala-edsoc\n', '/education-society'), /differs/);
  assert.throws(() => paths('/tmp', '../public_html'), /Invalid release/);
});

test('cleanup removes only completed jobs and superseded verified deployment backups', async t => {
  const { p, inspection } = await fixture(t);
  const retained = await backup(p, lockfile, inspection);
  const old = path.join(p.root, 'backup-2026-01-01-r-' + 'b'.repeat(40) + '-1-1');
  const other = path.join(p.root, 'unrelated');
  for (const dir of [old, other]) await fs.mkdir(dir);
  await fs.writeFile(path.join(old, 'verified.json'), '{}');
  await cleanup(p, retained);
  assert.ok(await exists(retained));
  assert.ok(await exists(other));
  assert.equal(await exists(old), false);
  await fs.symlink('/tmp', path.join(p.root, 'unsafe'));
  await assert.rejects(noSymlinks(path.join(p.root, 'unsafe'), p.home), /Symlink/);
});
