import type { MetadataRoute } from 'next';

/** The public pages may be found. The app behind the login has nothing to offer a search engine. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: ['/en', '/ar'], disallow: ['/api/', '/*/join/'] } };
}
