import test from 'node:test';
import assert from 'node:assert/strict';
import { health } from './deployment-checks.mjs';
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
