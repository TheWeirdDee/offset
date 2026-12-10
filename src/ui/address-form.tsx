'use client'
import { isAddress } from '@solana/kit'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

/** Returns a message, and whether to wipe the box because it may hold a secret. */
function problem(a: string): { message: string; wipe?: boolean } | null {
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
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const a = value.trim()
    const bad = problem(a)
    if (!bad) return router.push(`/w/${a}`)
    setError(bad.message)
    if (bad.wipe) setValue('')
  }
  return (
    <form className="address" onSubmit={submit} noValidate>
      <label className="sr" htmlFor="address">Your Solana wallet address</label>
      <div className="row">
        <input id="address" value={value} onChange={(e) => { setValue(e.target.value); setError('') }} placeholder="Paste your Solana wallet address" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!error} aria-describedby="address-help" />
        <button className="primary">Review my trades</button>
      </div>
      <p id="address-help" className={error ? 'error' : 'help'} role={error ? 'alert' : undefined}>
        {error || 'Read-only. No sign-up, and no wallet connection needed.'}
      </p>
    </form>
  )
}
