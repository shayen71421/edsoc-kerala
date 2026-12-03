import { connection } from 'next/server';
import { awards, awardWinners } from './awards-archive';
import { papers, funding } from './research-archive';
import execomArchive from './execom-archive.json';
import archive from './legacy-archive.json';
import archiveMedia from './legacy-media.json';
import { compareEntries, validDate } from './dates';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { dataDir, readJson, writeJson, withWriteLock } from './store';
import { sections } from './sections';
import { events, upcoming, chapters, gallery } from './public-content';

const awardPoster = '/images/chapter.jpg';
const award = events.find(event => event.slug === 'chapter-achievement');
const retiredLinks = new Set([
  'https://eduzest.edsockc.tech/',
  'https://edsockc.ieeekerala.org/e-kites4.0/',
  'https://r10.ieee.org/kerala-es/blog/2022/01/16/closing-ceremony-of-r-step/',
  'https://r10.ieee.org/kerala-es/education-society-sb-chapters/',
  'https://r10.ieee.org/kerala-es/recent-events/',
  'https://ieee-edusociety.org/awards/awards-recognitions/about-awards/chapter-achievement-award'
]);
const defaults = {
  events: events.filter(event => event !== award).map(event => ({ ...event, links: [] })),
  upcoming,
  papers,
  awards,
  'award-winners': awardWinners,
  execom: execomArchive,
  'fundings-received': funding,
  achievements: [{
    ...award, links: [],
    poster: awardPoster, posterAlt: 'IEEE EdSoc Kerala Chapter members'
  }],
  'sb-chapters': chapters.map(([title, date], index) => ({ slug: 'chapter-' + (index + 1), title, date })),
  gallery: gallery.map((photo, index) => ({
    ...photo, slug: 'photo-' + (index + 1), related: 'achievements:' + photo.eventSlug
  }))
};

function fileName(section) {
  if (!Object.hasOwn(sections, section) || !Object.hasOwn(defaults, section)) throw new Error('Unknown section.');
  return section + '.json';
}

const archiveVersion = 1;
const archiveSections = ['events', 'upcoming', 'achievements'];

function archiveEntries(section, entries) {
  if (section === 'upcoming') return entries.filter(entry => !(entry.slug === 'upcoming-880248b8-33e9-4c40-b14a-1e0c611b19bc' && entry.title === 'ewrewr' && entry.description === 'ewrfeew'));
  const existing = entries.map(entry => section === 'achievements' && entry.slug === 'chapter-achievement' &&
    entry.poster === '/media/achievements-a4292093-39d7-4d3c-a07a-e0328d2e1b39.webp'
    ? { ...entry, poster: awardPoster, posterAlt: 'IEEE EdSoc Kerala Chapter members', period: '2024' } : entry);
  const known = new Set(existing.flatMap(entry => [entry.slug, entry.title.trim().toLowerCase()]));
  return [...existing, ...archive[section]
    .filter(entry => !known.has(entry.slug) && !known.has(entry.title.trim().toLowerCase()))
    .map((entry, index) => ({
      ...entry, posterTitle: entry.title, theme: ['orange', 'light', 'dark'][index % 3],
      programme: section === 'events' ? 'EdSoc Kerala Chapter' : 'IEEE Education Society',
      links: [], markdown: ''
    }))];
}

const mediaVersion = 2;

function needsArchiveUpdate(section, stored) {
  return archiveSections.includes(section) && !(stored.archiveVersion >= archiveVersion);
}

function needsMediaUpdate(section, stored) {
  return Object.hasOwn(archiveMedia, section) && !(stored.mediaVersion >= mediaVersion);
}

async function applyArchiveMedia(section, entries) {
  const destination = path.join(dataDir, 'media');
  await mkdir(destination, { recursive: true, mode: 0o700 });
  return Promise.all(entries.map(async entry => {
    const asset = archiveMedia[section][entry.slug];
    if (!asset) {
      const isEduZestTestImage = entry.slug === 'eduzest' &&
        entry.poster === '/media/events-307f9d8b-afde-41d5-af22-03e25194c724.webp';
      return isEduZestTestImage ? { ...entry, poster: '', posterAlt: '' } : entry;
    }
    const file = path.basename(asset.poster);
    const hash = createHash('sha256').update(section + ':' + entry.slug).digest('hex');
    const id = [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
    const name = section + '-' + id + '.webp';
    await copyFile(path.join(process.cwd(), 'archive-media', file), path.join(destination, name));
    return { ...entry, poster: '/media/' + name, posterAlt: asset.posterAlt };
  }));
}

const robinAwardPost = {
  label: 'Chapter announcement on Instagram',
  url: 'https://www.instagram.com/p/DeZ6i2KBWtc/'
};

function needsAwardPosterUpdate(section, stored) {
  return section === 'achievements' && !stored.robinAwardPosterImported;
}

async function applyAwardPoster(entries) {
  return Promise.all(entries.map(async entry => {
    if (entry.slug !== 'student-leadership-award-2026') return entry;
    const links = entry.links || [];
    const updated = {
      ...entry,
      links: links.some(link => link.url === robinAwardPost.url) ? links : [...links, robinAwardPost]
    };
    if (entry.posterAlt !== archiveMedia.achievements[entry.slug].posterAlt) return updated;
    const destination = path.join(dataDir, 'media');
    const name = 'achievements-bc0a7af4-43fa-4c66-9be8-2fbb200d19b4.webp';
    await mkdir(destination, { recursive: true, mode: 0o700 });
    await copyFile(path.join(process.cwd(), 'archive-media', 'robin-francis-award.webp'), path.join(destination, name));
    return {
      ...updated, poster: '/media/' + name,
      posterAlt: 'Chapter announcement poster for Robin Francis, 2026 IEEE Education Society Student Leadership Award recipient'
    };
  }));
}

async function loadCollection(section) {
  const file = fileName(section);
  const fallback = { revision: '', entries: defaults[section] };
  const stored = await readJson(file, fallback);
  if (!needsArchiveUpdate(section, stored) && !needsMediaUpdate(section, stored) && !needsAwardPosterUpdate(section, stored)) return stored;
  return withWriteLock(async () => {
    const current = await readJson(file, fallback);
    const migrateArchive = needsArchiveUpdate(section, current);
    const migrateMedia = needsMediaUpdate(section, current);
    const migrateAwardPoster = needsAwardPosterUpdate(section, current);
    if (!migrateArchive && !migrateMedia && !migrateAwardPoster) return current;
    const entries = migrateArchive ? archiveEntries(section, current.entries) : current.entries;
    const withMedia = migrateMedia ? await applyArchiveMedia(section, entries) : entries;
    const updated = {
      ...current, revision: randomUUID(),
      ...(migrateArchive ? { archiveVersion } : {}),
      ...(migrateMedia ? { mediaVersion } : {}),
      ...(migrateAwardPoster ? { robinAwardPosterImported: true } : {}),
      entries: migrateAwardPoster ? await applyAwardPoster(withMedia) : withMedia
    };
    await writeJson(file, updated);
    return updated;
  });
}

export async function readCollection(section) {
  const stored = await loadCollection(section);
  if (!['events', 'upcoming', 'achievements'].includes(section)) return stored;
  return {
    ...stored,
    entries: stored.entries.map((entry) => ({
      ...entry,
      order: Number.isInteger(entry.order) && entry.order > 0 ? entry.order : null,
      date: validDate(entry.date) ? entry.date : (validDate(entry.period) ? entry.period : ''),
      featured: entry.featured === true,
      links: (entry.links || []).filter(link => !retiredLinks.has(link.url))
    })).sort(compareEntries(section))
  };
}

export async function saveCollection(section, revision, entries) {
  await loadCollection(section);
  return withWriteLock(async () => {
    const file = fileName(section);
    const current = await readJson(file, { revision: '' });
    if (current.revision !== revision) return null;
    const newRevision = randomUUID();
    await writeJson(file, { ...current, revision: newRevision, entries });
    return newRevision;
  });
}

export async function publishedEntries(section) {
  await connection();
  return (await readCollection(section)).entries;
}

export async function relatedOptions() {
  const groups = await Promise.all(['events', 'upcoming', 'achievements'].map(async section => ({
    section, entries: await publishedEntries(section)
  })));
  return groups.flatMap(({ section, entries }) => entries.map(entry => ({
    value: section + ':' + entry.slug, title: entry.title, section,
    href: (section === 'achievements' ? '/achievements/' : '/events/') + entry.slug
  })));
}
