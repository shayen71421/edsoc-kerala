export const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function siteUrl(path) {
  return path.startsWith('/') ? basePath + path : path;
}

export const paperPdfPath = /^\/media\/papers-[a-f0-9-]{36}\.pdf$/;

// Use a fresh URL for homepage navigation so browsers skip the retired 301.
export const homeHref = basePath ? basePath + '?view=home' : '/';
