import type { Metadata } from 'next'
import '@fontsource/anton'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import '@fontsource-variable/instrument-sans'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Longbox · Your collection. Connected.', template: '%s · Longbox' },
  description: 'Track your comic collection: every book you own, the issues you are missing, your wishlist, AI grade estimates from photos, and what it is all worth.',
  // Hidden from search engines until the site launches.
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
