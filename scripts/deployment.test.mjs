import test from 'node:test';
import assert from 'node:assert/strict';
import { get, health } from './deployment-checks.mjs';
const commit = 'a'.repeat(40);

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

test('homepage slash redirect passes while every remaining health check still runs', async () => {
  const urls = [];
  await health('/kerala-edsoc', commit, { attempts: 1, request: async url => {
    urls.push(url);
    if (new URL(url).pathname === '/kerala-edsoc') {
      return { status: 301, redirect: '/kerala-edsoc/' };
    }
    return healthy(url);
  } });
  assert.ok(urls.includes('https://edsockc.ieeekerala.org/kerala-edsoc/'));
  assert.ok(urls.some(url => url.includes('/admin?')));
  assert.equal(urls.filter(url => url.includes('/deployment?')).length, 2);
});

test('redirects cannot change origin, public base, page or HTTPS', async () => {
  for (const redirect of ['https://other.invalid/kerala-edsoc/', '/education-society/',
    '/kerala-edsoc/admin', 'http://edsockc.ieeekerala.org/kerala-edsoc/',
    'https://user:private-secret@edsockc.ieeekerala.org/kerala-edsoc/']) {
    let requests = 0;
    await assert.rejects(health('/kerala-edsoc', null, { attempts: 1, request: async () => {
      requests++;
      return { status: 302, redirect };
    } }), /Homepage: redirect changed the public URL/);
    assert.equal(requests, 1);
  }
});

test('redirect loops stop after three redirects', async () => {
  let requests = 0;
  await assert.rejects(health('/kerala-edsoc', null, { attempts: 1, request: async () => {
    requests++;
    return { status: 308, redirect: '/kerala-edsoc/' };
  } }), /Homepage: redirect limit exceeded/);
  assert.equal(requests, 4);
});

test('health diagnostics identify the page and status without printing response data', async () => {
  const messages = [];
  await assert.rejects(health('/kerala-edsoc', commit, { attempts: 1, report: message => messages.push(message),
    request: async url => url.includes('/awards?') ?
      { status: 503, body: 'private-secret', type: 'private-secret' } : healthy(url)
  }), /Awards: HTTP 503/);
  assert.deepEqual(messages, ['Health attempt 1/1: Awards: HTTP 503']);
});

test('curl timeout diagnostics discard raw errors, request URLs and body content', async () => {
  const messages = [];
  await assert.rejects(health('/kerala-edsoc', null, { attempts: 1, report: message => messages.push(message),
    request: async () => { throw Object.assign(new Error('private-secret'), { code: 28, stderr: 'private-secret' }); }
  }), /Homepage: curl exit 28 \(timeout\)/);
  assert.deepEqual(messages, ['Health attempt 1/1: Homepage: curl exit 28 (timeout)']);
  await assert.rejects(health('/kerala-edsoc', commit, { attempts: 1, request: async () =>
    ({ status: 200, body: 'private-secret', type: 'application/json' })
  }), error => error.message === 'Health verification failed: Commit marker: request or response validation failed');
});

test('curl adapter preserves multiline bodies and uses longer verified HTTPS requests', async () => {
  const url = 'https://edsockc.ieeekerala.org/kerala-edsoc';
  for (const [body, status, type, redirect] of [
    ['<h1>Page</h1>\nmore\n', 200, 'text/html', ''],
    ['', 301, 'text/html', url + '/'], ['', 503, '', '']
  ]) {
    const response = await get(url, async (command, args, options) => {
      assert.equal(command, 'curl');
      assert.equal(args[args.indexOf('--connect-timeout') + 1], '120');
      assert.equal(args[args.indexOf('--max-time') + 1], '300');
      assert.equal(args[args.indexOf('--proto') + 1], '=https');
      assert.equal(options.timeout, 305000);
      for (const flag of ['--insecure', '--location', '--fail']) assert.ok(!args.includes(flag));
      return { stdout: `${body}\n${status}\n${type}\n${redirect}` };
    });
    assert.deepEqual(response, { body, status, type, redirect });
  }
});
