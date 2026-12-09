'use client'
import { Decimal } from 'decimal.js'
import { useState, type FormEvent } from 'react'
import { fxFor, lagosDate } from '@/engine/fx.ts'
import { checkEntry, noonLagos, type Entry } from '@/lib/entered.ts'
import { AWAITING, day, plural, tokenName, txLink } from '@/lib/words.ts'
import { Empty, Out } from '@/ui/bits.tsx'
import { useReady } from '@/ui/workspace.tsx'

type Deposit = { key: string; mint: string; signature: string; time: number; total: Decimal; left: Decimal; affects: number; couldChange: number }

export default function Costs() {
  const { report, ledger, data, entries, decimals } = useReady()

  const affects = new Map<string, number>()
  for (const r of report.rows)
    if (!r.stablecoin) for (const id of new Set(r.lots.map((l) => l.lotId.split(':').slice(0, 2).join(':')))) affects.set(id, (affects.get(id) ?? 0) + 1)
  const typed = (key: string) => entries.filter((e) => e.key === key).reduce((s, e) => s.add(e.amount), new Decimal(0))

  const list = new Map<string, Deposit>()
  for (const item of ledger.reviews) {
    if (item.reason !== 'UNKNOWN_BASIS_INBOUND' && item.reason !== 'MISSING_OPENING_LOTS') continue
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
    list.set(e.key, { key: e.key, mint, signature, time: data.facts.find((f) => f.signature === signature)?.time ?? 0, total: typed(e.key), left: new Decimal(0), affects: affects.get(e.key) ?? 0, couldChange: 0 })
  }
  const all = [...list.values()].sort((a, b) => b.affects - a.affects || b.time - a.time)
  const matter = all.filter((d) => d.affects > 0 || d.couldChange > 0 || entries.some((e) => e.key === d.key))
  const rest = all.length - matter.length

  return (
    <>
      <h1>What you paid</h1>
      <p className="help">When tokens arrive from an exchange or another wallet, Offset can see them land but not what they cost. Add that here. It stays on this device and is marked “Entered by you” everywhere it’s used.</p>
      {matter.length === 0 ? (
        <Empty title="Nothing to add">
          <p>{rest ? `None of your ${report.year} sales depend on a cost Offset couldn’t find.` : 'Offset isn’t missing the cost of anything.'}</p>
        </Empty>
      ) : (
        matter.map((d) => <DepositCard key={d.key} d={d} />)
      )}
      {rest > 0 && matter.length > 0 && <p className="help">{plural(rest, 'other deposit')} {rest === 1 ? 'has' : 'have'} no known cost, but none of your {report.year} sales used {rest === 1 ? 'it' : 'them'}.</p>}
    </>
  )
}

function DepositCard({ d }: { d: Deposit }) {
  const { data, entries, saveEntries, fx, report } = useReady()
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
                  <small>Bought {day(noonLagos(e.date))} for {e.currency === 'USD' ? '$' : '₦'}{Number(e.paid).toLocaleString('en', { maximumFractionDigits: 2 })}</small>
                  <small><em>Entered by you</em></small>
                  {waiting && <small className="wait">{AWAITING}. Enter it in dollars to use it now.</small>}
                </span>
                <span className="actions">
                  <button onClick={() => setOpen(e.id)}>Edit<span className="sr"> purchase of {e.amount} {name}</span></button>
                  <button onClick={() => { saveEntries(entries.filter((x) => x.id !== e.id)); setOpen(null) }}>Remove<span className="sr"> purchase of {e.amount} {name}</span></button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <p className={d.left.gt(0) ? 'wait' : 'gain'}>{d.left.gt(0) ? `Cost not known for ${d.left.toFixed()} ${name}.` : 'All of this deposit has a cost.'}</p>
      {open ? (
        <EntryForm key={open} d={d} name={name} initial={mine.find((e) => e.id === open)} onDone={() => setOpen(null)} />
      ) : (
        d.left.gt(0) && <button className="primary" onClick={() => setOpen('new')}>{mine.length ? 'Add another purchase' : 'Add what you paid'}</button>
      )}
    </section>
  )
}

function EntryForm({ d, name, initial, onDone }: { d: Deposit; name: string; initial?: Entry; onDone: () => void }) {
  const { entries, saveEntries, decimals } = useReady()
  const left = d.left.add(initial?.amount ?? 0)
  const [f, setF] = useState({ date: initial?.date ?? '', amount: initial?.amount ?? left.toFixed(), paid: initial?.paid ?? '', currency: initial?.currency ?? ('NGN' as Entry['currency']) })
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
      <label htmlFor="e-date">When you bought it<small>The day you bought it, even if you moved it here later.</small></label>
      <input id="e-date" type="date" value={f.date} max={lagosDate(d.time)} onChange={put('date')} autoFocus {...bad('date')} />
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
