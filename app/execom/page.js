import { canonicalUrl } from '../../lib/seo';
import { siteUrl } from '../../lib/urls';
import { Arrow, PageHeading, Site } from '../site-ui';
import { members, rosterYears } from './roster';

const description = 'Meet the professional and student leaders of the IEEE Education Society Kerala Chapter. Browse the executive committee archive by year.';
export const metadata = {
  title: 'Executive Committee | IEEE EdSoc Kerala', description,
  alternates: { canonical: canonicalUrl('/execom') },
  openGraph: { title: 'Executive Committee | IEEE EdSoc Kerala', description, url: canonicalUrl('/execom') }
};

export default async function Execom() {
  const entries = await members();
  const years = rosterYears(entries);
  return <Site active="/execom"><div className="ds-wrap ds-section ds-execom">
    <PageHeading title="Executive committee" description="Professional and student teams of the IEEE Education Society Kerala Chapter." />
    {years.length ? <ul className="ds-execom-archive">
      {years.map(year => <li key={year}><a href={siteUrl('/execom/' + year)}>
        <strong>{year}</strong>
        <span>View committee <Arrow /></span>
      </a></li>)}
    </ul> : <p>No committee rosters have been published yet.</p>}
  </div></Site>;
}
