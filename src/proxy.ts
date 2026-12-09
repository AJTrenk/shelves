import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isConfigured, supabaseKey, supabaseUrl } from '@/lib/env'

const MEMBER_PAGES = /^\/(shelf|series|wishlist|catalog|account|add|book|market|admin|connections|member|home|offers)(\/|$)/

// Runs before every page. Keeps the login session fresh, sends visitors who
// are not logged in away from member pages, and sends members who open the
// home or login page straight to their collection.
export async function proxy(request: NextRequest) {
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

  const target =
    !signedIn && MEMBER_PAGES.test(path) ? '/login' : signedIn && (path === '/' || path === '/login') ? '/home' : null
  if (!target) return response

  const url = request.nextUrl.clone()
  url.pathname = target
  url.search = ''
  const redirect = NextResponse.redirect(url)
  // Carry any refreshed session cookies over to the redirect.
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
  return redirect
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|html|webmanifest)$).*)'],
}
