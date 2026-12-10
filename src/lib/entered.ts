import { Decimal } from 'decimal.js'
import { fxFor, lagosDate, type FxTable } from '../engine/fx.ts'
import type { EnteredLot } from '../engine/types.ts'

/** One purchase typed in by the user. `key` is the deposit it explains: signature:mint. */
export type Entry = { id: string; key: string; date: string; amount: string; paid: string; currency: 'USD' | 'NGN'; /** absent: typed in. Otherwise CoinGecko's price when it arrived, as an estimate or for a reward. */ basis?: 'market' | 'reward' }

const number = (s: string) => {
  const t = s.replace(/,/g, '').trim()
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? new Decimal(t) : null
}
export const noonLagos = (date: string) => Date.parse(`${date}T11:00:00Z`) / 1000

export type Check = { ok: true; entry: Omit<Entry, 'id' | 'key'> } | { ok: false; field: 'date' | 'amount' | 'paid'; message: string }

export function checkEntry(f: Omit<Entry, 'id' | 'key'>, deposit: { time: number; left: Decimal; decimals: number; symbol: string }): Check {
  const no = (field: 'date' | 'amount' | 'paid', message: string): Check => ({ ok: false, field, message })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || Number.isNaN(noonLagos(f.date))) return no('date', 'Enter the date you bought it.')
  if (f.date < '2010-01-01') return no('date', 'That date is too early.')
  if (f.date > lagosDate(deposit.time)) return no('date', `You received this on ${lagosDate(deposit.time)}, so you must have bought it by then.`)
  const amount = number(f.amount)
  if (!amount || amount.lte(0)) return no('amount', 'Enter how much you bought.')
  if (amount.decimalPlaces() > deposit.decimals) return no('amount', `${deposit.symbol} has at most ${deposit.decimals} decimal places.`)
  if (amount.gt(deposit.left)) return no('amount', `Only ${deposit.left.toString()} ${deposit.symbol} of this deposit is unexplained.`)
  const paid = number(f.paid)
  // Zero is refused on purpose: an unknown cost must stay unknown.
  if (!paid || paid.lte(0)) return no('paid', 'Enter the total you paid. If you don’t know, leave this deposit as it is.')
  return { ok: true, entry: { ...f, amount: amount.toString(), paid: paid.toString() } }
}

/** Naira costs convert at the official rate on the purchase date (circular 9.3.1). No rate means no cost. */
export function toLots(entries: Entry[], fx: FxTable, decimals: (mint: string) => number, now: number): Record<string, EnteredLot[]> {
  const out: Record<string, EnteredLot[]> = {}
  for (const e of entries) {
    const mint = e.key.split(':')[1]!
    const acquiredAt = noonLagos(e.date)
    const rate = e.currency === 'NGN' ? fxFor(fx, acquiredAt, now) : null
    const costUsd = !rate ? new Decimal(e.paid) : rate.ok ? new Decimal(e.paid).div(rate.rate) : null
    const raw = BigInt(new Decimal(e.amount).mul(new Decimal(10).pow(decimals(mint))).toFixed(0))
    ;(out[e.key] ??= []).push({ raw, acquiredAt, costUsd, basis: e.basis })
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.acquiredAt - b.acquiredAt)
  return out
}
