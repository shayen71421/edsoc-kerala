import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { isEditor, mediaDir, readContent } from '../../../lib/cms';
import { paperPdfPath } from '../../../lib/urls';
import { readCollection } from '../../../lib/collections';

const collections = ['events', 'upcoming', 'achievements', 'gallery', 'execom', 'award-winners'];

export async function GET(_request, { params }) {
  const { name } = await params;
  const missing = () => new Response(null, { status: 404 });
  if (paperPdfPath.test('/media/' + name)) {
    const { entries } = await readCollection('papers');
    const paper = entries.find(entry => entry.pdf === '/media/' + name);
    if (!paper && !await isEditor('papers')) return missing();
    try {
      return new Response(await readFile(path.join(mediaDir, name)), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="' + (paper?.slug || 'paper') + '.pdf"',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store'
        }
      });
    } catch (error) {
      if (error.code === 'ENOENT') return missing();
      throw error;
    }
  }
  const match = /^(?:(home|events|upcoming|achievements|gallery|sb-chapters|execom|award-winners)-)?[a-f0-9-]{36}\.webp$/.exec(name);
  if (!match) return missing();
  const url = '/media/' + name;
  const section = match[1] || 'home';
  const content = await readContent();
  const isPublicHome = content.heroImage === url || content.featuredImage === url || content.programs.some(program => program.image === url);
  const groups = section === 'home' ? (match[1] ? [] : collections) : section === 'sb-chapters' ? [] : [section];
  const all = await Promise.all(groups.map(readCollection));
  const isPublic = isPublicHome || all.some(group => group.entries.some(entry => entry.image === url || entry.poster === url));
  if (!isPublic && !await isEditor(section)) return missing();
  try {
    return new Response(await readFile(path.join(mediaDir, name)), {
      headers: { 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }
    });
  } catch (error) {
    if (error.code === 'ENOENT') return missing();
    throw error;
  }
}
