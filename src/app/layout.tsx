import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { ToastProvider } from '@/components/ui/toast'
import { THEME_COOKIE } from '@/lib/server/session'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
  title: { default: 'Stow: private file storage with signed links and lifecycle rules', template: '%s | Stow' },
  description: 'Buckets, private-by-default objects, expiring signed links and lifecycle rules, with an audit trail, as a service your apps call.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
}
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f5f2ea' }, { media: '(prefers-color-scheme: dark)', color: '#151310' }] }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get(THEME_COOKIE)?.value
  const attr = theme === 'light' || theme === 'dark' ? theme : undefined
  return (
    <html lang="en" data-theme={attr} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  )
}
