import { siteUrl } from './urls';

export const siteOrigin = 'https://edsockc.ieeekerala.org';

export function canonicalUrl(path) {
  return new URL(siteUrl(path).replace(/\/$/, '') || '/', siteOrigin).href;
}
