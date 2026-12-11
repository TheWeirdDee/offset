'use client'
import { disputed } from '@/engine/report.ts'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { lagosDate } from '@/engine/fx.ts'
import { amount, day, plural, REASON, REPORT_YEAR, tokenName, txLink } from '@/lib/words.ts'
import { Credit, Dollars, Empty, Naira, Out } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

function List() {
  const { report, data, address, ledger } = useReady()
  const show = useSearchParams().get('show') ?? 'all'
  const path = usePathname()
  const router = useRouter()
  const [limit, setLimit] = useState(60)
  const all = report.rows.filter((r) => !r.stablecoin).reverse()
  const rows = all.filter((r) => (show === 'in' ? r.counted : show === 'out' ? !r.counted : show === 'disputed' ? disputed(r.valuation) : true))
  const c = report.coverage
  const other = ledger.reviews.filter((r) => (r.reason === 'TRANSFER_OUT' || r.reason === 'UNSUPPORTED_ACTIVITY') && lagosDate(r.time).startsWith(`${REPORT_YEAR}-`)).reverse()
  return (
    <>
      <h1>Sales in {REPORT_YEAR}</h1>
      <p className="help">Every time you sold or swapped a token. Swapping one token for another counts as selling the first one.</p>
      <div className="filter" role="group" aria-label="Show">
        {([['all', 'All', c.disposals], ['in', 'Counted', c.counted], ['out', 'Left out', c.excluded], ['disputed', 'Price review', c.disputed]] as const).map(([k, l, n]) => (
          <button key={k} aria-pressed={show === k} onClick={() => router.replace(k === 'all' ? path : `${path}?show=${k}`, { scroll: false })}>{l} {n}</button>
        ))}
      </div>
      {rows.length === 0 ? (
        <Empty title={all.length ? 'None in this group' : `No sales in ${REPORT_YEAR}`} />
      ) : (
        <ul className="rows">
          {rows.slice(0, limit).map((r) => {
            const typed = r.lots.some((l) => l.basis === 'entered')
            const guess = r.lots.some((l) => l.basis === 'market')
            return (
              <li key={r.id}>
                <Link href={`/w/${address}/trades/${r.signature}`}>
                  <span className="what">
                    <span><b>{tokenName(data.tokens, r.mint)}</b> {r.received ? `for ${tokenName(data.tokens, r.received.mint)}` : 'spent'}</span>
                    <small>{day(r.time)} · {amount(r.raw, data.tokens[r.mint]?.decimals ?? 0)} sold</small>
                    {(typed || guess || (r.counted && r.orderUncertain)) && <small>{typed && <em>Entered by you</em>} {guess && <em>Estimated arrival value</em>} {r.counted && r.orderUncertain && <em>Could change</em>}</small>}
                  </span>
                  <span className="figures">
                    {r.resultUsd ? (
                      <><Naira value={r.resultNgn} waiting={!r.fx.ok} /><small><Dollars value={r.resultUsd} /></small></>
                    ) : (
                      <span className="quiet">{REASON[r.issues[0] ?? 'NO_PRICE'][0]}</span>
                    )}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {rows.length > limit && <button onClick={() => setLimit(limit + 100)}>Show more ({plural(rows.length - limit, 'sale')} left)</button>}
      {c.stablecoin > 0 && <p className="help">{plural(c.stablecoin, 'swap')} out of dollar stablecoins {c.stablecoin === 1 ? 'isn’t' : 'aren’t'} listed. The guidelines measure those against the dollar, so the result is normally nil.</p>}
      {other.length > 0 && (
        <details className="other">
          <summary>{plural(other.length, 'transaction')} not treated as {other.length === 1 ? 'a sale' : 'sales'}</summary>
          <p className="help">Some of these may be sales that only you or your accountant can recognise.</p>
          <ul className="lots">
            {other.map((r) => (
              <li key={`${r.signature}${r.reason}`}>
                <span><b>{r.mints.map((m) => tokenName(data.tokens, m)).join(' and ')}</b><small>{day(r.time)}. {REASON[r.reason][1]}</small></span>
                <span className="figures"><small><Out href={txLink(r.signature)}>See it</Out></small></span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <Credit />
    </>
  )
}

export default function Trades() {
  return (
    <Suspense>
      <List />
    </Suspense>
  )
}
