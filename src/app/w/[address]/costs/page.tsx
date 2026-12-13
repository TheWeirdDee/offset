'use client'
import { Decimal } from 'decimal.js'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useState, type FormEvent } from 'react'
import { fxFor, lagosDate } from '@/engine/fx.ts'
import type { TxFact } from '@/engine/history.ts'
import { IMMATERIAL } from '@/engine/ledger.ts'
import type { Row } from '@/engine/report.ts'
import { api } from '@/lib/api.ts'
import type { WireValuation } from '@/server/prices.ts'
import type { Answer } from '@/engine/types.ts'
import { checkEntry, noonLagos, type Entry } from '@/lib/entered.ts'
import { amount, AWAITING, day, plural, tokenName, txLink } from '@/lib/words.ts'
import { Empty, Out } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'
import { ExchangeImport } from '@/ui/exchange-import.tsx'

type Deposit = { key: string; mint: string; signature: string; time: number; total: Decimal; left: Decimal; affects: number; couldChange: number }

function Gaps() {
  const { report, ledger, data, entries, answers, decimals, address } = useReady()
  const only = useSearchParams().get('token')

  const affects = new Map<string, number>()
  for (const r of report.rows)
    if (!r.stablecoin) for (const id of new Set(asking(r).map((l) => l.lotId.split(':').slice(0, 2).join(':')))) affects.set(id, (affects.get(id) ?? 0) + 1)
  const typed = (key: string) => entries.filter((e) => e.key === key).reduce((s, e) => s.add(e.amount), new Decimal(0))

  const list = new Map<string, Deposit>()
  for (const item of ledger.reviews) {
    if (!item.inbound) continue
    const mint = item.mints[0]!
    const key = `${item.signature}:${mint}`
    const left = new Decimal((item.raw ?? 0n).toString()).div(new Decimal(10).pow(decimals(mint)))
    // A sale that used other tokens still depends on this deposit if its real purchase date could put it first.
    const couldChange = report.rows.filter((r) => r.counted && r.orderUncertain && r.mint === mint && r.time >= item.time && !r.lots.some((l) => l.lotId.startsWith(key))).length
    list.set(key, { key, mint, signature: item.signature, time: item.time, left, total: left.add(typed(key)), affects: affects.get(key) ?? 0, couldChange })
  }
  // A deposit that is fully explained leaves the review list, but must stay here to be edited.
  for (const e of entries) {
    if (list.has(e.key)) continue
    const [signature, mint] = e.key.split(':') as [string, string]
    const time = data.facts.find((f) => f.signature === signature)?.time
    list.set(e.key, { key: e.key, mint, signature, time: time ?? noonLagos(e.date), total: typed(e.key), left: new Decimal(0), affects: affects.get(e.key) ?? 0, couldChange: 0 })
  }
  const all = [...list.values()].sort((a, b) => b.affects - a.affects || b.time - a.time)
  const holding = (d: Deposit) => (ledger.lots.get(d.mint) ?? []).some((l) => l.id.startsWith(d.key))
  const matter = all.filter((d) => (only ? d.mint === only : d.affects > 0 || d.couldChange > 0 || entries.some((e) => e.key === d.key)))
  const held = only ? [] : all.filter((d) => !matter.includes(d) && holding(d))
  const rest = only ? 0 : all.length - matter.length - held.length

  // Movements that cast doubt on a sale, or on something still held.
  const doubts = new Map<string, number>()
  for (const r of report.rows) if (!r.stablecoin && (!only || r.mint === only)) for (const s of new Set(asking(r).flatMap((l) => l.doubts ?? []))) doubts.set(s, (doubts.get(s) ?? 0) + 1)
  for (const [mint, lots] of ledger.lots) if (only === mint) for (const l of lots) for (const s of l.doubts ?? []) doubts.set(s, doubts.get(s) ?? 0)
  const moves = data.facts.filter((f) => doubts.has(f.signature) || (f.signature in answers && (!only || mintOf(f) === only))).reverse()
  const open = moves.filter((f) => !answers[f.signature])

  return (
    <>
      <h1>Fill the gaps</h1>
      <p className="help">The blockchain doesn’t record why tokens moved or what you paid elsewhere. Only you know. What you add stays on this device and is marked as yours in your downloads.</p>
      <ExchangeImport gaps={all.map(d => ({ ...d, symbol: data.tokens[d.mint]?.symbol ?? '', decimals: decimals(d.mint) }))} />
      {only && <p className="actions"><span>Showing only <b>{tokenName(data.tokens, only)}</b>.</span> <Link className="button" href={`/w/${address}/costs`}>Show everything</Link></p>}
      {moves.length > 0 && (
        <section>
          <h2>Where did these go?</h2>
          <p className="help">Moving tokens between your own wallets, staking them or giving them away isn’t a sale. Paying someone with them is.</p>
          <Moves list={moves} open={open} sales={doubts} />
        </section>
      )}
      {matter.length === 0 && moves.length === 0 ? (
        <Empty title="Nothing to add">
          <p>{held.length || rest ? `None of your ${report.year} sales are waiting on you.` : 'Offset isn’t missing anything.'}</p>
        </Empty>
      ) : matter.length > 0 && (
        <section>
          <h2>What did you pay for these?</h2>
          <p className="help">They arrived from somewhere else, so the cost isn’t on this wallet.</p>
          <details className="other">
            <summary>Where do I find what I paid?</summary>
            <p>If you bought on an exchange, open its app and look for <b>Orders</b>, <b>Trade history</b> or <b>P2P orders</b>. Find the purchase and copy the date, the amount you got and the total you paid. If it came from a person or another wallet, check your bank alerts for that day.</p>
          </details>
          {matter.map((d) => <DepositCard key={d.key} d={d} />)}
        </section>
      )}
      {held.length > 0 && (
        <details className="other">
          <summary>{plural(held.length, 'deposit')} you still hold</summary>
          <p className="help">None of your {report.year} sales used {held.length === 1 ? 'it' : 'these'}. Add a cost only if you want to preview selling.</p>
          <div className="stack">{held.slice(0, 40).map((d) => <DepositCard key={d.key} d={d} />)}</div>
        </details>
      )}
      {rest > 0 && <p className="help">{plural(rest, 'other deposit')} {rest === 1 ? 'has' : 'have'} no known cost, but {rest === 1 ? 'it’s' : 'they’re'} not behind any of your {report.year} sales.</p>}
    </>
  )
}

export default function Costs() {
  return (
    <Suspense>
      <Gaps />
    </Suspense>
  )
}

/** The purchases behind a sale that are worth asking about. Ones too small to change it aren't. */
const asking = (r: Row) => {
  const small = r.lots.filter((l) => l.issue && l.raw * IMMATERIAL <= r.raw)
  return small.reduce((n, l) => n + l.raw, 0n) * IMMATERIAL <= r.raw ? r.lots.filter((l) => !small.includes(l)) : r.lots
}
const mintOf = (f: TxFact) => (f.what.kind === 'transfer_out' ? f.what.asset.mint : undefined)
const CHOICES: [Answer, string][] = [['own', 'My own wallet or exchange'], ['gift', 'A gift'], ['payment', 'I paid someone']]

function Moves({ list, open, sales }: { list: TxFact[]; open: TxFact[]; sales: Map<string, number> }) {
  const { data, answers, saveAnswers, decimals, report, address } = useReady()
  const [limit, setLimit] = useState(8)
  const say = (f: TxFact, a: Answer) => {
    const { [f.signature]: had, ...others } = answers
    saveAnswers(had === a ? others : { ...answers, [f.signature]: a })
  }
  const bulk = open.length > 1
  return (
    <>
      {bulk && (
        <p className="actions">
          <button onClick={() => saveAnswers({ ...answers, ...Object.fromEntries(open.map((f) => [f.signature, 'own' as const])) })}>All {open.length} were my own wallet, exchange or staking</button>
          <span className="help">You can change any of them after.</span>
        </p>
      )}
      <ul className="lots moves">
        {list.slice(0, limit).map((f) => {
          const out = f.what.kind === 'transfer_out' ? [f.what.asset] : f.what.kind === 'review' ? f.what.deltas.filter((d) => d.delta < 0n).map((d) => ({ mint: d.mint, raw: -d.delta })) : []
          const label = out.map((x) => `${amount(x.raw, decimals(x.mint))} ${tokenName(data.tokens, x.mint)}`).join(' and ')
          const n = sales.get(f.signature) ?? 0
          const choices: [Answer, string][] = f.what.kind === 'review' ? [['own', 'Staking, lending or my own']] : CHOICES
          return (
            <li key={f.signature}>
              <span><b>{label}</b><small>Left {day(f.time)}. <Out href={txLink(f.signature)}>See it on Solscan</Out>{n > 0 && ` Holding up ${plural(n, 'sale')} in ${report.year}.`}</small></span>
              <div className="filter" role="group" aria-label={`Why ${label} left on ${day(f.time)}`}>
                {choices.map(([a, text]) => <button key={a} aria-pressed={answers[f.signature] === a} onClick={() => say(f, a)}>{text}</button>)}
              </div>
            </li>
          )
        })}
      </ul>
      {list.length > limit && <button onClick={() => setLimit(limit + 30)}>Show more ({list.length - limit} left)</button>}
      <p className="help">Not sure? Leave it, and the sales it affects stay out of your total. If you sold on an exchange after moving tokens there, Offset can’t see that sale, so tell your accountant. If it went to another Solana wallet of yours, <Link href={`/w/${address}#wallets`}>add that wallet</Link> instead and Offset will follow it.</p>
    </>
  )
}

function DepositCard({ d }: { d: Deposit }) {
  const { data, entries, saveEntries, fx, report, decimals } = useReady()
  const [busy, setBusy] = useState(false)
  const [none, setNone] = useState(false)
  /** The market price when it arrived: the cost of a reward (circular 9.5(4)), or only a stand-in for a purchase. */
  const market = async (basis: 'market' | 'reward') => {
    setBusy(true)
    setNone(false)
    const dp = decimals(d.mint)
    const ask = { signature: d.signature, time: d.time, legs: [{ mint: d.mint, raw: d.left.mul(new Decimal(10).pow(dp)).toFixed(0), decimals: dp }] }
    const [v] = await api<WireValuation[]>('/api/prices', [/^example/.test(d.signature) ? { ...ask, signature: '1'.repeat(88) } : ask]).catch(() => [undefined])
    setBusy(false)
    if (!v?.ok) return setNone(true)
    saveEntries([...entries, { id: crypto.randomUUID(), key: d.key, date: lagosDate(d.time), time: new Date((d.time + 3600) * 1000).toISOString().slice(11, 16), amount: d.left.toFixed(), paid: new Decimal(v.usd).toString(), currency: 'USD', basis, source: `${v.source}; observed ${new Date(v.observedAt * 1000).toISOString()}; ${v.granularity}` }])
  }
  const [open, setOpen] = useState<string | null>(null) // an entry id, or 'new'
  const name = tokenName(data.tokens, d.mint)
  const mine = entries.filter((e) => e.key === d.key).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <section className="deposit">
      <h2>{d.total.toFixed()} {name}</h2>
      <p className="help">Arrived {day(d.time)}. <Out href={txLink(d.signature)}>See it on Solscan</Out>{d.affects > 0 && `. ${plural(d.affects, 'sale')} in ${report.year} used it.`}{d.couldChange > 0 && `. ${plural(d.couldChange, 'sale')} in ${report.year} could change if you bought it before the tokens that were sold.`}</p>
      {mine.length > 0 && (
        <ul className="lots">
          {mine.map((e) => {
            const waiting = e.currency === 'NGN' && !fxFor(fx, noonLagos(e.date), Date.now() / 1000).ok
            return (
              <li key={e.id}>
                <span>
                  <b>{e.amount} {name}</b>
                  <small>{e.basis ? 'Arrived' : 'Bought'} {day(noonLagos(e.date))}{e.basis ? ', worth' : ' for'} {e.currency === 'USD' ? '$' : '₦'}{Number(e.paid).toLocaleString('en', { maximumFractionDigits: 2 })}</small>
                  <small><em>{e.basis === 'market' ? 'Estimated arrival value' : e.basis === 'reward' ? 'Reward, at its value that day' : 'Entered by you'}</em></small>
                  {waiting && <small className="wait">{AWAITING}. Enter it in dollars to use it now.</small>}
                </span>
                <span className="actions">
                  {!e.basis && <button onClick={() => setOpen(e.id)}>Edit<span className="sr"> purchase of {e.amount} {name}</span></button>}
                  <button onClick={() => { saveEntries(entries.filter((x) => x.id !== e.id)); setOpen(null) }}>Remove<span className="sr"> purchase of {e.amount} {name}</span></button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {mine.some((e) => e.basis === 'reward') && <p className="help">The value of a reward is also income for the year it arrived. Tell your accountant.</p>}
      <p className={d.left.gt(0) ? 'wait' : 'gain'}>{d.left.gt(0) ? `Cost not known for ${d.left.toFixed()} ${name}.` : 'All of this deposit has a cost.'}</p>
      {open ? (
        <EntryForm key={open} d={d} name={name} initial={mine.find((e) => e.id === open)} onDone={() => setOpen(null)} />
      ) : (
        d.left.gt(0) && (
          <>
            <p className="actions">
              <button className="primary" onClick={() => setOpen('new')}>{mine.length ? 'Add another purchase' : 'Add what you paid'}</button>
              <button onClick={() => market('market')} disabled={busy}>I don’t remember. Estimate it</button>
              <button onClick={() => market('reward')} disabled={busy}>It was a reward or airdrop</button>
            </p>
            <p className="help" role="status">{busy ? 'Asking CoinGecko for the price when it arrived…' : none ? 'CoinGecko has no price for that moment, so this one needs the cost from you.' : 'An estimate uses CoinGecko’s price when it arrived, and stays marked as an estimate.'}</p>
          </>
        )
      )}
    </section>
  )
}

function EntryForm({ d, name, initial, onDone }: { d: Deposit; name: string; initial?: Entry; onDone: () => void }) {
  const { entries, saveEntries, decimals } = useReady()
  const left = d.left.add(initial?.amount ?? 0)
  const [f, setF] = useState({ date: initial?.date ?? '', time: initial?.time ?? '', amount: initial?.amount ?? left.toFixed(), paid: initial?.paid ?? '', currency: initial?.currency ?? ('NGN' as Entry['currency']) })
  const [error, setError] = useState<{ field: string; message: string } | null>(null)
  const put = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value })
    setError(null)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const r = checkEntry(f, { time: d.time, left, decimals: decimals(d.mint), symbol: name })
    if (!r.ok) {
      document.getElementById(`e-${r.field}`)?.focus()
      return setError(r)
    }
    const entry: Entry = { ...r.entry, id: initial?.id ?? crypto.randomUUID(), key: d.key }
    saveEntries([...entries.filter((x) => x.id !== entry.id), entry])
    onDone()
  }
  const bad = (k: string) => (error?.field === k ? { 'aria-invalid': true, 'aria-describedby': 'e-error' } : {})
  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label htmlFor="e-date">When you bought it<small>The day you bought it, even if you moved it here later. No record? Leave this deposit as it is.</small></label>
      <input id="e-date" type="date" value={f.date} max={lagosDate(d.time)} onChange={put('date')} autoFocus {...bad('date')} />
      <label htmlFor="e-time">Purchase time in Lagos (optional)<small>Leave blank if unknown. Purchases on the same day may need an ordering review.</small></label>
      <input id="e-time" type="time" value={f.time} onChange={put('time')} {...bad('time')} />
      <label htmlFor="e-amount">How much {name} you bought<small>If you bought in several goes, add each one separately.</small></label>
      <input id="e-amount" inputMode="decimal" value={f.amount} onChange={put('amount')} {...bad('amount')} />
      <label htmlFor="e-paid">Total you paid, with fees</label>
      <div className="row">
        <select aria-label="Currency" value={f.currency} onChange={put('currency')}>
          <option value="NGN">₦ Naira</option>
          <option value="USD">$ Dollars</option>
        </select>
        <input id="e-paid" inputMode="decimal" value={f.paid} onChange={put('paid')} {...bad('paid')} />
      </div>
      {error && <p id="e-error" className="error" role="alert">{error.message}</p>}
      <div className="actions">
        <button className="primary">Save</button>
        <button type="button" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}
