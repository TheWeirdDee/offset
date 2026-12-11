import { fxFor, type FxTable } from '../engine/fx.ts'
import { toEvents } from '../engine/history.ts'
import { buildLedger } from '../engine/ledger.ts'
import { assertReport, buildReport, type Report, type Row } from '../engine/report.ts'
import { toLots, type Entry } from './entered.ts'
import { revive } from './import.ts'
import { sample } from './sample.ts'
import { STABLECOINS } from './tokens.ts'
import { amount, day, ngn, REASON, REPORT_YEAR, tokenName, usd } from './words.ts'

/** One sale of the example, ready to print. Null means Offset would not show a number there either. */
export type Shown = { date: string; token: string; got: string; quantity: string; proceeds: string; cost: string | null; usd: string | null; rate: string | null; ngn: string | null; loss: boolean; why: string | null; day: string; href: string }
export type Showcase = { gains: string; losses: string; net: string; netLoss: boolean; counted: number; total: number; rows: Shown[]; worked: Shown; gap: { before: Shown; paid: string; after: Shown; counted: number } }

/** The landing page's figures come from the same engine as the app, run on the example. Nothing is typed in by hand. */
export function showcase(fx: FxTable, now: number): Showcase | null {
  const data = sample(now)
  const decimals = (m: string) => data.tokens[m]?.decimals ?? 0
  const run = (entries: Entry[]) => assertReport(buildReport(buildLedger(toEvents(data.facts, (s) => revive(data.valuations[s.signature]), toLots(entries, fx, decimals, now), {}), STABLECOINS), fx, REPORT_YEAR, now))
  const show = (r: Row): Shown => {
    const rate = fxFor(fx, r.time, now)
    return {
      date: day(r.time), day: rate.date, token: tokenName(data.tokens, r.mint), got: r.received ? tokenName(data.tokens, r.received.mint) : '', quantity: amount(r.raw, decimals(r.mint)),
      proceeds: r.proceedsUsd ? usd(r.proceedsUsd) : '', cost: r.costUsd && usd(r.costUsd), usd: r.resultUsd && usd(r.resultUsd), rate: rate.ok ? ngn(rate.rate) : null, ngn: r.resultNgn && ngn(r.resultNgn),
      loss: !!r.resultUsd?.isNeg(), why: r.counted ? null : REASON[r.excludedFor[0] ?? 'NO_PRICE'][0], href: `/w/example/trades/${r.signature}`,
    }
  }
  const trades = (r: Report) => r.rows.filter((x) => !x.stablecoin)
  const report = run([])
  const worked = trades(report).filter((r) => r.counted).at(-1)
  const missing = trades(report).find((r) => r.issues.includes('UNKNOWN_BASIS_INBOUND'))
  if (!worked || !missing) return null // no exchange rates to hand, so no figures
  const paid = '150'
  const fixed = run([{ id: 'x', key: missing.lots[0]!.lotId, date: '2026-03-10', amount: amount(missing.raw, decimals(missing.mint)), paid, currency: 'USD' }])
  return {
    gains: ngn(report.ngn.gains, 0), losses: ngn(report.ngn.losses, 0), net: ngn(report.ngn.net, 0), netLoss: report.ngn.net.isNeg(), counted: report.coverage.counted, total: report.coverage.disposals,
    rows: trades(report).map(show).reverse(), worked: show(worked),
    gap: { before: show(missing), paid: `$${paid}`, after: show(trades(fixed).find((r) => r.id === missing.id)!), counted: fixed.coverage.counted },
  }
}
