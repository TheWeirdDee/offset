'use client'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { amount, day, plural, REASON, REPORT_YEAR, tokenName } from '@/lib/words.ts'
import { Credit, Dollars, Empty, Naira } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

function List() {
  const { report, data, address } = useReady()
  const show = useSearchParams().get('show') ?? 'all'
  const path = usePathname()
  const router = useRouter()
  const [limit, setLimit] = useState(60)
  const all = report.rows.filter((r) => !r.stablecoin).reverse()
  const rows = all.filter((r) => (show === 'in' ? r.counted : show === 'out' ? !r.counted : true))
  const c = report.coverage
  return (
    <>
      <h1>Sales in {REPORT_YEAR}</h1>
      <p className="help">Every time you sold or swapped a token. Swapping one token for another counts as selling the first one.</p>
      <div className="filter" role="group" aria-label="Show">
        {([['all', 'All', c.disposals], ['in', 'Counted', c.counted], ['out', 'Left out', c.excluded]] as const).map(([k, l, n]) => (
          <button key={k} aria-pressed={show === k} onClick={() => router.replace(k === 'all' ? path : `${path}?show=${k}`, { scroll: false })}>{l} {n}</button>
        ))}
      </div>
      {rows.length === 0 ? (
        <Empty title={all.length ? 'None in this group' : `No sales in ${REPORT_YEAR}`} />
      ) : (
        <ul className="rows">
          {rows.slice(0, limit).map((r) => {
            const typed = r.lots.some((l) => l.basis === 'entered')
            return (
              <li key={r.id}>
                <Link href={`/w/${address}/trades/${r.signature}`}>
                  <span className="what">
                    <span><b>{tokenName(data.tokens, r.mint)}</b> for {tokenName(data.tokens, r.received.mint)}</span>
                    <small>{day(r.time)} · {amount(r.raw, data.tokens[r.mint]?.decimals ?? 0)} sold</small>
                    {(typed || (r.counted && r.orderUncertain)) && <small>{typed && <em>Entered by you</em>} {r.counted && r.orderUncertain && <em>Could change</em>}</small>}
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
