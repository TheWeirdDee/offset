'use client'
import { Decimal } from 'decimal.js'
import { update } from 'idb-keyval'
import { useEffect, useRef, useState } from 'react'
import type { Wallet } from '@wallet-standard/base'
import { api, ApiError } from '@/lib/api.ts'
import { connect, sign, useWallets } from '@/lib/wallet.ts'
import { amount, short, txLink, usd } from '@/lib/words.ts'
import type { Built, Quote } from '@/server/jupiter.ts'
import { Dollars, Out } from './bits.tsx'

export type PendingSale = { signature: string; mint: string; symbol: string; lastBlock: number; /** this browser couldn't keep a record of it */ unsaved?: boolean }
export const pendingKey = (address: string) => `offset:pending:${address}`
/** Older versions kept one sale instead of a list. */
export const pendingList = (v: PendingSale[] | PendingSale | undefined): PendingSale[] => (!v ? [] : Array.isArray(v) ? v : [v])
const remember = (address: string, s: PendingSale) => update<PendingSale[]>(pendingKey(address), (v) => [...pendingList(v).filter((x) => x.signature !== s.signature), s]).then(() => true, () => false)
const unremember = (address: string, s: PendingSale) => update<PendingSale[]>(pendingKey(address), (v) => pendingList(v).filter((x) => x.signature !== s.signature)).catch(() => {})

const FRESH_MS = 40_000
type Ready = Extract<Built, { state: 'ready' }>
type Step =
  | { at: 'wallet' }
  | { at: 'building' }
  | { at: 'review'; built: Ready; until: number; worse: boolean }
  | { at: 'signing' }
  | { at: 'stop'; message: string; again: boolean }

/** Connect, review the exact transaction, sign it, send it. Offset never holds a key or a token. */
export function SaleDialog(p: {
  address: string; mint: string; symbol: string; raw: string; whole: boolean; decimals: number; cost: Decimal; quoted: Quote & { ok: true }
  onClose: () => void; onSent: (s: PendingSale) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const wallets = useWallets()
  const [wallet, setWallet] = useState<Wallet | null>(null)
  const [step, setStep] = useState<Step>({ at: 'wallet' })
  const [, tick] = useState(0)
  const floor = useRef(p.quoted.minOut)

  useEffect(() => {
    ref.current?.showModal()
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])

  // Switching wallet or account throws away anything already reviewed.
  useEffect(() => {
    if (!wallet) return
    const events = wallet.features['standard:events'] as { on(e: 'change', f: () => void): () => void } | undefined
    return events?.on('change', () => {
      if (!wallet.accounts.some((a) => a.address === p.address)) {
        setWallet(null)
        setStep({ at: 'stop', message: 'Your wallet switched accounts, so this sale was dropped.', again: true })
      }
    })
  }, [wallet, p.address])

  const build = async () => {
    setStep({ at: 'building' })
    try {
      const b = await api<Built>('/api/swap/build', { wallet: p.address, mint: p.mint, raw: p.raw, minOut: floor.current })
      if (b.state === 'fails') return setStep({ at: 'stop', again: b.why !== 'sol', message: b.why === 'sol' ? 'There isn’t enough SOL in this wallet for the network fee. Add a little and try again.' : 'A test run of this sale failed, so nothing was sent. The price may be moving.' })
      if (b.state === 'changed') {
        if (!b.quote.ok) return setStep({ at: 'stop', again: true, message: 'Nobody is offering to buy this amount any more.' })
        // Shown as worse and reviewed again, never signed straight through.
        floor.current = b.quote.minOut
        return setStep({ at: 'stop', again: true, message: `The price dropped. You’d now get at least ${usd(new Decimal(b.quote.minOut).div(1e6))}. Check it again if you still want to go on.` })
      }
      setStep({ at: 'review', built: b, until: Date.now() + FRESH_MS, worse: false })
    } catch (e) {
      setStep({ at: 'stop', again: true, message: e instanceof ApiError ? e.message : 'Couldn’t prepare this sale.' })
    }
  }

  const pick = async (w: Wallet) => {
    try {
      const accounts = await connect(w)
      if (!accounts.some((a) => a.address === p.address)) return setStep({ at: 'stop', again: true, message: `That wallet is on a different account. Switch to ${short(p.address)} and try again.` })
      setWallet(w)
      await build()
    } catch {
      setStep({ at: 'stop', again: true, message: 'Your wallet didn’t connect.' })
    }
  }

  const confirm = async (built: Ready) => {
    if (step.at !== 'review' || Date.now() >= step.until) return setStep({ at: 'stop', again: true, message: 'This quote expired. Check the price again before signing.' })
    const account = wallet?.accounts.find((a) => a.address === p.address)
    if (!wallet || !account) return setStep({ at: 'wallet' })
    setStep({ at: 'signing' })
    let signed: { tx: string; signature: string }
    try {
      signed = await sign(wallet, account, built.tx)
    } catch (e) {
      return setStep({ at: 'stop', again: true, message: e instanceof Error && e.message === 'CHANGED' ? 'Your wallet changed this sale after you reviewed it, so Offset stopped it. Nothing was sold.' : 'You didn’t sign, so nothing was sold.' })
    }
    const sale: PendingSale = { signature: signed.signature, mint: p.mint, symbol: p.symbol, lastBlock: built.lastBlock }
    // Remembered before sending: if the answer is lost, the sale is looked up rather than repeated.
    if (!(await remember(p.address, sale))) sale.unsaved = true
    try {
      await api('/api/swap/send', { tx: signed.tx, receipt: built.receipt })
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REFUSED') {
        await unremember(p.address, sale)
        return setStep({ at: 'stop', again: true, message: e.message })
      }
      // Any other error may have come after it was sent, so it is watched rather than written off.
    }
    p.onSent(sale)
  }

  const left = step.at === 'review' ? Math.max(0, Math.ceil((step.until - Date.now()) / 1000)) : 0
  const here = typeof location === 'undefined' ? '' : location.href
  return (
    <dialog ref={ref} onClose={p.onClose} aria-labelledby="sale-title">
      <h2 id="sale-title">Sell {amount(BigInt(p.raw), p.decimals)} {p.symbol}</h2>

      {step.at === 'wallet' && (
        <>
          <p>Choose your wallet. It has to be the one ending <b>{p.address.slice(-4)}</b>.</p>
          {wallets.length ? (
            <ul className="wallets">{wallets.map((w) => <li key={w.name}><button onClick={() => pick(w)}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={w.icon} alt="" width={24} height={24} />{w.name}</button></li>)}</ul>
          ) : (
            <>
              <p className="wait">No Solana wallet found in this browser.</p>
              <p>On a phone, open this page inside your wallet’s own browser. <a href={`https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(new URL(here || 'https://x.y').origin)}`}>Open in Phantom</a></p>
            </>
          )}
        </>
      )}
      {step.at === 'building' && <p role="status">Preparing and testing the sale…</p>}
      {step.at === 'signing' && <p role="status">Check your wallet to approve or cancel.</p>}
      {step.at === 'review' && (() => {
        const { quote, networkFeeLamports } = step.built
        const least = new Decimal(quote.minOut).div(1e6)
        const about = new Decimal(quote.out).div(1e6)
        return (
          <>
            <dl className="sum">
              <div><dt>You sell</dt><dd className="num">{amount(BigInt(p.raw), p.decimals)} {p.symbol}</dd></div>
              <div><dt>You get about</dt><dd className="num">{usd(about)} USDC</dd></div>
              <div className="rule"><dt>And never less than</dt><dd className="num"><b>{usd(least)} USDC</b></dd></div>
              <div><dt>Lost to moving the price</dt><dd className="num">{quote.impact < 0.001 ? 'under 0.1%' : `${(quote.impact * 100).toFixed(1)}%`}</dd></div>
              <div><dt>Solana network fee</dt><dd className="num">{amount(BigInt(networkFeeLamports), 9)} SOL</dd></div>
              <div><dt>Offset and Jupiter fees</dt><dd>None</dd></div>
              <div className="total"><dt>Change to your result</dt><dd><Dollars value={about.sub(p.cost)} /></dd></div>
            </dl>
            <p className="help">Goes to your own wallet, {short(p.address)}, through {quote.venues.join(', ')}. The exchanges’ own charges are already in the price. If you don’t have a USDC account yet, Solana also holds about 0.002 SOL as a deposit.{p.whole && ` Your emptied ${p.symbol} account stays open.`} Offset test-ran this sale and checked that only {p.symbol} leaves your wallet.</p>
            <p className="help">Offset won’t buy anything back. Nigeria has rules against transactions made only to avoid tax, so ask an adviser before rebuying the same token.</p>
            {left > 0 ? <p className="actions"><button className="primary" onClick={() => confirm(step.built)}>Approve in wallet</button><span className="help">Refresh quote in {left}s</span></p> : <p className="actions"><button className="primary" onClick={build}>Price expired. Check again</button></p>}
          </>
        )
      })()}
      {step.at === 'stop' && (
        <>
          <p role="alert">{step.message}</p>
          {step.again && <button className="primary" onClick={() => (wallet ? build() : setStep({ at: 'wallet' }))}>Try again</button>}
        </>
      )}
      <form method="dialog"><button disabled={step.at === 'signing'}>Close</button></form>
    </dialog>
  )
}

/** Watches a sent sale until the chain gives a definite answer. Selling again is blocked meanwhile. */
export function Pending({ sale, address, onDone }: { sale: PendingSale; address: string; onDone: () => void }) {
  const [state, setState] = useState<'pending' | 'confirmed' | 'failed' | 'expired'>('pending')
  useEffect(() => {
    if (state !== 'pending') return
    let live = true
    const look = async () => {
      const s = await api<typeof state>(`/api/swap/status?signature=${sale.signature}&lastBlock=${sale.lastBlock}`).catch(() => 'pending' as const)
      if (live && s !== 'pending') setState(s)
    }
    look()
    const t = setInterval(look, 4000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [state, sale])
  const clear = async () => {
    await unremember(address, sale)
    onDone()
  }
  const text = {
    pending: `Waiting for Solana to confirm your ${sale.symbol} sale. Don’t sell it again yet.`,
    confirmed: `Your ${sale.symbol} sale went through.`,
    failed: `Your ${sale.symbol} sale failed on Solana. You kept your ${sale.symbol} and paid only the network fee.`,
    expired: `Your ${sale.symbol} sale never reached Solana. Nothing was sold.`,
  }[state]
  return (
    <section className="notice" role="status">
      <p><b>{text}</b></p>
      {sale.unsaved && state === 'pending' && <p className="wait">This browser couldn’t save a record of the sale. Keep this page open, or copy its signature: <code>{sale.signature}</code></p>}
      <p className="actions">
        {state !== 'expired' && <Out href={txLink(sale.signature)}>See it on Solscan</Out>}
        {state !== 'pending' && <button className="primary" onClick={clear}>{state === 'confirmed' ? 'Update my result' : 'OK'}</button>}
      </p>
    </section>
  )
}
