import Markdown from 'react-markdown';
import { isEditor, readContent } from '../lib/cms';
import { siteUrl } from '../lib/urls';
import { membership } from '../lib/public-content';
import { publishedEntries } from '../lib/collections';
import { sampleAchievements, sampleEvents, sampleUpcomingEvents } from '../lib/layout-samples';
import { AchievementCarousel } from './achievement-carousel';
import { UpcomingTicker } from './upcoming-ticker';
import HeroDots from './hero-dots';
import { HorizontalScroll } from './horizontal-scroll';
import { Arrow, EventCard, Site } from './site-ui';

function Ticker({ entries }) {
  if (!entries.length) return null;
  return <div className="ds-upcoming-strip"><div className="ds-wrap ds-upcoming-inner">
    <a className="ds-upcoming-label" href={siteUrl('/upcoming')}>Upcoming events <Arrow /></a>
    <UpcomingTicker entries={entries} />
  </div></div>;
}

export default async function Home({ searchParams }) {
  const query = await searchParams;
  const draft = query.preview === 'draft' && await isEditor();
  const layout = process.env.EDSOC_LAYOUT_PREVIEW === '1' && query.layout === '1';
  const [content, events, achievements, upcoming] = await Promise.all([
    readContent(draft), publishedEntries('events'), publishedEntries('achievements'), publishedEntries('upcoming')
  ]);
  const visibleEvents = layout ? [...events, ...sampleEvents] : events;
  const visibleAchievements = layout ? [...achievements, ...sampleAchievements] : achievements;
  const [title, ...subtitle] = content.headline.split('\n');
  return <Site active="/">
    {draft && <div className="ds-preview-note"><a href={siteUrl('/admin')}>Draft preview · Back to editor</a></div>}
    {layout && <p className="ds-preview-note">Layout preview with sample entries</p>}
    <Ticker entries={layout ? [...upcoming, ...sampleUpcomingEvents] : upcoming} />
    <section className="ds-hero">
      <img className="ds-hero-image" src={siteUrl(content.heroImage)} alt={content.heroAlt} fetchPriority="high" />
      <HeroDots />
      <div className="ds-wrap ds-hero-inner">
        <h1>{title}{subtitle.length > 0 && <span>{subtitle.join(' ')}</span>}</h1>
        <p>{content.intro}</p>
        <a className="ds-button ds-primary" href={siteUrl('/events')}>Explore events <Arrow /></a>
      </div>
    </section>
    {visibleAchievements.length > 0 && <section className="ds-wrap ds-section ds-home-achievements">
      <div className="ds-section-top"><h2>Chapter achievements</h2><a href={siteUrl('/achievements')}>All achievements <Arrow /></a></div>
      <AchievementCarousel entries={visibleAchievements} />
    </section>}
    {visibleEvents.length > 0 && <section className="ds-wrap ds-section" id="chapter-events">
      <div className="ds-section-top"><h2>Chapter events</h2><a href={siteUrl('/events')}>All events <Arrow /></a></div>
      <HorizontalScroll label="chapter events" variant="events">{visibleEvents.map(event => <EventCard key={event.slug} event={event} />)}</HorizontalScroll>
    </section>}
    <section className="ds-about"><div className="ds-wrap ds-about-inner">
      <h2>About the chapter</h2>
      <div className="ds-about-copy">
        <Markdown skipHtml>{content.aboutBody}</Markdown>
        {content.vision && <section><h3>Vision</h3><Markdown skipHtml>{content.vision}</Markdown></section>}
        {content.mission && <section><h3>Mission</h3><Markdown skipHtml>{content.mission}</Markdown></section>}
        <a href={siteUrl('/sb-chapters')}>Find a student branch chapter <Arrow /></a>
      </div>
    </div></section>
    <section className="ds-membership"><div className="ds-wrap ds-membership-inner">
      <div><h2>Join IEEE Education Society</h2><p>Connect with educators and students working to improve engineering education.</p></div>
      <a href={membership} className="ds-button ds-primary">Join EdSoc <Arrow external /></a>
    </div></section>
  </Site>;
}
