import { notFound } from 'next/navigation';
import { canonicalUrl, siteOrigin } from '../../../../lib/seo';
import { siteUrl } from '../../../../lib/urls';
import { PageHeading, Site } from '../../../site-ui';
import { memberPath, members, Portrait, profileData, ProfileLinks, StructuredData } from '../../roster';

async function getMember(params) {
  const { year, slug } = await params;
  return (await members()).find(member => String(member.year) === year && member.slug === slug);
}

export async function generateMetadata({ params }) {
  const member = await getMember(params);
  if (!member) return {};
  const title = member.title + ' | IEEE EdSoc Kerala Execom ' + member.year;
  const description = member.title + ' served as ' + member.position + ' on the IEEE Education Society Kerala Chapter executive committee in ' + member.year + '.';
  const canonical = canonicalUrl(memberPath(member));
  const image = new URL(siteUrl(member.image), siteOrigin).href;
  return { title, description, alternates: { canonical }, openGraph: { title, description, url: canonical, images: [image] } };
}

export default async function MemberProfile({ params }) {
  const member = await getMember(params);
  if (!member) notFound();
  return <Site active="/execom"><div className="ds-wrap ds-section ds-execom">
    <a className="ds-back" href={siteUrl('/execom/' + member.year)}>← {member.year} executive committee</a>
    <article className="ds-execom-profile">
      <Portrait member={member} eager />
      <div>
        <PageHeading title={member.title} description={member.position} />
        {member.affiliation && <p className="ds-execom-affiliation">{member.affiliation}</p>}
        <p>{member.team === 'student' ? 'Student team' : 'Professional committee'} · {member.year}</p>
        <ProfileLinks member={member} />
      </div>
    </article>
    <StructuredData data={{ '@type': 'ProfilePage', mainEntity: profileData(member) }} />
  </div></Site>;
}
