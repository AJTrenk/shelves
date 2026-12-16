import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// The public pages. Today that is the home page and the sign-up page; public
// listing and series pages join this list as they are built.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/login`, changeFrequency: 'monthly', priority: 0.3 },
  ]
}
