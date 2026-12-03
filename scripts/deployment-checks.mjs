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

export async function get(url, execute = exec) {
  const { stdout } = await execute('curl', ['--silent', '--proto', '=https',
    '--connect-timeout', '120', '--max-time', '300', '--header', 'Cache-Control: no-cache',
    '--write-out', '\n%{http_code}\n%{content_type}\n%{redirect_url}', url], { timeout: 305000, maxBuffer: 12 * 1024 * 1024 });
  const split = stdout.lastIndexOf('\n');
  const previous = stdout.lastIndexOf('\n', split - 1);
  const bodyEnd = stdout.lastIndexOf('\n', previous - 1);
  return { body: stdout.slice(0, bodyEnd), status: Number(stdout.slice(bodyEnd + 1, previous)),
    type: stdout.slice(previous + 1, split), redirect: stdout.slice(split + 1) };
}

class HealthError extends Error {}
const expect = (value, reason) => { if (!value) throw new HealthError(reason); };

export async function health(basePath, commit, { request = get, attempts = 5, delay = sleep, report = () => {} } = {}) {
  const base = 'https://edsockc.ieeekerala.org' + basePath;
  const deadline = Date.now() + 10 * 60 * 1000;
  let current = 'Homepage';
  const read = async (url, label) => {
    current = label;
    const original = new URL(url);
    for (let redirects = 0; ; redirects++) {
      expect(Date.now() < deadline, 'health deadline exceeded');
      const response = await request(url);
      if (![301, 302, 303, 307, 308].includes(response.status)) {
        expect(response.status === 200, Number.isInteger(response.status) ? `HTTP ${response.status}` : 'invalid HTTP status');
        return response;
      }
      expect(redirects < 3, 'redirect limit exceeded');
      expect(response.redirect, 'redirect target missing');
      const next = new URL(response.redirect, url);
      // Follow slash canonicalization only; never request another origin or public path.
      expect(next.origin === original.origin && !next.username && !next.password &&
        next.pathname.replace(/\/$/, '') === original.pathname.replace(/\/$/, ''), 'redirect changed the public URL');
      url = next.href;
    }
  };
  const pages = [['', 'Homepage'], ['/awards', 'Awards'], ['/achievements', 'Achievements'], ['/execom', 'Execom'],
    ['/gallery', 'Gallery'], ['/papers', 'Papers'], ['/fundings-received', 'Funding'], ['/admin', 'CMS sign-in']];
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      if (commit) {
        const marker = await read(base + '/deployment?check=' + Date.now(), 'Commit marker');
        expect(JSON.parse(marker.body).commit === commit, 'commit marker mismatch');
      }
      const html = [];
      for (const [page, label] of pages) {
        const response = await read(base + (page || (basePath ? '' : '/')) + '?check=' + Date.now(), label);
        expect(/text\/html/.test(response.type) && /<h1[ >]/.test(response.body), 'expected page HTML missing');
        if (page === '/admin') expect(/Editor sign in/.test(response.body) && /type="password"/.test(response.body), 'sign-in form unavailable');
        html.push(response.body);
      }
      const sitemap = await read(base + '/sitemap.xml?check=' + Date.now(), 'Sitemap');
      expect(/<urlset/.test(sitemap.body), 'sitemap content unavailable');
      const locations = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
      expect(locations.length > 0 && locations.every(url => url === base || url.startsWith(base + '/')), 'sitemap base path changed');
      current = 'CMS media';
      const media = [...html.join('\n').matchAll(/(?:src|href)="([^"<>]*\/media\/[^"<>?]+)"/g)]
        .map(match => match[1]).find(url => url.startsWith(basePath + '/media/'));
      expect(media, 'no representative media found');
      const image = await read('https://edsockc.ieeekerala.org' + media, 'CMS media');
      expect(/^(image\/|application\/pdf)/.test(image.type) && image.body.length > 0, 'media content unavailable');
      const asset = await read(base + '/images/chapter.jpg', 'Static media');
      expect(/^image\//.test(asset.type), 'image content unavailable');
      // Recheck last so an old process cannot satisfy most pages then hide a bad restart.
      if (commit) {
        const final = await read(base + '/deployment?check=' + Date.now(), 'Commit marker');
        expect(JSON.parse(final.body).commit === commit, 'commit marker mismatch');
      }
      return;
    } catch (error) {
      const reason = error instanceof HealthError ? error.message : Number.isInteger(error?.code) ?
        `curl exit ${error.code}${error.code === 28 ? ' (timeout)' : ''}` : 'request or response validation failed';
      const detail = `${current}: ${reason}`;
      report(`Health attempt ${attempt + 1}/${attempts}: ${detail}`);
      if (attempt === attempts - 1 || Date.now() >= deadline) throw new HealthError(`Health verification failed: ${detail}`);
      await delay(Math.min(30000, 5000 * 2 ** attempt));
    }
  }
}


if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  health(process.argv[2], process.argv[3] || null, { report: message => console.error(message) }).then(() => {
    console.log('Public pages, sign-in, sitemap, media and release marker verified.');
  }).catch(error => { console.error(error instanceof HealthError ? error.message : 'Public health verification failed.'); process.exitCode = 1; });
}
