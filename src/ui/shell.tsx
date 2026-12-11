'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import type { Progress } from '@/lib/import.ts'
import { walletName } from '@/lib/words.ts'
import { useWorkspace } from './workspace.tsx'

const STEPS: [Progress['step'], string][] = [
  ['find', 'Finding your transactions'],
  ['coingecko', 'Asking CoinGecko for trades and deposits'],
  ['read', 'Reading each transaction on Solana'],
  ['repair', 'Checking for anything missing'],
  ['price', 'Pricing your trades'],
]

function Importing({ progress }: { progress: Progress }) {
  const at = STEPS.findIndex(([s]) => s === progress.step)
  const n = (x: number) => x.toLocaleString('en')
  const count = progress.total ? `${n(progress.done)} of ${n(progress.total)}` : progress.done ? `${n(progress.done)} so far` : ''
  return (
    <section className="importing">
      <h1>Reading your wallet</h1>
      <ol>
        {STEPS.map(([s, label], i) => (
          <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}>
            <span>{label}</span>
            {i === at && <span className="num">{count}</span>}
          </li>
        ))}
      </ol>
      <p className="sr" role="status">{STEPS[at]?.[1]}</p>
      {progress.total > 0 && <progress value={progress.done} max={progress.total} aria-label={STEPS[at]?.[1]} />}
      <p className="help">Scope: Solana sales in 2026, up to five wallets, and the newest 3,000 transactions per wallet. Exchange, lending, liquidity-pool and bridge records need separate review.</p>
      <p className="help">A busy wallet can take several minutes. If you leave, Offset carries on from here next time.</p>
    </section>
  )
}

const TABS: [string, string][] = [['', 'Result'], ['/trades', 'Sales'], ['/costs', 'Gaps'], ['/sell', 'Sell'], ['/export', 'Export']]

export function Shell({ children }: { children: ReactNode }) {
  const w = useWorkspace()
  const path = usePathname()
  const root = `/w/${w.address}`
  return (
    <>
      <div className="walletbar">
        <span className="dot" title={w.address}>Wallet <b>{walletName(w.address)}</b>{w.linked.length > 0 && ` and ${w.linked.length} more`}</span>
        {w.state === 'ready' && (
          <nav aria-label="This wallet">
            {TABS.map(([p, label]) => (
              <Link key={p} href={root + p} aria-current={(p === '' ? path === root : path.startsWith(root + p)) ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
        )}
      </div>
      <main id="main" className="work">
        {w.fxSaved !== null && <section className="notice" role="status"><b>Using saved Central Bank rates.</b> Live rates could not be refreshed. This snapshot was saved on {new Date(w.fxSaved * 1000).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos' })}. Missing dates may be unavailable in the snapshot rather than unpublished. <button onClick={() => void w.retryFx()}>Retry exchange rates</button></section>}
        {w.example && <p className="example"><span><b>This is an example.</b> The trades are made up.<span className="more"> The prices are CoinGecko’s and the exchange rates are the Central Bank’s. Anything you add resets when you reload.</span></span> <Link className="button" href="/#address">Use my own wallet</Link></p>}
        {w.state === 'checking' && <p className="help" role="status">Opening…</p>}
        {w.state === 'importing' && <Importing progress={w.progress} />}
        {w.state === 'error' && (
          <section className="empty" role="alert">
            <h1>Couldn’t read this wallet</h1>
            <p>{w.message}</p>
            <button className="primary" onClick={w.refresh}>Try again</button>
          </section>
        )}
        {w.unsaved && <p className="notice" role="alert"><b>This browser isn’t saving your work.</b> It will be gone when you close the page. {w.state === 'ready' && <Link href={`${root}/export#copy`}>Download a copy of your answers</Link>}</p>}
        {w.state === 'ready' && children}
      </main>
    </>
  )
}
