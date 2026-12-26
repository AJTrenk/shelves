import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// The public pages. The Marketplace page links to every listing, which is how
// search engines find them.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/marketplace`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${SITE_URL}/releases`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/login`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'yearly', priority: 0.2 },
  ]
}
