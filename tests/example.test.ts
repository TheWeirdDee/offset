import { describe, expect, it } from 'vitest'
import { toEvents } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { buildReport } from '../src/engine/report.ts'
import { parseCbn } from '../src/engine/fx.ts'
import { facts } from '../src/lib/export.ts'
import { revive } from '../src/lib/import.ts'
import { sample } from '../src/lib/sample.ts'
import { STABLECOINS } from '../src/lib/tokens.ts'
import type { Answer } from '../src/engine/types.ts'

const NOW = Date.UTC(2026, 11, 10) / 1000
const run = (answers: Record<string, Answer> = {}, rates: object[] = [{ ratedate: 'January-14-2026', weightedAvgRate: '1,400.00' }]) => {
  const d = sample(NOW)
  return buildReport(buildLedger(toEvents(d.facts, (s) => revive(d.valuations[s.signature]), {}, answers), STABLECOINS), parseCbn(rates), 2026, NOW)
}
const line = (r: ReturnType<typeof run>, k: string) => Object.fromEntries(facts(r, sample(NOW), NOW))[k]

describe('the example', () => {
  it('says it is made up in both downloads', () => expect(line(run(), 'Wallet')).toContain('EXAMPLE'))
  it('has one sale for each thing a newcomer needs to see', () => {
    const r = run()
    const of = (s: string) => r.rows.find((x) => x.signature === s)!
    expect(r.dollars.gains.gt(0) && r.dollars.losses.lt(0)).toBe(true)
    expect(r.rows.some((x) => x.issues.includes('UNKNOWN_BASIS_INBOUND'))).toBe(true)
    const doubted = r.rows.find((x) => x.issues.includes('EARLIER_UNRESOLVED'))!
    expect(run({ [doubted.lots[0]!.doubts![0]!]: 'own' }).rows.find((x) => x.signature === doubted.signature)!.resultUsd).not.toBeNull()
    expect(of(doubted.signature).resultUsd).toBeNull()
  })
  it('reads a rate with a comma in it', () => expect(run().coverage.counted).toBe(1))
  it('never totals to zero naira when nothing could be counted', () => {
    const r = run({}, [{ ratedate: 'January-02-2026', weightedAvgRate: '1400' }])
    expect(r.coverage.counted).toBe(0)
    expect(line(r, 'Supported net result (NGN)')).toBe('Not known')
  })
})
