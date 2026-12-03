import { publishedEntries } from '../../lib/collections';
import { siteUrl } from '../../lib/urls';
import { Arrow, Site } from '../site-ui';
import AwardGrid from './award-grid';
import './awards.css';

export const metadata = {
  title: 'Awards | IEEE EdSoc Kerala',
  description: 'Browse IEEE Education Society Kerala Chapter awards, nomination criteria, and past winners.'
};

function AwardCard({ award }) {
  return <article className="aw-card">
    <div className="aw-card-heading">
      <h3>{award.title}</h3>
      {award.nominationEnabled && award.nominationUrl
        ? <a className="aw-button" href={award.nominationUrl}>{award.nominationLabel} <Arrow /></a>
        : <button className="aw-button" type="button" disabled>{award.nominationLabel}</button>}
    </div>
    <p>{award.description}</p>
    {!!award.groups.length && <details>
      <summary>Eligibility and award details</summary>
      <div className="aw-criteria">{award.groups.map((group, index) => <section key={index}>
        <h4>{group.heading}</h4>
        <ul>{group.points.map((point, position) => <li key={position}>{point}</li>)}</ul>
      </section>)}</div>
    </details>}

  </article>;
}

export default async function Awards() {
  const [awards, winners] = await Promise.all([publishedEntries('awards'), publishedEntries('award-winners')]);
  const years = [...new Set(winners.map(winner => winner.year))].sort((a, b) => b - a);
  return <Site active="/awards"><div className="ds-wrap ds-page aw-page">
    <header className="aw-intro">
      <div>
        <h1>Chapter Awards</h1>
        <p>Celebrating outstanding volunteers, student chapters, and educational initiatives across IEEE Kerala Section.</p>
      </div>
      <nav aria-label="Awards page sections">
        <a href="#award-categories">Award categories <span aria-hidden="true">↓</span></a>
        <a href="#past-winners">Past winners <span aria-hidden="true">↓</span></a>
      </nav>
    </header>
    <section className="aw-section" id="award-categories">
      <h2>Award categories</h2>
      {awards.length ? <AwardGrid>{awards.map(award => <AwardCard key={award.slug} award={award} />)}</AwardGrid>
        : <p>No award categories are currently published.</p>}
    </section>
    <section className="aw-section" id="past-winners">
      <header className="aw-archive-head">
        <h2>Past winners</h2>
        {!!years.length && <nav aria-label="Winner years">{years.map(year => <a key={year} href={'#winners-' + year}>{year}</a>)}</nav>}
      </header>
      {!years.length && <p>No past winners are currently published.</p>}
      {years.map(year => <section className="aw-year" id={'winners-' + year} key={year}>
        <h3>{year}</h3>
        <div className="aw-winners">{winners.filter(winner => winner.year === year).map(winner => <article key={winner.slug} className="aw-winner">
          {winner.image && <a className="aw-poster" href={siteUrl(winner.image)} aria-label={'View award graphic for ' + winner.title}>
            <img src={siteUrl(winner.image)} alt={winner.alt} loading="lazy" />
          </a>}
          <div className="aw-winner-copy">
            {winner.award && <p className="aw-award-name">{winner.award}</p>}
            <h4>{winner.title}</h4>
            {winner.description && <p>{winner.description}</p>}
          </div>
        </article>)}</div>
      </section>)}
    </section>
  </div></Site>;
}
