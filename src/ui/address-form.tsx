'use client'
import { isAddress } from '@solana/kit'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { connect, useWallets } from '@/lib/wallet.ts'

/** Returns a message, and whether to wipe the box because it may hold a secret. */
export function problem(a: string): { message: string; wipe?: boolean } | null {
  if (!a) return { message: 'Paste your wallet address first.' }
  if (a.startsWith('0x')) return { message: 'That’s an Ethereum address. Offset reads Solana wallets.' }
  if (a.endsWith('.sol')) return { message: 'Paste the full address instead of the .sol name.' }
  if (a.split(/\s+/).length > 5) return { message: 'That looks like a secret recovery phrase. Never paste it anywhere.', wipe: true }
  if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(a)) return { message: 'That’s too long for an address. If it’s a private key, never paste it anywhere.', wipe: true }
  if (!isAddress(a)) return { message: 'That isn’t a Solana address. Copy it from your wallet and try again.' }
  return null
}

export function AddressForm() {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const router = useRouter()
  const wallets = useWallets()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const a = value.trim()
    const bad = problem(a)
    if (!bad) return router.push(`/w/${a}`)
    setError(bad.message)
    if (bad.wipe) setValue('')
  }
  // "Review my trades" links put the cursor in the box, from this page or another.
  useEffect(() => {
    const focus = () => document.getElementById('address')?.focus({ preventScroll: true })
    const onClick = (e: MouseEvent) => (e.target as Element).closest?.('a[href="/#address"]') && setTimeout(focus, 50)
    const t = setTimeout(() => location.hash === '#address' && focus(), 300)
    document.addEventListener('click', onClick)
    return () => {
      clearTimeout(t)
      document.removeEventListener('click', onClick)
    }
  }, [])
  /** Only asks which address to read. Nothing is signed. */
  const use = async (w: (typeof wallets)[number]) => {
    try {
      const a = (await connect(w)).find((x) => isAddress(x.address))
      if (a) router.push(`/w/${a.address}`)
      else setError('That wallet has no Solana account in it.')
    } catch {
      setError('Your wallet didn’t connect. You can paste your address instead.')
    }
  }
  return (
    <div className="start">
    <form className="address" onSubmit={submit} noValidate>
      <label className="sr" htmlFor="address">Your Solana wallet address</label>
      <div className="row">
        <input id="address" value={value} onChange={(e) => { setValue(e.target.value); setError('') }} placeholder="Paste your Solana wallet address" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!error} aria-describedby="address-help" />
        <button className="primary">Review my trades</button>
      </div>
      <p id="address-help" className={error ? 'error' : 'help'} role={error ? 'alert' : undefined}>
        {error || 'Read-only. No sign-up, and no wallet connection needed.'}
      </p>
    <p className="scope-note">Solana only · 2026 · Up to five wallets</p>
      </form>
      <p className="actions">
        <Link className="button" href="/w/example">See an example first</Link>
        <Link href="/demo">Watch the walkthrough</Link>
        {wallets.slice(0, 3).map((w) => <button key={w.name} type="button" onClick={() => use(w)}><img src={w.icon} alt="" width={20} height={20} />Use {w.name}</button>)}
      </p>
      <details>
        <summary>What this review covers</summary>
        <p>The newest 3,000 transactions per wallet. Exchange trades, lending, liquidity pools and bridges need separate records. A partial review is marked as partial; missing costs and prices are never treated as zero.</p>
      </details>
      <details>
        <summary>Where do I find my wallet address?</summary>
        <ol>
          <li>Open your wallet app, such as Phantom or Solflare.</li>
          <li>Tap <b>Receive</b>, then choose <b>Solana</b>.</li>
          <li>Tap <b>Copy</b>, come back here and paste it.</li>
        </ol>
        <p>An address is safe to share. Your secret phrase and private key aren’t, and Offset never asks for them.</p>
      </details>
    </div>
  )
}
