// The site's public address. Search engines, shared links and the sitemap all use it.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://uselongbox.com').replace(/\/$/, '')
export const SITE_HOST = new URL(SITE_URL).host

/** The address Longbox lived at before it had its own domain. Requests to it are sent on to SITE_URL. */
export const OLD_HOSTS = ['shelves-tau-steel.vercel.app']

/**
 * Paths that are only for logged-in members, or are not pages. Search engines are told to leave them alone.
 * The members' Marketplace is /market; the public one, /marketplace, must stay open, so /market is spelled out
 * exactly (a plain "/market" would also cover /marketplace).
 */
export const PRIVATE_PATHS = ['/shelf', '/series', '/wishlist', '/catalog', '/account', '/add', '/book', '/market$', '/market/', '/market?', '/admin', '/connections', '/member', '/home', '/offers', '/auth', '/api', '/forgot', '/prototype.html']
