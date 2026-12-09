import { Decimal } from 'decimal.js'
import type { Disposal, Reason } from './types.ts'
import type { Ledger } from './ledger.ts'
import { fxFor, lagosDate, type Fx, type FxTable } from './fx.ts'

export type Row = Disposal & { fx: Fx; resultNgn: Decimal | null; counted: boolean; excludedFor: Reason[] }
type Sum = { gains: Decimal; losses: Decimal; net: Decimal }
export type Report = {
  year: number
  rows: Row[]
  /** Only rows with a USD result AND an official rate. */
  ngn: Sum
  usd: Sum
  coverage: { disposals: number; counted: number; excluded: number; stablecoin: number; reasons: Partial<Record<Reason, number>> }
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
  const trades = rows.filter((r) => !r.stablecoin)
  const reasons: Partial<Record<Reason, number>> = {}
  for (const r of trades) if (!r.counted) for (const x of r.excludedFor) reasons[x] = (reasons[x] ?? 0) + 1
  return {
    year, rows,
    ngn: sum(counted.map((r) => r.resultNgn!)),
    usd: sum(counted.map((r) => r.resultUsd!)),
    coverage: { disposals: trades.length, counted: counted.length, excluded: trades.length - counted.length, stablecoin: rows.length - trades.length, reasons },
  }
}
