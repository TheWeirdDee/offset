import type { Metadata, Viewport } from 'next'
import { Bricolage_Grotesque, Inter } from 'next/font/google'
import Link from 'next/link'
import type { ReactNode } from 'react'
import './globals.css'
import { Mark, Motion, Nav } from '@/ui/motion.tsx'

const body = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font', display: 'swap' })
const display = Bricolage_Grotesque({ subsets: ['latin', 'latin-ext'], variable: '--font-display', display: 'swap' })
const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')
const description = 'Review your 2026 Solana sales, see what’s missing, and download a naira worksheet for your accountant.'

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'Offset: what you gained or lost on Solana, in naira', template: '%s | Offset' },
  description,
  openGraph: { title: 'See what you gained or lost on Solana, in naira', description, siteName: 'Offset', type: 'website' },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#0e120d' }

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en-NG" className={`${body.variable} ${display.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Motion />
        <header className="top">
          <div>
            <Link href="/" className="brand"><Mark />Offset</Link>
            <Nav />
          </div>
        </header>
        {children}
        <footer>
          <div>
            <div>
              <Link href="/" className="brand"><Mark />Offset</Link>
              <p><b>Not tax advice.</b> Offset gives estimates for an accountant to check. It isn’t connected to the Nigeria Revenue Service.</p>
            </div>
            <nav aria-label="Offset">
              <Link href="/#address">Try Offset</Link>
              <Link href="/method">Methodology</Link>
              <Link href="/demo">Watch the walkthrough</Link>
              <Link href="/#faq">Questions</Link>
              <a href="https://github.com/TheWeirdDee/offset">Source code</a>
            </nav>
            <nav aria-label="Data">
              <a href="https://www.coingecko.com/en/api/">Data by Coingecko API</a>
              <a href="https://www.cbn.gov.ng/rates/ExchRateByCurrency.html">Rates by the Central Bank of Nigeria</a>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  )
}
