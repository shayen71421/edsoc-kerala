import { canonicalUrl } from '../lib/seo';
import { siteUrl } from '../lib/urls';

export default function robots() {
  return {
    rules: { userAgent: '*', allow: '/', disallow: siteUrl('/admin') },
    sitemap: canonicalUrl('/sitemap.xml')
  };
}
