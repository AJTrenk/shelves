import type { Metadata } from 'next'
import '@fontsource/anton'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import '@fontsource-variable/instrument-sans'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Longbox · Your collection. Connected.', template: '%s · Longbox' },
  description: 'Catalog your comics, get an AI grade estimate from photos, track what they are worth, and sell or trade with other collectors.',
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
