import { cache } from 'react';
import { notFound } from 'next/navigation';
import { publishedEntries } from '../../../lib/collections';
import { EntryDetail } from '../../entry-detail';

const find = cache(async slug => (await publishedEntries('achievements')).find(entry => entry.slug === slug));

export async function generateMetadata({ params }) {
  const entry = await find((await params).slug);
  return entry ? { title: entry.title + ' | IEEE EdSoc Kerala' } : {};
}

export default async function Achievement({ params }) {
  const entry = await find((await params).slug);
  if (!entry) notFound();
  return <EntryDetail section="achievements" entry={entry} />;
}
