import 'server-only'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'

/** Whether this member may open the admin dashboard. Admins are listed in the database by hand. */
export async function isAdmin(userId: string) {
  const admin = createAdminClient()
  if (!admin) return false
  const { data } = await admin.from('admins').select('member_id').eq('member_id', userId).maybeSingle()
  return Boolean(data)
}

/**
 * For the admin pages. Anyone who is not an admin gets "page not found", the
 * same as an address that does not exist. Returns a client that can read every
 * member's records, so it must never be handed to anything but these pages.
 */
export async function requireAdmin() {
  const { userId } = await requireUser()
  const admin = createAdminClient()
  if (!admin) notFound()
  const { data } = await admin.from('admins').select('member_id').eq('member_id', userId).maybeSingle()
  if (!data) notFound()
  return { admin, userId }
}

/** Dollars per million tokens, in and out, for the two AI steps. */
const RATES = { grade: [2, 10], read: [0.1, 0.5] } as const

/** What a number of tokens cost, in cents (not rounded). */
export function aiCents(kind: keyof typeof RATES, tokensIn: number, tokensOut: number) {
  const [rateIn, rateOut] = RATES[kind]
  return ((tokensIn * rateIn + tokensOut * rateOut) / 1_000_000) * 100
}

const DAY: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }

/** "Nov 29, 2026", in New York time. */
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', DAY) : null)

/** "+12015550123" as "(201) 555-0123"; other countries are shown as stored. */
export function phoneLabel(phone: string | null) {
  const us = phone?.match(/^\+1(\d{3})(\d{3})(\d{4})$/)
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : phone
}

export type AdminOverview = {
  members: number; members_week: number
  books: number; books_week: number; listed: number
  grades_month: number; reads_month: number
  grade_tokens_in: number; grade_tokens_out: number
  read_tokens_in: number; read_tokens_out: number
}

export type AdminMember = {
  id: string; handle: string; full_name: string | null; phone: string | null; email: string | null
  joined: string; confirmed: boolean; last_login: string | null
  plan: 'free' | 'pro' | 'business'; is_admin: boolean
  books: number; listed: number; grades_month: number; reads_month: number
  unlimited_ai: boolean; paid_cents: number; value_cents: number
}

export type AdminBook = {
  id: string; owner_id: string; handle: string
  title: string; issue: string; publisher: string | null; year: number | null; variant: string | null
  grade: number | null; grade_source: 'ai' | 'owner' | 'certified' | null
  for_sale: boolean; ask_cents: number | null; for_trade: boolean
  photo_front: string | null; created_at: string; total: number
  signature: 'certified' | 'uncertified' | null; signed_by: string | null; remarked: boolean; remark_by: string | null
  paid_cents: number; value_cents: number; bought_on: string | null
  /** The Longbox recommended price for this copy, when an admin has set one. */
  longbox_cents: number | null
  /** How many books this member has with the same title, issue and variant, this one included. */
  copies: number
}
