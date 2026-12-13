'use client'
import { Decimal } from 'decimal.js'
import { get } from 'idb-keyval'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { nextCost, orderInDoubt } from '@/engine/ledger.ts'
import { SOL } from '@/engine/types.ts'
import { api, ApiError } from '@/lib/api.ts'
import { plan } from '@/lib/plan.ts'
import { savedPrices, SAVED_AT } from '@/lib/saved.ts'
import { STABLECOINS } from '@/lib/tokens.ts'
import { amount, ngn, plural, usd } from '@/lib/words.ts'
import type { Holding } from '@/server/coingecko.ts'
import type { Quote } from '@/server/jupiter.ts'
import { Credit, Dollars, Empty } from '@/ui/bits.tsx'
import { Pending, pendingKey, pendingList, SaleDialog, type PendingSale } from '@/ui/sale.tsx'
import { useReady } from '@/ui/workspace.tsx'

/** A quote is refused at 10% price impact, or when it pays 10% less than CoinGecko's price. */
const MAX_IMPACT = 0.1
const QUOTE_MS = 40_000

type Item = { h: Holding; raw: string; cost: Decimal | null; worth: Decimal | null; why: 'ok' | 'cost' | 'changed' | 'order' }
type Checked = { q: Quote; acceptable: boolean; proceeds: Decimal | null; impact: number; at: number } | 'busy' | { error: string }
/** Nobody's wallet. The example needs some address to ask Jupiter for a price. */
const EXAMPLE_TAKER = '1nc1nerator11111111111111111111111111111111'
const dollars = (raw: string) => new Decimal(raw).div(1e6)

export default function Sell() {
  const w = useReady()
  const { ledger, data, address, fx, example, linked } = w
  const [elsewhere, setElsewhere] = useState<Record<string, bigint>>({})
  const [holdings, setHoldings] = useState<Holding[] | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [quotes, setQuotes] = useState<Record<string, Checked>>({})
  const [target, setTarget] = useState(0)
  const [selling, setSelling] = useState<Item | null>(null)
  const [pending, setPending] = useState<PendingSale[]>([])
  const [share, setShare] = useState<Record<string, number>>({})
  const [checking, setChecking] = useState(false)
  const [holdingsSaved, setHoldingsSaved] = useState(false)
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer) }, [])
  useEffect(() => { setQuotes({}) }, [ledger, holdings, elsewhere])

  const exampleHoldings = async (): Promise<Holding[]> => {
    const held = [...ledger.lots].map(([mint, lots]) => ({ mint, raw: lots.reduce((n, l) => n + l.raw, 0n) })).filter((x) => x.raw > 0n)
    const now = await api<Record<string, { price: string | null; reserve: string | null }>>('/api/worth', held.map((x) => x.mint)).then(v => { setHoldingsSaved(false); return v }).catch(() => { setHoldingsSaved(true); return savedPrices })
    return held.map(({ mint, raw }) => {
      const t = data.tokens[mint]!
      const p = now[mint]
      return { mint, native: mint === SOL, name: t.name, symbol: t.symbol, decimals: t.decimals, raw: raw.toString(), priceUsd: p?.price ?? null, reserveUsd: p?.reserve ?? null, valueUsd: p?.price ? new Decimal(raw.toString()).div(10 ** t.decimals).mul(p.price).toString() : null }
    })
  }

  const loadHoldings = useCallback(() => {
    setError(null)
    const held = example ? exampleHoldings() : Promise.all([address, ...linked].map((a) => api<Holding[]>(`/api/holdings?address=${a}`))).then(([own, ...others]) => {
      // Purchases are pooled across the user's wallets, so balances are compared pooled too. Only this wallet can sell.
      const sum: Record<string, bigint> = {}
      for (const h of others.flat()) sum[h.mint] = (sum[h.mint] ?? 0n) + BigInt(h.raw)
      setElsewhere(sum)
      return own!
    })
    held.then(setHoldings, (e) => setError(e instanceof ApiError ? e : new ApiError('DOWN', 'Something went wrong.')))
    // The example's holdings come from its own ledger, which never changes under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, example, linked])
  useEffect(loadHoldings, [loadHoldings])
  useEffect(() => {
    get<PendingSale[]>(pendingKey(address)).then((p) => setPending(pendingList(p))).catch(() => {})
  }, [address])

  const latest = [...fx].filter(([, v]) => 'rate' in v).sort(([a], [b]) => b.localeCompare(a))[0]
  const rate = latest && 'rate' in latest[1] ? { date: latest[0], rate: latest[1].rate } : null
  const naira = (d: Decimal) => (rate ? ngn(d.mul(rate.rate), 0) : null)

  const check = useCallback(async (i: Item) => {
    setQuotes((q) => ({ ...q, [i.h.mint]: 'busy' }))
    try {
      const q = await api<Quote>(`/api/quote?wallet=${example ? EXAMPLE_TAKER : address}&mint=${i.h.mint}&raw=${i.raw}`)
      const proceeds = q.ok ? dollars(q.out) : null
      const part = new Decimal(i.raw).div(i.h.raw)
      const shortfall = proceeds && i.worth?.gt(0) ? 1 - proceeds.div(i.worth.mul(part)).toNumber() : 0
      const impact = q.ok ? Math.max(q.impact, shortfall) : 1
      setQuotes((x) => ({ ...x, [i.h.mint]: { q, proceeds, impact, acceptable: q.ok && impact < MAX_IMPACT, at: Date.now() } }))
    } catch (e) {
      setQuotes((x) => ({ ...x, [i.h.mint]: { error: e instanceof ApiError ? e.message : 'Something went wrong.' } }))
    }
  }, [address, example])

  if (error) return <><h1>What a sale could change</h1><Empty title="Can’t see what you hold right now"><p>{error.message.replace(/\.$/, '')}. Offset uses CoinGecko for your balances and prices.</p><button className="primary" onClick={loadHoldings}>Try again</button></Empty></>
  if (!holdings) return <><h1>What a sale could change</h1><p className="help" role="status">Checking what you hold…</p></>

  const items: Item[] = holdings
    .filter((h) => !h.native && h.mint !== SOL && !STABLECOINS.has(h.mint) && h.raw !== '0')
    .map((h) => {
      const lots = ledger.lots.get(h.mint) ?? []
      const held = lots.reduce((n, l) => n + l.raw, 0n)
      const raw = ((BigInt(h.raw) * BigInt(share[h.mint] ?? 100)) / 100n || 1n).toString()
      const total = BigInt(h.raw) + (elsewhere[h.mint] ?? 0n)
      const uncertain = orderInDoubt(ledger, h.mint, BigInt(raw))
      const cost = uncertain ? null : nextCost(lots, BigInt(raw))
      const known = cost !== null
      return {
        h, raw, worth: h.valueUsd ? new Decimal(h.valueUsd) : null,
        cost: held === total ? cost : null,
        why: uncertain ? 'order' : held !== total && known ? 'changed' : known ? 'ok' : 'cost',
      }
    })
  // With a known cost first, then what is worth something. The rest is spam, and is folded away.
  const main = items.filter((i) => i.why === 'ok' || (i.worth?.gte(1) ?? false)).sort((a, b) => Number(b.why === 'ok') - Number(a.why === 'ok') || Number(b.worth ?? 0) - Number(a.worth ?? 0))
  const rest = items.length - main.length
  const under = main.filter((i) => i.why === 'ok' && i.worth && i.worth.mul(share[i.h.mint] ?? 100).div(100).lt(i.cost!))
  const result = (i: Item) => {
    const c = quotes[i.h.mint]
    return c && c !== 'busy' && 'q' in c && c.q.raw === i.raw && clock - c.at < QUOTE_MS && c.acceptable && c.proceeds && i.cost ? c.proceeds.sub(i.cost) : null
  }
  const raw = (i: Item) => i.raw !== i.h.raw
  const fixable = (mint: string) => (ledger.lots.get(mint) ?? []).some((l) => l.issue && l.issue !== 'NO_PRICE' && l.issue !== 'HISTORY_GAP')
  const ready = under.map((i) => ({ i, r: result(i) })).filter((x): x is { i: Item; r: Decimal } => x.r !== null && x.r.lt(0))
  const max = ready.reduce((s, x) => s + x.r.abs().toNumber(), 0)
  const unchecked = under.filter((i) => { const q = quotes[i.h.mint]; return !q || (q !== 'busy' && ('error' in q || clock - q.at >= QUOTE_MS)) })
  const p = plan(Math.min(target, max), ready.map((x) => ({ mint: x.i.h.mint, loss: x.r.abs().toNumber(), impact: (quotes[x.i.h.mint] as { impact: number }).impact })))
  const blocked = new Set(pending.map((x) => x.mint))

  const checkAll = async () => {
    setChecking(true)
    for (const i of unchecked) {
      await check(i)
      await new Promise((r) => setTimeout(r, 2100)) // Jupiter allows one quote every two seconds without a key
    }
    setChecking(false)
  }

  return (
    <>
      <h1>What a sale could change</h1>
      {holdingsSaved && <p className="notice">Live holding prices could not be refreshed. This example uses saved CoinGecko prices from {new Date(SAVED_AT * 1000).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos' })}; these are not current market values. <button onClick={loadHoldings}>Retry live prices</button></p>}
      <p className="help">If you sell something for less than you paid, that loss can reduce this year’s gains. Losses you don’t use carry forward, so there’s no need to rush. This is a preview, not advice to sell.</p>
      {pending.map((s) => <Pending key={s.signature} sale={s} address={address} onDone={() => { setPending((all) => all.filter((x) => x.signature !== s.signature)); w.refresh(); loadHoldings() }} />)}

      {under.length > 0 && (
        <section className="sumbox plan">
          <h2>Try a target</h2>
          {max === 0 ? (
            <>
              <p>{under.length === 1 ? 'One holding is' : `${under.length} holdings are`} worth less than you paid. Offset needs real prices for {under.length === 1 ? 'it' : 'them'} first.</p>
              {unchecked.length > 0 ? <button className="primary" onClick={checkAll} disabled={checking}>{checking ? 'Getting prices…' : 'Get prices'}</button> : <p className="wait">None of them can be sold at an acceptable price right now.</p>}
            </>
          ) : (
            <>
              <label htmlFor="target">Losses to realise</label>
              <input id="target" type="range" min={0} max={max} step={max / 100} value={Math.min(target, max)} onChange={(e) => setTarget(Number(e.target.value))} aria-valuetext={usd(new Decimal(Math.min(target, max)))} />
              <p className="lead num">{usd(new Decimal(Math.min(target, max)))} <small>of {usd(new Decimal(max))} possible</small></p>
              {p.picks.length > 0 ? (
                <>
                  <p>Selling {p.picks.map((x) => main.find((i) => i.h.mint === x.mint)!.h.symbol).join(' and ')} would realise a loss of about <b className="num">{usd(new Decimal(p.total))}</b>{rate && <> ({naira(new Decimal(p.total))})</>}.</p>
                  <p className="help">{p.reached ? 'That’s the fewest sales that reach your target.' : 'These holdings cannot reach your target.'} {p.exact ? 'The combinations were compared for the smallest overshoot.' : 'The overshoot search reached its limit; a closer combination may exist.'} Each is a separate sale that you sign.</p>
                </>
              ) : <p className="help">Move the slider to see which holdings would get you there.</p>}
            </>
          )}
        </section>
      )}

      {main.length === 0 ? (
        <Empty title="No eligible tokens found to preview"><p>SOL and dollar stablecoins aren’t offered here.{rest > 0 && ` The other ${plural(rest, 'token')} in this wallet ${rest === 1 ? 'has' : 'have'} no known cost and almost no value.`}</p></Empty>
      ) : (
        <ul className="holdings">
          {main.map((i) => {
            const c = quotes[i.h.mint]
            const r = result(i)
            const stale = c && c !== 'busy' && 'q' in c && clock - c.at >= QUOTE_MS
            const got = c && c !== 'busy' && 'q' in c && c.q.raw === i.raw && !stale ? c : null
            return (
              <li key={i.h.mint} className={p.picks.some((x) => x.mint === i.h.mint) ? 'picked' : ''}>
                <header><h2>{i.h.symbol || 'Unnamed token'}</h2><span className="num">{amount(BigInt(i.h.raw), i.h.decimals)}</span></header>
                <dl>
                  <div><dt>{raw(i) ? 'You paid for this part' : 'You paid'}</dt><dd><Dollars value={i.cost} plain /></dd></div>
                  <div><dt>{holdingsSaved ? 'Value at saved prices' : raw(i) ? 'All of it is worth' : 'Worth now'}</dt><dd><Dollars value={i.worth} plain /></dd></div>
                  {i.h.reserveUsd && <div><dt>Available to trade against</dt><dd className="num">{usd(new Decimal(i.h.reserveUsd), 0)}</dd></div>}
                </dl>
                {i.why === 'cost' && <p className="wait">Offset doesn’t know what all of this cost, so it can’t say what selling would change. {fixable(i.h.mint) && <Link href={`/w/${address}/costs?token=${i.h.mint}`}>Fill in what’s missing</Link>}</p>}
                {i.why === 'changed' && <p className="wait">This balance has changed since Offset read the wallet. <button onClick={() => { w.refresh(); loadHoldings() }} disabled={!!w.refreshing}>{w.refreshing ? 'Updating…' : 'Update'}</button></p>}
                {i.why === 'order' && <p className="notice">The oldest purchase cannot be established yet. This token is excluded from sale recommendations. <Link href={`/w/${address}/costs?token=${i.h.mint}`}>Review purchase dates and costs</Link></p>}
                {stale && <p className="wait" role="status">This quote expired. Get a new price before relying on the proceeds or selling.</p>}
                {got && <p className="help">Quote checked {Math.max(0, Math.floor((clock - got.at) / 1000))} seconds ago. Refreshes are required after 40 seconds.</p>}
                {c && c !== 'busy' && 'error' in c && <p className="error" role="alert">{c.error}</p>}
                {got && !got.acceptable && <p className="wait"><b>No acceptable quote for this amount.</b> {got.q.ok ? `Selling this much would lose about ${Math.round(got.impact * 100)}% to the sale itself. ${(share[i.h.mint] ?? 100) > 25 ? 'Try a smaller amount.' : ''}` : 'Nobody is offering to buy it at this size.'}</p>}
                {got?.acceptable && got.proceeds && got.q.ok && (
                  <dl className="sum">
                    <div><dt>You’d get about</dt><dd><Dollars value={got.proceeds} plain /></dd></div>
                    <div><dt>At least</dt><dd><Dollars value={dollars(got.q.minOut)} plain /></dd></div>
                    <div><dt>Lost to moving the price</dt><dd className="num">{got.impact < 0.001 ? 'under 0.1%' : `${(got.impact * 100).toFixed(1)}%`}</dd></div>
                    {r && <div className="total"><dt>Change to your {w.report.year} result</dt><dd><Dollars value={r} />{rate && <small>about {naira(r)}</small>}</dd></div>}
                    {r && w.report.coverage.counted > 0 && <div><dt>Counted result after</dt><dd><Dollars value={w.report.usd.net.add(r)} /><small>now <Dollars value={w.report.usd.net} /></small></dd></div>}
                  </dl>
                )}
                {i.why === 'ok' && (
                  <div className="filter" role="group" aria-label={`How much ${i.h.symbol} to sell`}>
                    {([[25, '25%'], [50, 'Half'], [100, 'All']] as const).map(([n, l]) => (
                      <button key={n} aria-pressed={(share[i.h.mint] ?? 100) === n} disabled={c === 'busy' || checking} onClick={() => { setShare((s) => ({ ...s, [i.h.mint]: n })); setQuotes(({ [i.h.mint]: _, ...q }) => q) }}>{l}</button>
                    ))}
                  </div>
                )}
                {i.why === 'ok' && (
                  <div className="actions">
                    <button onClick={() => check(i)} disabled={c === 'busy' || checking}>{c === 'busy' ? 'Getting a price…' : got ? 'Get a new price' : 'Preview a sale'}</button>
                    {got?.acceptable && example && <Link className="button" href="/#address">Use my own wallet to sell</Link>}
                    {got?.acceptable && !example && <button className="primary" disabled={blocked.has(i.h.mint)} onClick={() => setSelling(i)}>Sell…</button>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {rest > 0 && main.length > 0 && <p className="help">{plural(rest, 'other token')} {rest === 1 ? 'has' : 'have'} no known cost and almost no value, so {rest === 1 ? 'it isn’t' : 'they aren’t'} shown.</p>}
      {rate && <p className="help">Naira here uses the Central Bank’s rate for {rate.date}. The real figure will use the rate on the day you sell.</p>}
      <p className="help">SOL isn’t offered, because you need it to pay network fees.</p>
      <Credit />
      {selling && selling.cost && (
        <SaleDialog
          address={address} mint={selling.h.mint} symbol={selling.h.symbol || 'token'} raw={selling.raw} whole={selling.raw === selling.h.raw} decimals={selling.h.decimals} cost={selling.cost}
          quoted={(quotes[selling.h.mint] as { q: Quote & { ok: true } }).q}
          onClose={() => setSelling(null)}
          onSent={(s) => { setSelling(null); setPending((all) => [...all, s]) }}
        />
      )}
    </>
  )
}
