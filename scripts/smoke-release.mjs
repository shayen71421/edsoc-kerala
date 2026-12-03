// Exercise the actual packaged server against disposable CMS data only.
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { health, check } from './deployment-checks.mjs';

const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'edsoc-smoke-'));
let child;
try {
  await promisify(execFile)('unzip', ['-q', path.resolve(process.argv[2]), '-d', temporary]);
  const [name] = await fs.readdir(temporary);
  const app = path.join(temporary, name);
  const release = JSON.parse(await fs.readFile(path.join(app, 'release.json')));
  const data = path.join(temporary, 'cms');
  await fs.mkdir(data);
  await fs.writeFile(path.join(temporary, '.edsoc-preview.env'),
    'CMS_USERNAME=smoke@example.invalid\nCMS_PASSWORD_HASH=local:unused\nCMS_SESSION_SECRET=' + 'x'.repeat(48) + '\nEDSOC_DATA_DIR=' + data + '\n', { mode: 0o600 });
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  child = spawn(process.execPath, ['app.js'], { cwd: app,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(port) }, stdio: 'ignore' });
  child.on('error', () => {});
  const request = async url => {
    const source = new URL(url);
    const local = 'http://127.0.0.1:' + port + source.pathname + source.search;
    const response = await fetch(local, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    return { status: response.status, body: await response.text(), type: response.headers.get('content-type') || '',
      redirect: response.headers.get('location') || '' };
  };
  await health(release.basePath, release.commit, { request, attempts: 5 });
  const accounts = await fs.readdir(data);
  check(accounts.includes('achievements.json'), 'Disposable CMS data was not initialized');
  console.log('Packaged server passed all public routes, CMS sign-in, sitemap, media and commit checks with isolated data.');
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
  await fs.rm(temporary, { recursive: true, force: true });
}
