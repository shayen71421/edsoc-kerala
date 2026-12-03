import { LinkedInIcon, WebsiteIcon } from '../link-icons';
import { cache } from 'react';
import { publishedEntries } from '../../lib/collections';
import { canonicalUrl, siteOrigin } from '../../lib/seo';
import { siteUrl } from '../../lib/urls';

export const members = cache(() => publishedEntries('execom'));

export function rosterYears(entries) {
  return [...new Set(entries.map(entry => entry.year))].sort((a, b) => b - a);
}

export function memberPath(member) {
  return '/execom/' + member.year + '/' + member.slug;
}

export function profileData(member) {
  const aliases = [member.linkedin, member.website].filter(Boolean);
  return {
    '@type': 'Person', '@id': canonicalUrl(memberPath(member)) + '#person',
    name: member.title, jobTitle: member.position, url: canonicalUrl(memberPath(member)),
    image: new URL(siteUrl(member.image), siteOrigin).href,
    ...(aliases.length > 0 && { sameAs: aliases })
  };
}

export function StructuredData({ data }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{
    __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')
  }} />;
}

export function Portrait({ member, eager = false }) {
  return <img className="ds-execom-photo" src={siteUrl(member.image)} alt={'Portrait of ' + member.title} loading={eager ? 'eager' : 'lazy'} width="560" height="560" />;
}

export function ProfileLinks({ member }) {
  if (!member.linkedin && !member.website) return null;
  return <div className="ds-execom-links">
    {member.linkedin && <a className="ds-icon-link" href={member.linkedin} aria-label={member.title + ' on LinkedIn'} title="LinkedIn"><LinkedInIcon /></a>}
    {member.website && <a className="ds-icon-link" href={member.website} aria-label={member.title + ' personal website'} title="Personal website"><WebsiteIcon /></a>}
  </div>;
}

export function YearLinks({ years, active }) {
  return <nav className="ds-execom-years" aria-label="Committee years">
    {years.map(year => <a key={year} href={siteUrl('/execom/' + year)} aria-current={year === active ? 'page' : undefined}>{year}</a>)}
  </nav>;
}
