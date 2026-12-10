import { Decimal } from 'decimal.js'
import { z } from 'zod'

export const CBN_PAGE = 'https://www.cbn.gov.ng/rates/ExchRateByCurrency.html'
export const CBN_API = 'https://www.cbn.gov.ng/api/GetAllNFEM_Rates'

const Row = z.object({ ratedate: z.string(), weightedAvgRate: z.string() })
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export type FxTable = Map<string, { rate: Decimal } | { conflict: string[] }>
export type Fx = { ok: true; date: string; rate: Decimal; source: string } | { ok: false; date: string; reason: 'FX_NOT_PUBLISHED' | 'FX_NOT_FINAL' | 'FX_CONFLICT' }

/** Nigeria is UTC+1 all year. The disposal date is the Lagos calendar date. */
export const lagosDate = (unixSeconds: number) => new Date((unixSeconds + 3600) * 1000).toISOString().slice(0, 10)

/**
 * CBN states on its rates page that the NFEM rate "is derived at Volume Weighted Average and stands
 * as the official exchange rate for the day", so that column is used rather than the closing rate.
 */
export function parseCbn(json: unknown): FxTable {
  const table: FxTable = new Map()
  for (const r of z.array(Row).min(1).parse(json)) {
    const [month, day, year] = r.ratedate.split('-')
    const m = MONTHS.indexOf(month ?? '') + 1
    if (!m || !day || !year) throw new Error(`Unreadable CBN date: ${r.ratedate}`)
    const rate = new Decimal(r.weightedAvgRate.replace(/,/g, ''))
    if (!rate.isFinite() || rate.lte(0)) continue
    const key = `${year}-${String(m).padStart(2, '0')}-${day.padStart(2, '0')}`
    const had = table.get(key)
    if (!had) table.set(key, { rate })
    else if ('conflict' in had) had.conflict.push(rate.toString())
    else if (!had.rate.eq(rate)) table.set(key, { conflict: [had.rate.toString(), rate.toString()] })
  }
  return table
}

/** Never falls back to a neighbouring day: the circular does not say which day a weekend trade uses. */
export function fxFor(table: FxTable, time: number, now: number): Fx {
  const date = lagosDate(time)
  if (date >= lagosDate(now)) return { ok: false, date, reason: 'FX_NOT_FINAL' }
  const hit = table.get(date)
  if (!hit) return { ok: false, date, reason: 'FX_NOT_PUBLISHED' }
  if ('conflict' in hit) return { ok: false, date, reason: 'FX_CONFLICT' }
  return { ok: true, date, rate: hit.rate, source: CBN_PAGE }
}
