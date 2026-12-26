import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isConfigured, supabaseKey, supabaseUrl } from '@/lib/env'
import { OLD_HOSTS, SITE_URL } from '@/lib/site'

const MEMBER_PAGES = /^\/(shelf|series|wishlist|catalog|account|add|book|market|admin|connections|member|home|offers)(\/|$)/

// Runs before every page. Keeps the login session fresh, sends visitors who
// are not logged in away from member pages, and sends members who open the
// home or login page straight to their dashboard.
export async function proxy(request: NextRequest) {
  // The address Longbox had before its own domain: every request is sent on to the same page there,
  // for good, so old links and bookmarks keep working and search engines see one site.
  const host = (request.headers.get('host') ?? '').toLowerCase()
  if (OLD_HOSTS.includes(host)) return NextResponse.redirect(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, SITE_URL), 308)

  if (!isConfigured) return NextResponse.next({ request })

  let response = NextResponse.next({ request })
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value))
      },
    },
  })

  // Nothing may run between creating the client and this call, or sessions
  // can be dropped at random.
  const { data } = await supabase.auth.getClaims()
  const signedIn = Boolean(data?.claims.sub)
  const path = request.nextUrl.pathname

  // The Marketplace has a public version at /marketplace and the members' version at /market.
  // Each kind of visitor is sent to theirs, on the same listing.
  const target =
    !signedIn && /^\/market(\/|$)/.test(path)
      ? path.replace(/^\/market/, '/marketplace')
      : signedIn && /^\/marketplace(\/|$)/.test(path)
        ? path.replace(/^\/marketplace/, '/market')
        : !signedIn && MEMBER_PAGES.test(path)
          ? '/login'
          : signedIn && (path === '/' || path === '/login' || path === '/releases')
            ? '/home'
            : null
  if (!target) return response

  const url = request.nextUrl.clone()
  url.pathname = target
  // A member who opens the public release calendar gets the same list on their dashboard, with their buttons.
  const toCalendar = signedIn && path === '/releases'
  url.search = toCalendar ? '?show=all' : ''
  url.hash = toCalendar ? 'releases' : ''
  const redirect = NextResponse.redirect(url)
  // Carry any refreshed session cookies over to the redirect.
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|html|webmanifest)$).*)'],
}
