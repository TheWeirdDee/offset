import { Decimal } from 'decimal.js'
import type { Disposal, Reason, Valuation } from './types.ts'
import type { Ledger } from './ledger.ts'
import { fxFor, lagosDate, type Fx, type FxTable } from './fx.ts'

/** Two independent prices further apart than this are worth a person's attention. */
export const APART = 1.25
export const disputed = (v: Valuation): boolean => v.ok && !!v.other && Decimal.max(v.usd, v.other.usd).gt(Decimal.min(v.usd, v.other.usd).mul(APART))

export type Row = Disposal & { fx: Fx; resultNgn: Decimal | null; counted: boolean; excludedFor: Reason[] }
export type Sum = { gains: Decimal; losses: Decimal; net: Decimal }
export type Report = {
  year: number
  rows: Row[]
  /** Only rows with a USD result AND an official rate. */
  ngn: Sum
  usd: Sum
  /** The part of the naira total that rests on estimated costs. */
  estimated: Sum
  /** Every sale with a dollar result, whether or not it has an exchange rate yet. */
  dollars: Sum & { sales: number }
  coverage: {
    disposals: number
    counted: number
    excluded: number
    /** has a dollar result, waiting only for an exchange rate */
    awaitingFx: number
    /** counted, but missing history could change which lots were sold */
    orderUncertain: number
    /** counted, though CoinGecko's own prices disagree about it */
    disputed: number
    /** counted, using a cost the user gave */
    entered: number
    /** counted, using a market price as the cost */
    estimated: number
    stablecoin: number
    /** movements explained by the user */
    answered: number
    reasons: Partial<Record<Reason, number>>
  }
}

const sum = (xs: Decimal[]): Sum => {
  const zero = new Decimal(0)
  const gains = xs.filter((x) => x.gt(0)).reduce((a, b) => a.add(b), zero)
  const losses = xs.filter((x) => x.lt(0)).reduce((a, b) => a.add(b), zero)
  return { gains, losses, net: gains.add(losses) }
}

/** 9.4(2): each result is worked out in USD, then converted at that disposal date's rate. */
export function buildReport(ledger: Ledger, fx: FxTable, year: number, now: number): Report {
  const rows: Row[] = ledger.disposals
    .filter((d) => lagosDate(d.time).startsWith(`${year}-`))
    .map((d) => {
      const rate = fxFor(fx, d.time, now)
      const excludedFor: Reason[] = [...d.issues]
      if (!rate.ok) excludedFor.push(rate.reason)
      const counted = d.resultUsd !== null && rate.ok && !d.stablecoin
      // Rounded per row, so totals in the app, CSV and PDF add up to what is printed.
      const resultNgn = d.resultUsd !== null && rate.ok ? d.resultUsd.mul(rate.rate).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN) : null
      return { ...d, fx: rate, resultNgn, counted, excludedFor }
    })
  const counted = rows.filter((r) => r.counted)
  const guesses = counted.filter((r) => r.lots.some((l) => l.basis === 'market'))
  const trades = rows.filter((r) => !r.stablecoin)
  const known = trades.filter((r) => r.resultUsd !== null)
  const reasons: Partial<Record<Reason, number>> = {}
  for (const r of trades) if (!r.counted) for (const x of r.excludedFor) reasons[x] = (reasons[x] ?? 0) + 1
  return {
    year, rows,
    ngn: sum(counted.map((r) => r.resultNgn!)),
    usd: sum(counted.map((r) => r.resultUsd!)),
    estimated: sum(guesses.map((r) => r.resultNgn!)),
    dollars: { ...sum(known.map((r) => r.resultUsd!)), sales: known.length },
    coverage: {
      disposals: trades.length, counted: counted.length, excluded: trades.length - counted.length,
      awaitingFx: trades.filter((r) => r.resultUsd !== null && !r.fx.ok).length,
      orderUncertain: counted.filter((r) => r.orderUncertain).length,
      disputed: counted.filter((r) => disputed(r.valuation)).length,
      entered: counted.filter((r) => r.lots.some((l) => l.basis === 'entered' || l.basis === 'reward')).length,
      estimated: guesses.length,
      stablecoin: rows.length - trades.length, answered: ledger.answered, reasons,
    },
  }
}

/** Stops an export if a missing rate or cost ever turned into a number. */
export function assertReport(r: Report): Report {
  for (const row of r.rows) {
    if (!row.fx.ok && row.resultNgn !== null) throw new Error(`Naira shown without a rate: ${row.signature}`)
    if (row.resultUsd === null && row.resultNgn !== null) throw new Error(`Naira shown without a dollar result: ${row.signature}`)
    if (row.counted && (row.resultNgn === null || row.issues.length)) throw new Error(`Counted without a full result: ${row.signature}`)
  }
  const total = r.rows.filter((x) => x.counted).reduce((s, x) => s.add(x.resultNgn!), new Decimal(0))
  if (!total.eq(r.ngn.net)) throw new Error('Total does not match its rows')
  return r
}
