import { resolve } from "node:path";

if (!process.env.EDSOC_DATA_DIR) process.env.EDSOC_DATA_DIR = resolve(".data");
import { cp } from 'node:fs/promises';

await cp('public', '.next/standalone/public', { recursive: true });
await cp('archive-media', '.next/standalone/archive-media', { recursive: true });
await cp('.next/static', '.next/standalone/.next/static', { recursive: true });
await import('../.next/standalone/server.js');
