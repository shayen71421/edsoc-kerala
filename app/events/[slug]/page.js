import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { publishedEntries } from '../../../lib/collections';
import { EntryDetail } from '../../entry-detail';

const find = cache(async slug => {
  const groups = await Promise.all(['events', 'upcoming'].map(async section => ({
    section, entry: (await publishedEntries(section)).find(event => event.slug === slug)
  })));
  return groups.find(group => group.entry);
});

export async function generateMetadata({ params }) {
  const result = await find((await params).slug);
  return result ? { title: result.entry.title + ' | IEEE EdSoc Kerala' } : {};
}

export default async function EventDetail({ params }) {
  const { slug } = await params;
  if (slug === 'chapter-achievement') redirect('/achievements/chapter-achievement');
  const result = await find(slug);
  if (!result) notFound();
  return <EntryDetail {...result} />;
}
