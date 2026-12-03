import { FacebookIcon, InstagramIcon, LinkedInIcon } from './link-icons';
import { displayDate } from '../lib/dates';
import { homeHref, siteUrl } from '../lib/urls';
import { membership } from '../lib/public-content';
import { publishedEntries } from '../lib/collections';

const menu = [['Events','/events'],['Upcoming Events','/upcoming'],['SB Chapters','/sb-chapters'],['Achievements','/achievements'],['Awards','/awards'],['Execom','/execom'],['Gallery','/gallery'],['Papers','/papers'],['Funding','/fundings-received']];

function Menu({ active, upcoming }) {
  return menu.map(([label, href]) => href === '/upcoming' && upcoming.length > 0
    ? <details className="ds-upcoming-menu" key={href}>
      <summary aria-current={active === href ? 'page' : undefined}>{label}</summary>
      <div className="ds-upcoming-links">
        <a href={siteUrl(href)} aria-current={active === href ? 'page' : undefined}>All upcoming events</a>
        {upcoming.map(event => <a key={event.slug} href={siteUrl('/events/' + event.slug)}>{event.title}</a>)}
      </div>
    </details>
    : <a key={href} href={siteUrl(href)} aria-current={active === href ? 'page' : undefined}>{label}</a>);
}

export function Arrow({ external = false }) {
  return <span className={external ? 'ds-arrow ds-arrow-external' : 'ds-arrow'} aria-hidden="true" />;
}

export async function Site({ active, children }) {
  const upcoming = await publishedEntries('upcoming');
  return <div className="ds-site">
    <a className="skip" href="#page-content">Skip to content</a>
    <header className="ds-header"><div className="ds-wrap ds-nav">
      <a className="ds-brand" href={homeHref} aria-label="IEEE Education Society Kerala Chapter home" aria-current={active === '/' ? 'page' : undefined}>
        <img src={siteUrl('/images/brand.png')} alt="" width="132" height="56" />
      </a>
      <nav className="ds-desktop" aria-label="Main navigation"><Menu active={active} upcoming={upcoming} /></nav>
      <a className="ds-join-link" href={membership}>Join EdSoc <Arrow external /></a>
      <details className="ds-mobile"><summary>Menu</summary><nav aria-label="Mobile navigation"><Menu active={active} upcoming={upcoming} /></nav></details>
    </div></header>
    <main id="page-content">{children}</main>
    <footer className="ds-footer"><div className="ds-wrap">
      <div className="ds-footer-inner">
        <div className="ds-footer-brand">
          <div className="ds-footer-logos">
            <a href="https://www.ieee.org/"><img className="ds-footer-ieee" src={siteUrl('/images/ieee-master-brand.svg')} alt="IEEE" /></a>
            <a href={homeHref}><img className="ds-footer-chapter" src={siteUrl('/images/brand.png')} alt="IEEE Education Society Kerala Chapter home" /></a>
          </div>
          <p>Advancing engineering education in Kerala through research, professional development, and student programmes.</p>
        </div>
        <nav className="ds-footer-nav" aria-label="IEEE organisations">
          <h2>IEEE network</h2>
          <a href="https://www.ieee.org/">IEEE <Arrow external /></a>
          <a href="https://ieee-edusociety.org/">IEEE Education Society <Arrow external /></a>
          <a href="https://ieeekerala.org/">IEEE Kerala Section <Arrow external /></a>
        </nav>
        <div className="ds-footer-social">
          <h2>Follow the chapter</h2>
          <div className="ds-footer-icons">
            <a className="ds-icon-link" href="https://www.linkedin.com/company/ieeeedsockerala/" aria-label="EdSoc Kerala on LinkedIn" title="LinkedIn"><LinkedInIcon /></a>
            <a className="ds-icon-link" href="https://www.facebook.com/ieeeedsockerala/" aria-label="EdSoc Kerala on Facebook" title="Facebook"><FacebookIcon /></a>
            <a className="ds-icon-link" href="https://www.instagram.com/ieeeedsockerala/" aria-label="EdSoc Kerala on Instagram" title="Instagram"><InstagramIcon /></a>
          </div>
          <a className="ds-button ds-outline ds-footer-contact" href="https://www.ieee.org/about/contact.html">Contact IEEE <Arrow external /></a>
        </div>
      </div>
      <p className="ds-footer-copyright">© {new Date().getUTCFullYear()} IEEE Education Society Kerala Chapter</p>
    </div></footer>
  </div>;
}

export function PageHeading({ title, description, children }) {
  return <div className="ds-page-heading"><h1>{title}</h1>{description && <p>{description}</p>}{children}</div>;
}

export function Poster({ event }) {
  return <div className={'ds-poster ds-poster-' + event.theme}>
    {event.poster ? <img src={siteUrl(event.poster)} alt={event.posterAlt} loading="lazy" /> : <>
      <span className="ds-poster-programme">{event.programme || '\u00a0'}</span>
      <span className="ds-poster-word">{event.posterTitle}</span>
      <span className="ds-poster-credit">IEEE EdSoc Kerala</span>
    </>}
  </div>;
}

export function EventCard({ event, base = '/events' }) {
  const body = <>
      <Poster event={event} />
      <div className="ds-event-info"><div>{event.featured && <span className="ds-featured">Featured</span>}<span>{displayDate(event)}</span><h3>{event.title}</h3></div><Arrow /></div>
  </>;
  return <article className="ds-event-card">{event.sample ? <div>{body}</div> :
    <a href={siteUrl(base + '/' + event.slug)}>{body}</a>}</article>;
}
