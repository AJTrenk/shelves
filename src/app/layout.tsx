import type { Metadata, Viewport } from 'next'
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
  // Lets a member add Longbox to their phone's home screen and open it like an app.
  appleWebApp: { capable: true, title: 'Longbox', statusBarStyle: 'default' },
}

// The address bar takes the colour of the top bar, and the page may run under
// the rounded corners of a phone; the tab bar keeps clear of them with safe-area padding.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1238' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
