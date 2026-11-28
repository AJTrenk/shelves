// Supabase's newer projects call the browser key "publishable"; older ones
// (and Vercel's Supabase integration) call it "anon". Either works.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
export const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''

/** False until the Supabase keys are added to the site's settings. */
export const isConfigured = Boolean(supabaseUrl && supabaseKey)

export const PHOTO_BUCKET = 'book-photos'

export function photoUrl(path: string | null) {
  return path ? `${supabaseUrl}/storage/v1/object/public/${PHOTO_BUCKET}/${path}` : null
}
