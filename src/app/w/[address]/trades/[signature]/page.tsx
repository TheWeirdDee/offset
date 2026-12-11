'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { CBN_PAGE } from '@/engine/fx.ts'
import { amount, day, moment, ngn, REASON, short, tokenName, txLink } from '@/lib/words.ts'
import { Credit, Dollars, Empty, Naira, Out } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

export default function Trade() {
  const { signature } = useParams<{ signature: string }>()
  const { report, data, address } = useReady()
  const r = report.rows.find((x) => x.signature === signature)
  if (!r)
    return (
      <Empty title="That sale isn’t in this wallet’s list">
        <Link className="button" href={`/w/${address}/trades`}>See all sales</Link>
      </Empty>
    )
  const dp = data.tokens[r.mint]?.decimals ?? 0
  const name = tokenName(data.tokens, r.mint)
  const fixable = r.lots.some((l) => l.issue === 'UNKNOWN_BASIS_INBOUND' || l.issue === 'MISSING_OPENING_LOTS' || (l.issue === 'EARLIER_UNRESOLVED' && l.doubts))
  return (
    <>
      <p><Link href={`/w/${address}/trades`}>All sales</Link></p>
      <h1>{r.received ? `${name} for ${tokenName(data.tokens, r.received.mint)}` : `${name} you spent`}</h1>
      <p className="help">{moment(r.time)}</p>
      <div className="two">
      <div className="stack">
      <section className="sumbox" aria-label="How this result was worked out">
        <dl className="sum">
          <div><dt>Sold {amount(r.raw, dp)} {name}</dt><dd><Dollars value={r.proceedsUsd} plain /></dd></div>
          <div><dt>What it cost you</dt><dd><Dollars value={r.costUsd} plain /></dd></div>
          <div className="rule"><dt>Result in dollars</dt><dd><Dollars value={r.resultUsd} /></dd></div>
          <div><dt>Naira per dollar, {day(r.time)}</dt><dd>{r.fx.ok ? <span className="num">{ngn(r.fx.rate)}</span> : <span className="wait">None yet</span>}</dd></div>
          <div className="total"><dt>Result in naira</dt><dd><Naira value={r.resultNgn} waiting={r.resultUsd !== null && !r.fx.ok} /></dd></div>
        </dl>
      </section>
      {!r.counted && (
        <section className="notice">
          <h2>Left out of your total</h2>
          <ul>{[...new Set(r.excludedFor.map((x) => REASON[x][1]))].map((x) => <li key={x}>{x}</li>)}</ul>
          {r.unresolvedRaw > 0n && <p>Cost not known for <b>{amount(r.unresolvedRaw, dp)} of {amount(r.raw, dp)} {name}</b> in this sale.</p>}
          {fixable && <Link className="button" href={`/w/${address}/costs`}>Fill in what’s missing</Link>}
        </section>
      )}
      {r.counted && r.unresolvedRaw > 0n && <p className="help">A tiny part of this sale ({amount(r.unresolvedRaw, dp)} {name}) has no known cost, so it’s treated as free. That can only make the gain look slightly bigger.</p>}
      {r.counted && r.orderUncertain && <p className="notice">This one could change. Some {name} of unknown age was in the wallet, and the oldest is always sold first.</p>}
      </div>
      <div className="stack">
      <section className="box">
        <h2>What you sold, oldest first</h2>
        {r.lots.length === 0 ? (
          <p>No record of where this came from.</p>
        ) : (
          <ul className="lots">
            {r.lots.map((l, i) => (
              <li key={i}>
                <span><b>{amount(l.raw, dp)} {name}</b><small>{l.basis === 'unknown' ? `In this wallet from ${day(l.acquiredAt)}` : `Bought ${day(l.acquiredAt)}`}</small></span>
                <span className="figures">
                  <Dollars value={l.costUsd} plain />
                  <small>{l.basis === 'entered' ? <em>Entered by you</em> : l.basis === 'market' ? <em>Estimated arrival value</em> : l.basis === 'reward' ? <em>Reward, at its value then</em> : <Out href={txLink(l.signature)}>{l.basis === 'unknown' ? 'See arrival' : 'See purchase'}</Out>}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="box">
        <h2>Where the numbers come from</h2>
        <dl className="sources">
          <div><dt>Sale</dt><dd><Out href={txLink(r.signature)}>{short(r.signature)} on Solscan</Out></dd></div>
          <div><dt>Price</dt><dd>{r.valuation.ok ? <>{r.valuation.source}, {r.valuation.granularity}<small>{moment(r.valuation.observedAt)}</small></> : r.valuation.detail}</dd></div>
          <div><dt>Exchange rate</dt><dd>{r.fx.ok ? <><Out href={CBN_PAGE}>Central Bank of Nigeria</Out>, weighted average<small>{day(r.time)}</small></> : REASON[r.fx.reason][1]}</dd></div>
        </dl>
      </section>
      </div>
      </div>
      <Credit />
    </>
  )
}
