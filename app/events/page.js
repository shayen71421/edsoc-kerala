import { publishedEntries } from '../../lib/collections';
import { EventCard, PageHeading, Site } from '../site-ui';

export const metadata = { title: 'Events | IEEE EdSoc Kerala' };

export default async function Events() {
  const events = await publishedEntries('events');
  return <Site active="/events"><div className="ds-wrap ds-page">
    <PageHeading title="Events" description="Workshops, outreach and other programmes from IEEE EdSoc Kerala." />
    {events.length ? <div className="ds-grid ds-grid-three">{events.map(event => <EventCard key={event.slug} event={event} />)}</div> : <p>No past events listed.</p>}
  </div></Site>;
}
