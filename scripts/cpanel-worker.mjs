// Runs privately under the hosting account, invoked by a temporary cPanel cron.
// No API credentials are sent to this worker. Raw errors never leave the host.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify, parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

const exec = promisify(execFile);
export const HOME = '/home2/edsockcieeekeral';
export const RELEASE = /^r-[a-f0-9]{40}-[0-9]+-[0-9]+$/;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
class DeploymentError extends Error {}
export function check(value, message = 'Validation failed') {
  if (!value) throw new DeploymentError(message);
}
export async function exists(file) {
  try { await fs.lstat(file); return true; } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}
export async function atomic(file, value) {
  const temporary = file + '.tmp';
  await fs.writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
  await fs.rename(temporary, file);
}
export function paths(home, release) {
  check(RELEASE.test(release), 'Invalid release identifier');
  check(path.isAbsolute(home) && path.normalize(home) === home, 'Invalid home');
  const root = path.join(home, '.edsoc-deploy');
  const job = path.join(root, release);
  return { home, root, job, stage: path.join(job, release),
    app: path.join(home, 'edsoc-next-stable'), data: path.join(home, '.edsoc-cms-data'),
    config: path.join(home, '.edsoc-preview.env'), previous: path.join(job, 'previous'),
    failed: path.join(job, 'failed'), release };
}

export async function noSymlinks(file, home) {
  check(file === home || file.startsWith(home + '/'), 'Path outside account');
  let current = home;
  for (const part of ['', ...path.relative(home, file).split('/').filter(Boolean)]) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    check(!stat.isSymbolicLink(), 'Symlink in managed path');
  }
}

// All traversal is lstat-based. Neither backups nor cleanup follow symlinks.
export async function inventory(root, relative = '') {
  const result = {};
  for (const name of (await fs.readdir(path.join(root, relative))).sort()) {
    const key = relative ? relative + '/' + name : name;
    const file = path.join(root, key);
    const stat = await fs.lstat(file);
    check(!stat.isSymbolicLink(), 'Symlink in release or data');
    if (stat.isDirectory()) Object.assign(result, await inventory(root, key));
    else {
      check(stat.isFile(), 'Unsupported filesystem entry');
      result[key] = hash(await fs.readFile(file));
    }
  }
  return result;
}

export function parseMapping(text, explicitBase = '') {
  const directive = name => {
    const matches = [...text.matchAll(new RegExp('^\\s*' + name + '\\s+(?:"([^"\\r\\n]+)"|([^\\s#]+))\\s*(?:#.*)?$', 'gmi'))];
    check(matches.length <= 1, 'Ambiguous Passenger directive');
    return matches[0]?.[1] || matches[0]?.[2];
  };
  const base = directive('PassengerBaseURI');
  check(base || explicitBase, 'Set DEPLOY_BASE_PATH and DEPLOY_HTACCESS after verifying Passenger');
  check(!base || !explicitBase || base === explicitBase, 'Configured base path differs from Passenger');
  const basePath = base || explicitBase;
  check(/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?$/.test(basePath), 'Invalid base path');
  return { app: directive('PassengerAppRoot'), node: directive('PassengerNodejs'),
    startup: directive('PassengerStartupFile'), basePath: basePath === '/' ? '' : basePath };
}

export async function inspect(p, request) {
  await noSymlinks(p.root, p.home);
  await noSymlinks(p.app, p.home);
  await noSymlinks(p.data, p.home);
  await noSymlinks(p.config, p.home);
  const candidates = request.htaccess ? [request.htaccess]
    : ['public_html/kerala-edsoc/.htaccess', 'public_html/education-society/.htaccess'];
  const found = [];
  for (const relative of candidates) {
    check(/^public_html\/(?:[A-Za-z0-9_-]+\/)*\.htaccess$/.test(relative), 'Invalid routing path');
    const file = path.join(p.home, relative);
    if (!await exists(file)) continue;
    await noSymlinks(file, p.home);
    const text = await fs.readFile(file, 'utf8');
    if (!/^\s*PassengerAppRoot\s/m.test(text)) continue;
    const mapping = parseMapping(text, request.basePath);
    if (mapping.app === p.app) found.push({ ...mapping, relative });
  }
  check(found.length === 1, 'Set DEPLOY_HTACCESS and DEPLOY_BASE_PATH: mapping is missing or ambiguous');
  const mapping = found[0];
  check(mapping.node === path.join(p.home, 'edsoc-node-runtime/bin/node'), 'Unexpected Passenger runtime');
  check(!mapping.startup || mapping.startup === 'app.js', 'Unexpected Passenger startup file');
  check(process.versions.node.startsWith('22.'), 'Hosting must use Node.js 22');
  check(process.platform === 'linux' && process.arch === 'x64', 'Hosting must be Linux x64');
  check(Boolean(process.report.getReport().header.glibcVersionRuntime), 'Hosting must use glibc');
  const config = parseEnv(await fs.readFile(p.config, 'utf8'));
  check(config.EDSOC_DATA_DIR === p.data, 'Private configuration must point to shared CMS data');
  check(config.CMS_USERNAME && config.CMS_PASSWORD_HASH && config.CMS_SESSION_SECRET?.length >= 32, 'Private CMS configuration incomplete');
  check(((await fs.stat(p.config)).mode & 0o077) === 0, 'Private configuration must be owner-only');
  const routing = {};
  let directory = path.dirname(mapping.relative);
  while (directory.startsWith('public_html')) {
    const relative = directory + '/.htaccess';
    const file = path.join(p.home, relative);
    if (await exists(file)) {
      await noSymlinks(file, p.home);
      routing[relative] = hash(await fs.readFile(file));
    }
    directory = path.dirname(directory);
  }
  return { status: 'ready', basePath: mapping.basePath, htaccess: mapping.relative,
    nodeVersion: process.versions.node, platform: process.platform, arch: process.arch,
    routing, configHash: hash(await fs.readFile(p.config)) };
}

export async function validateStage(p, request) {
  await noSymlinks(p.stage, p.home);
  const manifest = await json(path.join(p.stage, 'release-manifest.json'));
  check(manifest.commit === request.commit && manifest.basePath === request.inspection.basePath, 'Build configuration mismatch');
  check(manifest.nodeVersion === process.versions.node, 'Build and hosting Node versions differ');
  check(manifest.platform === process.platform && manifest.arch === process.arch, 'Native platform mismatch');
  const actual = await inventory(p.stage);
  delete actual['release-manifest.json'];
  check(JSON.stringify(actual) === JSON.stringify(manifest.files), 'Extracted release integrity failed');
  for (const file of ['app.js', 'server.mjs', 'package.json', '.next/BUILD_ID', '.next/required-server-files.json', 'release.json']) {
    check(actual[file], 'Required release file missing');
  }
  for (const directory of ['.next/static/', 'public/', 'archive-media/', 'node_modules/']) {
    check(Object.keys(actual).some(file => file.startsWith(directory)), 'Required release assets missing');
  }
  check(!Object.keys(actual).some(file => /(^|\/)(?:\.env[^/]*|\.data|accounts\.json)(\/|$)/.test(file)), 'Private data found in release');
  const config = await json(path.join(p.stage, '.next/required-server-files.json'));
  check(config.config.basePath === manifest.basePath, 'Next.js base path mismatch');
  // Load and exercise the packaged native dependency on the actual hosting OS.
  const require = createRequire(path.join(p.stage, 'package.json'));
  await require('sharp')({ create: { width: 1, height: 1, channels: 3, background: 'white' } }).webp().toBuffer();
  return require('proper-lockfile');
}

export async function backup(p, lockfile, inspection) {
  const name = 'backup-' + new Date().toISOString().slice(0, 10) + '-' + p.release;
  const directory = path.join(p.root, name);
  await fs.mkdir(directory, { mode: 0o700 });
  await fs.cp(p.app, path.join(directory, 'application'), { recursive: true, errorOnExist: true, force: false,
    filter: source => !['.next/cache', 'tmp'].some(skip => source === path.join(p.app, skip)) });
  await inventory(path.join(directory, 'application'));
  await fs.copyFile(p.config, path.join(directory, 'private.env'));
  await fs.chmod(path.join(directory, 'private.env'), 0o600);
  for (const relative of Object.keys(inspection.routing)) {
    const target = path.join(directory, 'routing', relative);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await fs.copyFile(path.join(p.home, relative), target);
    check(hash(await fs.readFile(target)) === inspection.routing[relative], 'Routing changed during backup');
  }
  check(hash(await fs.readFile(path.join(directory, 'private.env'))) === inspection.configHash, 'Configuration changed during backup');
  let compromised = false;
  const unlock = await lockfile.lock(p.data, {
    retries: { retries: 10, minTimeout: 100, maxTimeout: 1000 },
    onCompromised: () => { compromised = true; }
  });
  try {
    const before = await inventory(p.data);
    await fs.cp(p.data, path.join(directory, 'data'), { recursive: true, errorOnExist: true, force: false });
    const copied = await inventory(path.join(directory, 'data'));
    const after = await inventory(p.data);
    check(!compromised && JSON.stringify(before) === JSON.stringify(copied) && JSON.stringify(before) === JSON.stringify(after), 'CMS changed during snapshot');
  } finally { await unlock(); }
  const files = await inventory(directory);
  await atomic(path.join(directory, 'backup-manifest.json'), { release: p.release, files });
  await verifyBackup(directory);
  return directory;
}

export async function verifyBackup(directory) {
  const expected = await json(path.join(directory, 'backup-manifest.json'));
  const actual = await inventory(directory);
  delete actual['backup-manifest.json'];
  delete actual['verified.json'];
  check(JSON.stringify(expected.files) === JSON.stringify(actual), 'Backup integrity failed');
}

export async function restart(app) {
  await fs.mkdir(path.join(app, 'tmp'), { recursive: true });
  await fs.writeFile(path.join(app, 'tmp/restart.txt'), new Date().toISOString());
}

async function get(url) {
  const { stdout } = await exec('curl', ['--silent', '--fail', '--proto', '=https',
    '--connect-timeout', '60', '--max-time', '120', '--header', 'Cache-Control: no-cache',
    '--write-out', '\n%{http_code}\n%{content_type}', url], { timeout: 125000, maxBuffer: 12 * 1024 * 1024 });
  const split = stdout.lastIndexOf('\n');
  const previous = stdout.lastIndexOf('\n', split - 1);
  return { body: stdout.slice(0, previous), status: Number(stdout.slice(previous + 1, split)), type: stdout.slice(split + 1) };
}

export async function health(basePath, commit, { request = get, attempts = 5, delay = sleep } = {}) {
  const base = 'https://edsockc.ieeekerala.org' + basePath;
  const deadline = Date.now() + 10 * 60 * 1000;
  const read = async url => {
    check(Date.now() < deadline, 'Health deadline exceeded');
    return request(url);
  };
  const pages = ['', '/awards', '/achievements', '/execom', '/gallery', '/papers', '/fundings-received', '/admin'];
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      if (commit) {
        const marker = await read(base + '/deployment?check=' + Date.now());
        check(marker.status === 200 && JSON.parse(marker.body).commit === commit, 'Commit marker mismatch');
      }
      const html = [];
      for (const page of pages) {
        // Next.js uses the base URI without a trailing slash for subpath roots.
        const response = await read(base + (page || (basePath ? '' : '/')) + '?check=' + Date.now());
        check(response.status === 200 && /text\/html/.test(response.type) && /<h1[ >]/.test(response.body), 'Public page failed');
        if (page === '/admin') check(/Editor sign in/.test(response.body) && /type="password"/.test(response.body), 'CMS sign-in unavailable');
        html.push(response.body);
      }
      const sitemap = await read(base + '/sitemap.xml?check=' + Date.now());
      check(sitemap.status === 200 && /<urlset/.test(sitemap.body), 'Sitemap unavailable');
      const locations = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
      check(locations.length > 0 && locations.every(url => url === base || url.startsWith(base + '/')), 'Sitemap base path changed');
      const media = [...html.join('\n').matchAll(/(?:src|href)="([^"<>]*\/media\/[^"<>?]+)"/g)]
        .map(match => match[1]).find(url => url.startsWith(basePath + '/media/'));
      check(media, 'No representative CMS media found');
      const image = await read('https://edsockc.ieeekerala.org' + media);
      check(image.status === 200 && /^(image\/|application\/pdf)/.test(image.type) && image.body.length > 0, 'CMS media unavailable');
      const asset = await read(base + '/images/chapter.jpg');
      check(asset.status === 200 && /^image\//.test(asset.type), 'Static media unavailable');
      // Recheck last so an old process cannot satisfy most pages then hide a bad restart.
      if (commit) {
        const final = await read(base + '/deployment?check=' + Date.now());
        check(final.status === 200 && JSON.parse(final.body).commit === commit, 'Commit marker mismatch');
      }
      return;
    } catch {
      if (attempt === attempts - 1) throw new Error('Health verification failed');
      await delay(Math.min(30000, 5000 * 2 ** attempt));
    }
  }
}

export async function activate(p, backupDirectory, inspection, commit, verify = health) {
  let moved = false;
  try {
    await fs.rename(p.app, p.previous);
    moved = true;
    await fs.rename(p.stage, p.app);
    await restart(p.app);
    await verify(inspection.basePath, commit);
  } catch {
    if (!moved) throw new Error('Activation failed before moving application');
    // Never restore data/ or private.env during an automatic application rollback.
    try {
      if (await exists(p.app)) await fs.rename(p.app, p.failed);
      await fs.rename(p.previous, p.app);
      for (const relative of Object.keys(inspection.routing)) {
        const target = path.join(p.home, relative);
        await noSymlinks(target, p.home);
        await fs.copyFile(path.join(backupDirectory, 'routing', relative), target);
      }
      await restart(p.app);
      const previousMarker = path.join(p.app, 'release.json');
      const oldCommit = await exists(previousMarker) ? (await json(previousMarker)).commit : null;
      await verify(inspection.basePath, oldCommit);
    } catch { throw new Error('Rollback needs manual recovery'); }
    throw new Error('Deployment failed; previous application restored');
  }
}

export async function cleanup(p, retained) {
  // Only completed jobs and verified backups owned by this deployment system.
  for (const name of await fs.readdir(p.root)) {
    const target = path.join(p.root, name);
    if (target === retained || target === p.job) continue;
    if (/^backup-\d{4}-\d{2}-\d{2}-r-[a-f0-9]{40}-\d+-\d+$/.test(name)) {
      await noSymlinks(target, p.home);
      if (await exists(path.join(target, 'verified.json'))) await fs.rm(target, { recursive: true });
    } else if (RELEASE.test(name)) {
      await noSymlinks(target, p.home);
      const result = path.join(target, 'result.json');
      if (await exists(result) && ['success', 'failed'].includes((await json(result)).status)) {
        await fs.rm(target, { recursive: true });
      }
    }
  }
}

async function tick(job) {
  const release = path.basename(job);
  const p = paths(HOME, release);
  check(job === p.job, 'Invalid job directory');
  await noSymlinks(p.job, p.home);
  // Each phase is claimed exactly once. Interrupted phases require inspection,
  // never a blind replay of filesystem moves on the next cron tick.
  const phase = await exists(path.join(job, 'activate.json')) ? 'activate' : 'inspect';
  const resultFile = path.join(job, phase === 'inspect' ? 'inspection.json' : 'result.json');
  if (await exists(resultFile)) return;
  try { await fs.mkdir(path.join(job, phase + '.claimed'), { mode: 0o700 }); }
  catch (error) { if (error.code === 'EEXIST') return; throw error; }
  let locked = false;
  let stage = 'preflight';
  try {
    const request = await json(path.join(job, phase === 'inspect' ? 'request.json' : 'activate.json'));
    check(request.release === release && request.commit === release.slice(2, 42), 'Invalid release request');
    check(Date.now() < request.expires, 'Deployment request expired');
    const inspection = await inspect(p, request);
    if (phase === 'inspect') { await atomic(resultFile, inspection); return; }
    await fs.mkdir(path.join(p.root, 'active.lock'), { mode: 0o700 });
    locked = true;
    await atomic(path.join(p.root, 'active.lock', 'owner.json'), { release, pid: process.pid });
    check(JSON.stringify(inspection) === JSON.stringify(request.inspection), 'Hosting configuration changed after build');
    stage = 'staging validation';
    const lockfile = await validateStage(p, request);
    stage = 'previous application health';
    const oldMarker = path.join(p.app, 'release.json');
    await health(inspection.basePath, await exists(oldMarker) ? (await json(oldMarker)).commit : null);
    stage = 'backup';
    const saved = await backup(p, lockfile, inspection);
    // Recheck routing and private configuration immediately before activation.
    check(JSON.stringify(await inspect(p, request)) === JSON.stringify(inspection), 'Hosting configuration changed after backup');
    stage = 'activation';
    await activate(p, saved, inspection, request.commit);
    await atomic(path.join(saved, 'verified.json'), { commit: request.commit, date: new Date().toISOString() });
    stage = 'cleanup';
    await cleanup(p, saved);
    await fs.rm(p.previous, { recursive: true, force: true });
    await fs.rm(path.join(p.job, 'release.zip'), { force: true });
    await atomic(resultFile, { status: 'success', commit: request.commit, backup: path.basename(saved) });
  } catch (error) {
    // A failed rollback leaves the global interlock for manual recovery.
    if (error.message === 'Rollback needs manual recovery') locked = false;
    // Only our fixed labels cross the API; filesystem errors may include secrets.
    const recovery = error instanceof DeploymentError || ['Rollback needs manual recovery', 'Deployment failed; previous application restored'].includes(error.message)
      ? error.message : 'Stopped during ' + stage;
    await atomic(resultFile, { status: 'failed', stage, recovery });
  } finally {
    if (locked) await fs.rm(path.join(p.root, 'active.lock'), { recursive: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  tick(process.argv[2]).catch(() => { process.exitCode = 1; });
}
