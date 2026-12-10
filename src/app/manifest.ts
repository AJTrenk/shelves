import type { MetadataRoute } from 'next'

// What a phone needs to put Longbox on the home screen: it then opens full
// screen, without the browser's address bar, straight to the member's dashboard.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Longbox',
    short_name: 'Longbox',
    description: 'Track your comic collection, the issues you are missing, and what it is all worth.',
    start_url: '/home',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f4f0e8',
    theme_color: '#020d3f',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
