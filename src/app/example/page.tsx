import type { Metadata } from 'next'
import Link from 'next/link'
import { isAddress } from '@solana/kit'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Example' }
export const dynamic = 'force-dynamic'

/** Set EXAMPLE_WALLET only to an address whose owner has agreed to it being shown. */
export default function Example() {
  const wallet = process.env.EXAMPLE_WALLET?.trim()
  if (wallet && isAddress(wallet)) redirect(`/w/${wallet}`)
  return (
    <main id="main" className="work">
      <section className="empty">
        <h1>The example isn’t ready yet</h1>
        <p>It will show a real wallet, and we only use one whose owner has agreed. Until then, you can review any Solana wallet by pasting its address.</p>
        <Link className="button primary" href="/">Review a wallet</Link>
      </section>
    </main>
  )
}
