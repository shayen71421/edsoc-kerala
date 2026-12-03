import { publishedEntries } from '../../lib/collections';
import { compareEntries, displayDate } from '../../lib/dates';
import { paperPdfPath, siteUrl } from '../../lib/urls';
import { PageHeading, Site } from '../site-ui';

export const metadata = {
  title: 'Papers | IEEE EdSoc Kerala',
  description: 'Research papers from the IEEE Education Society Kerala Chapter, with abstracts, authors and PDF downloads.'
};

function Paper({ paper }) {
  const uploaded = paperPdfPath.test(paper.pdf);
  return <article className="ds-paper">
    <div className="ds-paper-main">
      <p className="ds-paper-meta">
        {paper.featured && <span>Featured</span>}
        <time dateTime={paper.date || String(paper.year)}>{displayDate(paper) || paper.year}</time>
      </p>
      <h2>{paper.title}</h2>
      <h3>Abstract</h3>
      <p className="ds-paper-abstract">{paper.abstract}</p>
    </div>
    <div className="ds-paper-side">
      <h3>Authors</h3>
      <ul>{paper.authors.map((name, i) => <li key={i}>{name}</li>)}</ul>
      <a className="ds-button ds-primary ds-paper-download" href={siteUrl(paper.pdf)}
        download={uploaded || undefined} target={uploaded ? undefined : '_blank'}
        rel={uploaded ? undefined : 'noopener noreferrer'} aria-label={'Download PDF: ' + paper.title}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4" />
        </svg>
        Download PDF
      </a>
    </div>
  </article>;
}

export default async function PapersPage() {
  const papers = (await publishedEntries('papers')).sort(compareEntries('papers'));
  return <Site active="/papers">
    <div className="ds-wrap ds-section ds-research">
      <PageHeading title="Papers" description="Research from the IEEE Education Society Kerala Chapter." />
      {papers.length ? <div className="ds-paper-list">{papers.map(paper => <Paper key={paper.slug} paper={paper} />)}</div>
        : <p className="ds-empty">No papers have been published yet.</p>}
    </div>
  </Site>;
}
