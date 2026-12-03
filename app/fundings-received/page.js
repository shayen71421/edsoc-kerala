import { publishedEntries } from '../../lib/collections';
import { compareEntries } from '../../lib/dates';
import { PageHeading, Site } from '../site-ui';

export const metadata = {
  title: 'Funding received | IEEE EdSoc Kerala',
  description: 'Funding received by the IEEE Education Society Kerala Chapter, itemised by project and year in US dollars.'
};

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });
const money = cents => currency.format(cents / 100);

export default async function FundingPage() {
  const records = (await publishedEntries('fundings-received')).sort(compareEntries('fundings-received'));
  const byYear = new Map();
  for (const record of records) {
    if (!byYear.has(record.year)) byYear.set(record.year, []);
    byYear.get(record.year).push(record);
  }
  return <Site active="/fundings-received">
    <div className="ds-wrap ds-section ds-research">
      <PageHeading title="Funding received" description="Chapter funding by project and year. All amounts are in US dollars." />
      {byYear.size > 0 && <nav className="ds-funding-index" aria-label="Funding years">
        {Array.from(byYear.keys(), year => <a key={year} href={'#year-' + year}>{year}</a>)}
      </nav>}
      <div className="ds-funding-list">{[...byYear].map(([year, projects]) => {
        const subtotal = projects.reduce((sum, project) => sum + project.amountCents, 0);
        return <section className="ds-funding-year" id={'year-' + year} key={year} aria-labelledby={'funding-' + year}>
          <div className="ds-funding-summary">
            <h2 id={'funding-' + year}>{year}</h2>
            <p><strong>{money(subtotal)}</strong><span>Listed funding</span></p>
          </div>
          <div className="ds-funding-projects">
            <table aria-labelledby={'funding-' + year}>
              <thead><tr><th scope="col">Project</th><th scope="col">Amount</th></tr></thead>
              <tbody>{projects.map(project => <tr key={project.slug}>
                <th scope="row">{project.title}</th><td>{money(project.amountCents)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </section>;
      })}</div>
      {!byYear.size && <p className="ds-empty">No funding records have been published yet.</p>}
    </div>
  </Site>;
}
