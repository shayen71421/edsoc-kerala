import Markdown from 'react-markdown';
import { displayDate } from '../lib/dates';
import { publishedEntries } from '../lib/collections';
import { routes } from '../lib/sections';
import { siteUrl } from '../lib/urls';
import { Arrow, Poster, Site } from './site-ui';

const labels = { events: 'All events', upcoming: 'Upcoming events', achievements: 'Chapter achievements' };

export async function EntryDetail({ section, entry }) {
  const list = routes[section];
  const photos = (await publishedEntries('gallery')).filter(photo => photo.related === section + ':' + entry.slug);
  return <Site active={list}><article className="ds-wrap ds-page">
    <a className="ds-back" href={siteUrl(list)}>← {labels[section]}</a>
    <div className="ds-detail">
      <div className="ds-detail-poster">{section === 'achievements' && entry.poster
        ? <img className="ds-achievement-image" src={siteUrl(entry.poster)} alt={entry.posterAlt} />
        : <Poster event={entry} />}</div>
      <div className="ds-detail-body">
        {displayDate(entry) && <p className="ds-event-period">{displayDate(entry)}</p>}<h1>{entry.title}</h1>
        <p className="ds-detail-intro">{entry.description}</p>
        {!!entry.markdown && <div className="ds-markdown"><Markdown skipHtml>{entry.markdown}</Markdown></div>}
        {entry.links.length > 0 && <div className="ds-entry-links">{entry.links.map(({label,url}, index) =>
          <a key={index} className="ds-button ds-outline" href={url}>{label} <Arrow external /></a>)}</div>}
      </div>
    </div>
    {photos.length > 0 && <section className="ds-section ds-related"><div className="ds-section-top"><h2>Related photos</h2><a href={siteUrl('/gallery')}>Gallery <Arrow /></a></div>
      <div className="ds-gallery">{photos.map(photo => <figure key={photo.slug}><img src={siteUrl(photo.image)} alt={photo.alt} loading="lazy" /><figcaption>{photo.title}</figcaption></figure>)}</div>
    </section>}
  </article></Site>;
}
