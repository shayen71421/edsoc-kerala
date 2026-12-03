import path from 'node:path';
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { promisify } from 'node:util';
import { seed } from './content';
import { dataDir, readJson, writeJson, withWriteLock } from './store';
import { sections } from './sections';

const derive = promisify(scrypt);
const accountsFile = 'accounts.json';

export { dataDir };
export const mediaDir = path.join(dataDir, 'media');
const sessionName = 'edsoc_session_v2';
const sessionAge = 60 * 60 * 8;
const loginAttempts = new Map();
const loginWindow = 15 * 60 * 1000;

export function configured() {
  return Boolean(process.env.CMS_USERNAME && (process.env.CMS_PASSWORD_HASH || process.env.CMS_PASSWORD) && (process.env.CMS_SESSION_SECRET?.length ?? 0) >= 32);
}

function equal(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sign(payload) {
  return createHmac('sha256', process.env.CMS_SESSION_SECRET)
    .update(payload).digest('hex');
}

export async function listAccounts() {
  return await readJson(accountsFile, []);
}

export function adminEmail() {
  return process.env.CMS_USERNAME?.trim().toLowerCase() || '';
}

function owner() {
  return { email: adminEmail(), role: 'admin', permissions: Object.keys(sections),
    hash: process.env.CMS_PASSWORD_HASH, revision: sign(process.env.CMS_PASSWORD_HASH || process.env.CMS_PASSWORD) };
}

async function accountFor(email) {
  if (email === adminEmail()) return owner();
  return (await listAccounts()).find(account => account.email === email && account.enabled);
}

export async function currentAccount() {
  if (!configured()) return null;
  const token = (await cookies()).get(sessionName)?.value;
  if (!token || token.length > 1400) return null;
  const [payload, signature, extra] = token.split('.');
  if (extra || !signature || !equal(signature, sign(payload))) return null;
  try {
    const { email, revision, expiry } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (expiry <= Date.now()) return null;
    const account = await accountFor(email);
    return account?.revision === revision ? account : null;
  } catch { return null; }
}

export function canEdit(account, section) {
  return Boolean(account && (account.role === 'admin' || account.permissions?.includes(section)));
}

export async function isEditor(section = 'home') {
  return canEdit(await currentAccount(), section);
}

export async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}

export async function authenticate(username, password) {
  if (!configured()) return false;
  const requestHeaders = await headers();
  const address = requestHeaders.get('x-real-ip') || requestHeaders.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'local';
  const now = Date.now();
  for (const [key, entry] of loginAttempts) {
    if (entry.expiry <= now) loginAttempts.delete(key);
  }
  const attempt = loginAttempts.get(address) || { count: 0, expiry: now + loginWindow };
  if (attempt.count >= 8) return false;
  if (loginAttempts.size >= 1000 && !loginAttempts.has(address)) return false;
  attempt.count++;
  loginAttempts.set(address, attempt);
  const account = await accountFor(username.trim().toLowerCase());
  if (!account) return false;
  const [salt, digest] = (account.hash || '').split(':');
  const match = digest
    ? equal((await derive(password, salt, 64)).toString('hex'), digest)
    : account.email === adminEmail() && Boolean(process.env.CMS_PASSWORD) && equal(password, process.env.CMS_PASSWORD);
  if (!match) return false;
  loginAttempts.delete(address);
  const payload = Buffer.from(JSON.stringify({ email: account.email, revision: account.revision, expiry: now + sessionAge * 1000 })).toString('base64url');
  (await cookies()).set(sessionName, payload + '.' + sign(payload), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && process.env.CMS_ALLOW_HTTP !== '1', path: '/', maxAge: sessionAge
  });
  return true;
}

export async function endSession() {
  (await cookies()).delete(sessionName);
}

export async function updateAccounts(actor, update) {
  return withWriteLock(async () => {
    const accounts = await listAccounts();
    const active = actor?.email === adminEmail() ? owner()
      : accounts.find(account => account.email === actor?.email && account.enabled);
    if (active?.role !== 'admin' || active.revision !== actor?.revision) throw new Error('Administrator access is required.');
    await writeJson(accountsFile, await update(accounts));
  });
}

export async function readContent(draft = false) {
  const published = await readJson('published.json', {});
  const saved = draft ? await readJson('draft.json', published) : published;
  return { ...seed, ...saved,
    headline: saved.headline === 'Engineering education.\nBetter together.' ? seed.headline : saved.headline || seed.headline };
}

export async function saveContent(content, publish) {
  return withWriteLock(async () => {
    const latest = await readContent(true);
    if ((latest.revision || '') !== (content.revision || '')) return null;
    const saved = { ...latest, ...content, revision: randomBytes(16).toString('hex') };
    await writeJson('draft.json', saved);
    if (publish) await writeJson('published.json', saved);
    return saved.revision;
  });
}
