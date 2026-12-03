import { notFound } from 'next/navigation';
import { canonicalUrl } from '../../../lib/seo';
import { siteUrl } from '../../../lib/urls';
import { PageHeading, Site } from '../../site-ui';
import { memberPath, members, Portrait, ProfileLinks, rosterYears, StructuredData, YearLinks } from '../roster';

export async function generateMetadata({ params }) {
  const { year } = await params;
  if (!(await members()).some(entry => String(entry.year) === year)) return {};
  const title = year + ' Executive Committee | IEEE EdSoc Kerala';
  const description = 'Meet the ' + year + ' professional executive committee and student team of the IEEE Education Society Kerala Chapter.';
  const canonical = canonicalUrl('/execom/' + year);
  return { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical } };
}

export default async function RosterPage({ params }) {
  const { year } = await params;
  const entries = await members();
  const roster = entries.filter(member => String(member.year) === year);
  if (!roster.length) notFound();

  return <Site active="/execom"><div className="ds-wrap ds-section ds-execom">
    <a className="ds-back" href={siteUrl('/execom')}>← Committee archive</a>
    <PageHeading title={'Execom ' + year} description="IEEE Education Society Kerala Chapter" />
    <YearLinks years={rosterYears(entries)} active={Number(year)} />
    <nav className="ds-execom-jumps" aria-label="Teams"><a href="#professional">Professional committee</a><a href="#student">Student team</a></nav>
    {[['professional','Professional committee'],['student','Student team']].map(([key,label]) => {
      const team = roster.filter(member => member.team === key);
      return <section className="ds-execom-team" key={key} id={key}>
        <h2>{label}</h2>
        {team.length ? <div className="ds-execom-grid">{team.map((member, index) => <article className="ds-execom-card" key={member.slug}>
          <a className="ds-execom-card-photo" href={siteUrl(memberPath(member))} aria-label={'Profile of ' + member.title}><Portrait member={member} eager={key === 'professional' && index < 4} /></a>
          <div className="ds-execom-card-body">
            <h3><a href={siteUrl(memberPath(member))}>{member.title}</a></h3>
            <p>{member.position}</p>
            {member.affiliation && <p className="ds-execom-affiliation">{member.affiliation}</p>}
            <ProfileLinks member={member} />
          </div>
        </article>)}</div> : <p>No members published for this team.</p>}
      </section>;
    })}
    <StructuredData data={{ '@type': 'ItemList', itemListElement: roster.map((member, i) => ({
      '@type': 'ListItem', position: i + 1, name: member.title, url: canonicalUrl(memberPath(member))
    })) }} />
  </div></Site>;
}
