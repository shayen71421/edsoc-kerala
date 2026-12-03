import { notFound, redirect } from 'next/navigation';
import { canEdit, currentAccount, readContent } from '../../../lib/cms';
import { readCollection, relatedOptions } from '../../../lib/collections';
import { sections, routes } from '../../../lib/sections';
import { homeHref, siteUrl } from '../../../lib/urls';
import { CollectionEditor, HomeEditor } from '../editor';

export default async function Section({ params }) {
  const { section } = await params;
  if (!Object.hasOwn(sections, section)) notFound();
  const account = await currentAccount();
  if (!account) redirect('/admin');
  if (!canEdit(account, section)) notFound();
  return <><div className="cms-page-title"><h1>{sections[section]}</h1><a href={section === 'home' ? homeHref : siteUrl(routes[section])} target="_blank" rel="noreferrer">View page ↗</a></div>
    {section === 'home'
      ? <HomeEditor initial={await readContent(true)} />
      : <CollectionEditor section={section} initial={await readCollection(section)} related={section === 'gallery' ? await relatedOptions() : []} />}
  </>;
}
