import { publishedEntries, relatedOptions } from '../../lib/collections';
import { siteUrl } from '../../lib/urls';
import { Arrow, PageHeading, Site } from '../site-ui';

export const metadata = { title: 'Gallery | IEEE EdSoc Kerala' };

export default async function Gallery() {
  const [gallery, related] = await Promise.all([publishedEntries('gallery'), relatedOptions()]);
  return <Site active="/gallery"><div className="ds-wrap ds-page">
    <PageHeading title="Gallery" description="Photographs from the chapter and its programmes." />
    {!gallery.length && <p>No photos published yet.</p>}
    <div className="ds-gallery">{gallery.map(photo => {
      const entry = related.find(item => item.value === photo.related);
      const image = <img src={siteUrl(photo.image)} alt={photo.alt} loading="lazy" />;
      return <figure key={photo.slug}>
        {entry ? <a href={siteUrl(entry.href)} aria-label={'View: ' + entry.title}>{image}</a> : image}
        <figcaption>{photo.title}{entry && <a href={siteUrl(entry.href)}>{entry.title} <Arrow /></a>}</figcaption>
      </figure>;
    })}</div>
  </div></Site>;
}
