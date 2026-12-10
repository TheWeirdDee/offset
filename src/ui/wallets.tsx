'use client'
import { useState, type FormEvent } from 'react'
import { short } from '@/lib/words.ts'
import { problem } from './address-form.tsx'
import { useReady } from './workspace.tsx'

const MOST = 5

/** Adding the other wallet means the original cost follows the tokens, instead of being asked for. */
export function Wallets() {
  const { address, linked, failed, link, unlink, refreshing, refresh } = useReady()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const a = value.trim()
    const bad = problem(a)
    if (bad) {
      if (bad.wipe) setValue('')
      return setError(bad.message)
    }
    if (a === address || linked.includes(a)) return setError('That wallet is already in this review.')
    setValue('')
    link(a)
  }
  return (
    <section className="box" id="wallets">
      <h2>Your wallets</h2>
      <p className="help">Moved tokens between your own wallets? Add them all. What you paid in one then counts when you sell from another, and moves between them aren’t treated as sales.</p>
      <ul className="lots">
        <li><span><b>{short(address)}</b><small>The one you opened</small></span></li>
        {linked.map((a) => (
          <li key={a}>
            <span><b>{short(a)}</b>{failed.includes(a) && <small className="wait">Couldn’t be read, so it isn’t in your result.</small>}</span>
            <span className="actions">
              {failed.includes(a) && <button onClick={refresh} disabled={!!refreshing}>Try again</button>}
              <button onClick={() => unlink(a)} disabled={!!refreshing}>Remove<span className="sr"> wallet {short(a)}</span></button>
            </span>
          </li>
        ))}
      </ul>
      {refreshing && <p className="help" role="status">Reading{refreshing.total ? `, ${refreshing.done} of ${refreshing.total}` : ''}…</p>}
      {linked.length + 1 < MOST && (
        <form onSubmit={submit} noValidate>
          <label className="sr" htmlFor="another">Another of your wallet addresses</label>
          <div className="row">
            <input id="another" value={value} onChange={(e) => { setValue(e.target.value); setError('') }} placeholder="Another of your addresses" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!error} aria-describedby={error ? 'another-error' : undefined} />
            <button disabled={!!refreshing}>Add</button>
          </div>
          {error && <p id="another-error" className="error" role="alert">{error}</p>}
        </form>
      )}
    </section>
  )
}
