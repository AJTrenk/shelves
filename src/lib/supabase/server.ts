import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient as createPlainClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { supabaseKey, supabaseUrl } from '@/lib/env'

/** Acts as the signed-in member; the database's row-level rules apply. */
export async function createClient() {
  const cookieStore = await cookies()
  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Called while rendering a page, where cookies are read-only.
          // proxy.ts refreshes the session, so this is safe to skip.
        }
      },
    },
  })
}

/**
 * Acts as the site itself and bypasses row-level rules. Server only, and only
 * for writes a member must not be able to make directly (AI grade records).
 * Returns null until the secret key is set.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !secret) return null
  return createPlainClient(supabaseUrl, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
