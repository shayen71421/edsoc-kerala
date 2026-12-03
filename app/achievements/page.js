import { publishedEntries } from '../../lib/collections';
import { siteUrl } from '../../lib/urls';
import { Arrow, PageHeading, Site } from '../site-ui';

export const metadata = { title: 'Chapter Achievements | IEEE EdSoc Kerala' };

export default async function Achievements() {
  const entries = await publishedEntries('achievements');
  return <Site active="/achievements"><div className="ds-wrap ds-page">
    <PageHeading title="Chapter Achievements" description="Awards and recognitions earned by IEEE EdSoc Kerala." />
    {!entries.length && <p>No achievements published yet.</p>}
    <div className="ds-achievements">{entries.map(entry => <article className="ds-achievement" key={entry.slug}>
      {entry.poster && <img src={siteUrl(entry.poster)} alt={entry.posterAlt} loading="lazy" />}
      <div>{entry.featured && <p className="ds-featured">Featured</p>}<h2><a href={siteUrl('/achievements/' + entry.slug)}>{entry.title} <Arrow /></a></h2><p>{entry.description}</p></div>
    </article>)}</div>
  </div></Site>;
}
