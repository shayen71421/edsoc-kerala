// Local package validation and public health checks; no server-side worker.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
const exec = promisify(execFile);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function check(value, message = 'Validation failed') {
  if (!value) throw new Error(message);
}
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


if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  health(process.argv[2], process.argv[3] || null).then(() => {
    console.log('Public pages, sign-in, sitemap, media and release marker verified.');
  }).catch(() => { console.error('Public health verification failed.'); process.exitCode = 1; });
}
