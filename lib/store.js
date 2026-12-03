import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import lockfile from 'proper-lockfile';

export const dataDir = path.resolve(process.env.EDSOC_DATA_DIR || '.data');

export async function readJson(name, fallback) {
  try {
    return JSON.parse(await readFile(path.join(dataDir, name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function writeJson(name, value) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const destination = path.join(dataDir, name);
  const temporary = destination + '.' + randomUUID();
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600, flag: 'wx' });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function withWriteLock(operation) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const release = await lockfile.lock(dataDir, { retries: { retries: 7, minTimeout: 50, maxTimeout: 600 } });
  try { return await operation(); } finally { await release(); }
}
