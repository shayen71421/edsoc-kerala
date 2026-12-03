import { memberPath, members, rosterYears } from './execom/roster';
import { relatedOptions } from '../lib/collections';
import { canonicalUrl } from '../lib/seo';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const details = await relatedOptions();
  const paths = new Set(['/', '/events', '/upcoming', '/achievements', '/awards', '/sb-chapters', '/gallery', '/papers', '/fundings-received', '/execom']);
  for (const { href } of details) {
    if (href !== '/events/chapter-achievement') paths.add(href);
  }
  const committee = await members();
  for (const year of rosterYears(committee)) paths.add('/execom/' + year);
  for (const member of committee) paths.add(memberPath(member));
  return Array.from(paths, path => ({ url: canonicalUrl(path) }));
}
