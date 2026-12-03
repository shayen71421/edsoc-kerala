import { publishedEntries } from '../../lib/collections';
import { PageHeading, Site } from '../site-ui';

export const metadata = { title: 'Student Branch Chapters | IEEE EdSoc Kerala' };
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle:'medium', timeZone:'UTC' });

export default async function Chapters() {
  const chapters = await publishedEntries('sb-chapters');
  return <Site active="/sb-chapters"><div className="ds-wrap ds-page">
    <PageHeading title="Student Branch Chapters" description="IEEE Education Society student branch chapters across Kerala." />
    <table className="ds-directory"><thead><tr><th scope="col">Institution</th><th scope="col">Date formed</th></tr></thead>
      <tbody>{chapters.map(({slug, title, date}) => <tr key={slug}><td>{title}</td><td><time dateTime={date}>{dateFormat.format(new Date(date))}</time></td></tr>)}</tbody>
    </table>
  </div></Site>;
}
