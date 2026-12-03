import { publishedEntries } from '../../lib/collections';
import { siteUrl } from '../../lib/urls';
import { Arrow, EventCard, PageHeading, Site } from '../site-ui';

export const metadata = { title: 'Upcoming events | IEEE EdSoc Kerala' };

export default async function UpcomingPage() {
  const entries = await publishedEntries('upcoming');
  return <Site active="/upcoming"><div className="ds-wrap ds-page">
    <PageHeading title="Upcoming events" description="Upcoming chapter programmes and registration information." />
    {entries.length ? <div className="ds-grid ds-grid-three">{entries.map(event => <EventCard key={event.slug} event={event} />)}</div> : <div className="ds-empty">
      <h2>No upcoming events announced</h2><a href={siteUrl('/events')}>Browse past events <Arrow /></a>
    </div>}
  </div></Site>;
}
