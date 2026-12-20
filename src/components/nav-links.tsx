'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { logout } from '@/app/login/actions'

type Item = { href: string; label: string; match: RegExp }
type Entry = Item | { label: string; match: RegExp; items: Item[] }

// The menu along the top. Pages that belong together share one menu, so the
// bar stays short: the collection with its series and wishlist, and the
// marketplace with the offers made there. "Add a book" is a button of its own
// beside the menu (see the layout).
const MENU: Entry[] = [
  { href: '/home', label: 'Home', match: /^\/home/ },
  {
    label: 'Collection',
    match: /^\/(shelf|book|series|wishlist|catalog|ratings)/,
    items: [
      { href: '/shelf', label: 'My collection', match: /^\/(shelf|book)/ },
      { href: '/series', label: 'Series', match: /^\/series/ },
      { href: '/wishlist', label: 'Wishlist', match: /^\/(wishlist|catalog)/ },
      { href: '/ratings', label: 'My ratings', match: /^\/ratings/ },
    ],
  },
  {
    label: 'Marketplace',
    match: /^\/(market|offers)/,
    items: [
      { href: '/market', label: 'Marketplace', match: /^\/market/ },
      { href: '/offers', label: 'Offers', match: /^\/offers/ },
    ],
  },
  { href: '/connections', label: 'Connections', match: /^\/(connections|member)/ },
]

// On a phone the same pages sit in a bar along the bottom of the screen: four
// one-tap tabs for the pages used most, and the rest behind More.
const TABS = [
  { href: '/home', label: 'Home', match: /^\/home/, icon: 'home' },
  { href: '/shelf', label: 'Collection', match: /^\/(shelf|book)/, icon: 'books' },
  { href: '/add', label: 'Add', match: /^\/add/, icon: 'add' },
  { href: '/market', label: 'Market', match: /^\/market/, icon: 'tag' },
] as const

const MORE = [
  { href: '/series', label: 'Series', hint: 'Runs you collect and the issues you are missing', match: /^\/series/ },
  { href: '/wishlist', label: 'Wishlist', hint: 'Books you are looking for', match: /^\/(wishlist|catalog)/ },
  { href: '/ratings', label: 'My ratings', hint: 'Your comics ranked by how much you liked them', match: /^\/ratings/ },
  { href: '/offers', label: 'Offers', hint: 'Offers and messages on listings', match: /^\/offers/ },
  { href: '/connections', label: 'Connections', hint: 'Other collectors and their collections', match: /^\/(connections|member)/ },
  { href: '/account', label: 'Account', hint: 'Your details, plan and settings', match: /^\/(account|admin)/ },
]

export function NavLinks() {
  return <Links path={usePathname()} />
}

/** `path` is empty while the page address is still loading: links show, none highlighted. */
export function Links({ path = '' }: { path?: string }) {
  // Which menu is open, and the page it was opened on, so moving to another page closes it.
  const [opened, setOpened] = useState<{ label: string; path: string } | null>(null)
  const open = opened && opened.path === path ? opened.label : null
  const nav = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpened(null)
    }
    // A click or a Tab that lands outside the menu closes it.
    const onAway = (e: Event) => {
      if (!nav.current?.contains(e.target as Node)) setOpened(null)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onAway)
    document.addEventListener('focusin', onAway)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onAway)
      document.removeEventListener('focusin', onAway)
    }
  }, [open])

  return (
    <>
      <nav className="nav" aria-label="Main" ref={nav}>
        {MENU.map((entry) =>
          'items' in entry ? (
            <div className="menu" key={entry.label}>
              <button
                className="menu-btn"
                type="button"
                aria-expanded={open === entry.label}
                aria-controls={`menu-${entry.label.toLowerCase()}`}
                data-here={entry.match.test(path) || undefined}
                onClick={() => setOpened(open === entry.label ? null : { label: entry.label, path })}
              >
                {entry.label}
                <svg viewBox="0 0 10 6" width="10" height="6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 1l4 4 4-4" />
                </svg>
              </button>
              {open === entry.label ? (
                <div className="menu-list" id={`menu-${entry.label.toLowerCase()}`}>
                  {entry.items.map((item) => (
                    <Link key={item.href} href={item.href} aria-current={item.match.test(path) ? 'page' : undefined} onClick={() => setOpened(null)}>
                      {item.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <Link key={entry.href} href={entry.href} aria-current={entry.match.test(path) ? 'page' : undefined} onClick={() => setOpened(null)}>
              {entry.label}
            </Link>
          ),
        )}
      </nav>
      <TabBar path={path} />
    </>
  )
}

function TabBar({ path }: { path: string }) {
  // The menu remembers the page it was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn !== null && openOn === path
  const inMore = MORE.some((m) => m.match.test(path))

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenOn(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="tabbar" role="navigation" aria-label="Main, phone">
      {open ? (
        <>
          <button className="sheet-back" type="button" aria-label="Close menu" onClick={() => setOpenOn(null)} />
          <div className="sheet" id="more-menu">
            {MORE.map((m) => (
              <Link key={m.href} href={m.href} aria-current={m.match.test(path) ? 'page' : undefined} onClick={() => setOpenOn(null)}>
                <span>{m.label}</span>
                <span className="muted small">{m.hint}</span>
              </Link>
            ))}
            <form action={logout}>
              <button type="submit">Log out</button>
            </form>
          </div>
        </>
      ) : null}
      <div className="tabs">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className={t.icon === 'add' ? 'tab add' : 'tab'}
            aria-current={!open && t.match.test(path) ? 'page' : undefined}
            onClick={() => setOpenOn(null)}
          >
            <Icon name={t.icon} />
            {t.label}
          </Link>
        ))}
        <button
          className="tab"
          type="button"
          aria-expanded={open}
          aria-controls="more-menu"
          data-here={inMore || undefined}
          onClick={() => setOpenOn(open ? null : path)}
        >
          <Icon name="more" />
          More
        </button>
      </div>
    </div>
  )
}

function Icon({ name }: { name: 'home' | 'books' | 'add' | 'tag' | 'more' }) {
  const paths = {
    home: <path d="M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4z" />,
    books: (
      <>
        <rect x="4" y="4" width="4.5" height="16" rx="1" />
        <rect x="10" y="4" width="4.5" height="16" rx="1" />
        <path d="m16.4 6.6 3.4-.9 3 13.4-3.4.9z" transform="translate(-2.4 0)" />
      </>
    ),
    add: <path d="M12 5.5v13M5.5 12h13" />,
    tag: (
      <>
        <path d="M3.5 12.6V4.5h8.1l8.9 8.9-8.1 8.1z" />
        <circle cx="8" cy="9" r="1.3" />
      </>
    ),
    more: (
      <>
        <circle cx="5.5" cy="12" r="1.4" />
        <circle cx="12" cy="12" r="1.4" />
        <circle cx="18.5" cy="12" r="1.4" />
      </>
    ),
  }
  return (
    <span className="ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={name === 'add' ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
        {paths[name]}
      </svg>
    </span>
  )
}
