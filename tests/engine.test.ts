import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { buildLedger } from '../src/engine/ledger.ts'
import { assertReport, buildReport } from '../src/engine/report.ts'
import { fxFor, lagosDate, parseCbn } from '../src/engine/fx.ts'
import type { LedgerEvent, Valuation } from '../src/engine/types.ts'

// Labelled fixtures. None of this is real trading history.
const USDC = 'USDC', A = 'TOKEN_A', B = 'TOKEN_B'
const stable = new Set([USDC])
const at = (iso: string) => Date.parse(iso) / 1000
const usd = (n: string | number): Valuation => ({ ok: true, usd: new Decimal(n), source: 'fixture', observedAt: 0, granularity: 'fixture' })
const noPrice: Valuation = { ok: false, reason: 'NO_PRICE', detail: 'fixture' }
let slot = 0
const base = (when: string) => ({ signature: `s${++slot}`, slot, order: 0, time: at(when) })
const buy = (when: string, mint: string, raw: bigint, cost: number): LedgerEvent => ({ ...base(when), kind: 'swap', out: { mint: USDC, raw: BigInt(Math.round(cost * 1e6)) }, in: { mint, raw }, valuation: usd(cost) })
const sell = (when: string, mint: string, raw: bigint, got: number | null): LedgerEvent => ({ ...base(when), kind: 'swap', out: { mint, raw }, in: { mint: USDC, raw: 1n }, valuation: got === null ? noPrice : usd(got) })
const NOW = at('2026-12-31T12:00:00Z')
const fxTable = parseCbn([
  { ratedate: 'March-02-2026', weightedAvgRate: '1500.0000' }, // Monday
  { ratedate: 'March-03-2026', weightedAvgRate: '1600.0000' },
  { ratedate: 'June-01-2026', weightedAvgRate: '1000.0000' },
])
const MAR2 = '2026-03-02T12:00:00Z', MAR3 = '2026-03-03T12:00:00Z', JUN1 = '2026-06-01T12:00:00Z', SAT = '2026-03-07T12:00:00Z'
const run = (events: LedgerEvent[], year = 2026) => assertReport(buildReport(buildLedger(events, stable), fxTable, year, NOW))
const trades = (events: LedgerEvent[]) => run(events).rows.filter((r) => !r.stablecoin)

describe('USD first, then naira at the disposal date', () => {
  it('matches NRS illustration 3: gain $1,000 at 1,600 is ₦1,600,000, new lot costs $4,000', () => {
    const events: LedgerEvent[] = [
      buy('2025-01-10T12:00:00Z', A, 2n, 3000),
      { ...base(MAR3), kind: 'swap', out: { mint: A, raw: 2n }, in: { mint: B, raw: 10n }, valuation: usd(4000) },
    ]
    const r = run(events)
    expect(r.ngn.net.toString()).toBe('1600000')
    expect(buildLedger(events, stable).lots.get(B)![0]!.costUsd!.toString()).toBe('4000')
  })
  it('a dollar loss stays a loss even when naira fell enough to look like a gain', () => {
    // Bought at $100 when a dollar was 1,000: 100,000. Sold at $90 at 1,500: 135,000.
    // Naira first would report +35,000. USD first is -$10 x 1,500 = -15,000.
    const r = run([buy('2025-01-10T12:00:00Z', A, 10n, 100), sell(MAR2, A, 10n, 90)])
    expect(r.ngn.net.toString()).toBe('-15000')
    expect(r.usd.net.toString()).toBe('-10')
  })
})

describe('FIFO', () => {
  it('uses the oldest lots first, across a partial sale', () => {
    const [row] = trades([buy('2025-05-01T12:00:00Z', A, 100n, 100), buy('2026-01-05T12:00:00Z', A, 100n, 300), sell(MAR2, A, 150n, 600)])
    expect(row!.costUsd!.toString()).toBe('250')
    expect(row!.resultUsd!.toString()).toBe('350')
    expect(row!.lots.map((l) => l.raw)).toEqual([100n, 50n])
  })
  it('never loses cost to rounding when a lot is sold in thirds', () => {
    const rows = trades([buy(MAR2, A, 3n, 10), sell(MAR2, A, 1n, 1), sell(MAR2, A, 1n, 1), sell(MAR2, A, 1n, 1)])
    expect(rows.reduce((s, r) => s.add(r.costUsd!), new Decimal(0)).toString()).toBe('10')
  })
  it('keeps quantities exact beyond 2^53', () => {
    const big = 2n ** 63n + 1n
    const ledger = buildLedger([buy(MAR2, A, big, 10), sell(MAR2, A, big - 1n, 10)], stable)
    expect(ledger.lots.get(A)![0]!.raw).toBe(1n)
  })
})

describe('what is not known is never guessed', () => {
  it('an inbound transfer has no cost and the sale is left out', () => {
    const r = run([{ ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 10n } }, sell(MAR2, A, 10n, 50)])
    expect(r.coverage).toMatchObject({ disposals: 1, counted: 0, reasons: { UNKNOWN_BASIS_INBOUND: 1 } })
    expect(r.ngn.net.toString()).toBe('0')
  })
  it('a sale touching known and unknown lots is left out whole', () => {
    const [row] = trades([buy(MAR2, A, 5n, 10), { ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 5n } }, sell(MAR2, A, 10n, 50)])
    expect(row!.resultUsd).toBeNull()
  })
  it('an inbound transfer behind a fully known lot does not affect that lot', () => {
    const [row] = trades([buy(MAR2, A, 5n, 10), { ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 5n } }, sell(MAR2, A, 5n, 50)])
    expect(row!.resultUsd!.toString()).toBe('40')
  })
  it('a transfer out casts doubt on the lots left, but not on ones bought after they are gone', () => {
    const rows = trades([
      buy(MAR2, A, 10n, 10), { ...base(MAR2), kind: 'transfer_out', asset: { mint: A, raw: 4n } },
      sell(MAR2, A, 6n, 50), buy(MAR2, A, 10n, 20), sell(MAR2, A, 10n, 50),
    ])
    expect(rows[0]!.issues).toEqual(['EARLIER_UNRESOLVED'])
    expect(rows[1]!.resultUsd!.toString()).toBe('30')
  })
  it('selling more than the history explains is left out', () => {
    expect(trades([buy(MAR2, A, 5n, 10), sell(MAR2, A, 6n, 50)])[0]!.issues).toEqual(['MISSING_OPENING_LOTS'])
  })
  it('tokens held before the first retrieved transaction go to the front of the queue', () => {
    const e = base(MAR2)
    const rows = trades([{ ...e, kind: 'swap', out: { mint: A, raw: 5n }, in: { mint: USDC, raw: 1n }, valuation: usd(50) }, { ...e, kind: 'gap', mint: A, delta: 5n, opening: true }])
    expect(rows[0]!.issues).toEqual(['MISSING_OPENING_LOTS'])
  })
  it('a missing price leaves out the sale and everything bought with it', () => {
    const rows = trades([
      buy(MAR2, A, 10n, 10),
      { ...base(MAR2), kind: 'swap', out: { mint: A, raw: 10n }, in: { mint: B, raw: 10n }, valuation: noPrice },
      sell(MAR2, B, 10n, 50),
    ])
    expect(rows.map((r) => r.issues)).toEqual([['NO_PRICE'], ['NO_PRICE']])
  })
  it('unknown cost on the way out does not spoil the token bought with it (9.3.2)', () => {
    const rows = trades([
      { ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 10n } },
      { ...base(MAR2), kind: 'swap', out: { mint: A, raw: 10n }, in: { mint: B, raw: 10n }, valuation: usd(20) },
      sell(MAR2, B, 10n, 50),
    ])
    expect(rows[0]!.resultUsd).toBeNull()
    expect(rows[1]!.resultUsd!.toString()).toBe('30')
  })
  it('an unsupported transaction casts doubt on the token it touched only', () => {
    const rows = trades([
      buy(MAR2, A, 10n, 10), buy(MAR2, B, 10n, 10),
      { ...base(MAR2), kind: 'review', deltas: [{ mint: A, delta: -1n }], detail: 'fixture' },
      sell(MAR2, A, 9n, 50), sell(MAR2, B, 10n, 50),
    ])
    expect(rows[0]!.issues).toEqual(['EARLIER_UNRESOLVED'])
    expect(rows[1]!.resultUsd!.toString()).toBe('40')
  })
})

describe('costs the user types in', () => {
  const D = (n: number) => new Decimal(n)
  const received = (entered: { raw: bigint; acquiredAt: number; costUsd: Decimal | null }[]): LedgerEvent => ({ ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 10n }, entered })
  const old = at('2024-05-01T12:00:00Z')
  it('full cover makes the sale count, dated when bought rather than when transferred', () => {
    const [row] = trades([received([{ raw: 10n, acquiredAt: old, costUsd: D(20) }]), sell(MAR3, A, 10n, 50)])
    expect(row!.resultUsd!.toString()).toBe('30')
    expect(row!.lots[0]).toMatchObject({ basis: 'entered', acquiredAt: old })
  })
  it('part cover shows exactly how much is unresolved and is not counted', () => {
    const r = run([received([{ raw: 6n, acquiredAt: old, costUsd: D(20) }]), sell(MAR3, A, 9n, 50)])
    expect(r.rows.find((x) => !x.stablecoin)!.unresolvedRaw).toBe(3n)
    expect(r.coverage.counted).toBe(0)
  })
  it('a sale the entered lots cover counts, flagged because the rest might be older', () => {
    const r = run([received([{ raw: 6n, acquiredAt: old, costUsd: D(20) }]), sell(MAR3, A, 6n, 50)])
    expect(r.coverage).toMatchObject({ counted: 1, orderUncertain: 1, entered: 1 })
  })
  it('an older typed-in lot is sold before a newer swap', () => {
    const [row] = trades([buy('2025-06-01T12:00:00Z', A, 5n, 100), received([{ raw: 10n, acquiredAt: old, costUsd: D(20) }]), sell(MAR3, A, 10n, 50)])
    expect(row!.costUsd!.toString()).toBe('20')
  })
  it('a naira cost with no official rate stays unresolved', () => {
    expect(trades([received([{ raw: 10n, acquiredAt: at(SAT), costUsd: null }]), sell(MAR3, A, 10n, 50)])[0]!.issues).toEqual(['ENTERED_FX'])
  })
  it('cannot claim more than was received', () => {
    const l = buildLedger([received([{ raw: 99n, acquiredAt: old, costUsd: D(99) }])], stable).lots.get(A)!
    expect(l.reduce((n, x) => n + x.raw, 0n)).toBe(10n)
    expect(l[0]!.costUsd!.toString()).toBe('10')
  })
})

describe('reporting', () => {
  it('a missing rate can never become zero naira', () => {
    const r = run([buy(MAR2, A, 10n, 10), sell(SAT, A, 10n, 50)])
    expect(r.coverage.awaitingFx).toBe(1)
    const row = r.rows.find((x) => !x.stablecoin)!
    expect(() => assertReport({ ...r, rows: [{ ...row, resultNgn: new Decimal(0) }] })).toThrow(/without a rate/)
  })
  it('a weekend sale keeps its dollar result but has no naira and is not counted', () => {
    const r = run([buy(MAR2, A, 10n, 10), sell(SAT, A, 10n, 50)])
    const row = r.rows.find((x) => !x.stablecoin)!
    expect(row.resultUsd!.toString()).toBe('40')
    expect(row.resultNgn).toBeNull()
    expect(r.coverage.reasons).toEqual({ FX_NOT_PUBLISHED: 1 })
  })
  it('uses the Lagos date at the year boundary', () => {
    expect(lagosDate(at('2025-12-31T22:59:59Z'))).toBe('2025-12-31')
    expect(lagosDate(at('2025-12-31T23:00:00Z'))).toBe('2026-01-01')
    const r = run([buy('2025-01-01T12:00:00Z', A, 10n, 10), sell('2025-12-31T22:59:59Z', A, 5n, 50), sell('2025-12-31T23:00:00Z', A, 5n, 50)])
    expect(r.coverage.disposals).toBe(1)
  })
  it("does not use today's rate before the day ends", () => {
    expect(fxFor(fxTable, at(JUN1), at(JUN1))).toMatchObject({ ok: false, reason: 'FX_NOT_FINAL' })
  })
  it('refuses a date where CBN lists two different rates, and accepts a plain repeat', () => {
    const t = parseCbn([{ ratedate: 'March-02-2026', weightedAvgRate: '1500' }, { ratedate: 'March-02-2026', weightedAvgRate: '1501' }, { ratedate: 'March-03-2026', weightedAvgRate: '1600' }, { ratedate: 'March-03-2026', weightedAvgRate: '1600.0' }])
    expect(fxFor(t, at(MAR2), NOW)).toMatchObject({ reason: 'FX_CONFLICT' })
    expect(fxFor(t, at(MAR3), NOW)).toMatchObject({ ok: true })
  })
  it('importing the same transactions twice changes nothing', () => {
    const e = [buy(MAR2, A, 10n, 10), sell(MAR3, A, 10n, 50)]
    const once = run(e), twice = run([...e, ...e])
    expect(twice.ngn.net.toString()).toBe(once.ngn.net.toString())
    expect(twice.rows.length).toBe(once.rows.length)
  })
  it('totals equal the sum of the rounded rows', () => {
    const r = run([buy(MAR2, A, 3n, 1), sell(MAR2, A, 1n, 0.123457), sell(MAR3, A, 1n, 0.7654321)])
    const rows = r.rows.filter((x) => x.counted).reduce((s, x) => s.add(x.resultNgn!), new Decimal(0))
    expect(r.ngn.net.toString()).toBe(rows.toString())
  })
  it('spending a stablecoin is listed apart from gains and losses', () => {
    const r = run([buy(MAR2, A, 1n, 10)])
    expect(r.coverage).toMatchObject({ disposals: 0, stablecoin: 1 })
    expect(r.ngn.net.toString()).toBe('0')
  })
})

describe('what the user says about tokens that left', () => {
  const out = (raw: bigint, o: object = {}): LedgerEvent => ({ ...base(MAR2), kind: 'transfer_out', asset: { mint: A, raw }, ...o })
  it.each(['own', 'gift'] as const)('%s: uses the oldest lot and clears the doubt', (answer) => {
    const rows = trades([buy(MAR2, A, 5n, 10), buy(MAR2, A, 5n, 20), out(5n, { answer }), sell(MAR3, A, 5n, 50)])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.resultUsd!.toString()).toBe('30')
  })
  it('a payment is a sale at its value, and the rest still counts', () => {
    const rows = trades([buy(MAR2, A, 10n, 10), out(5n, { answer: 'payment', valuation: usd(40) }), sell(MAR3, A, 5n, 50)])
    expect(rows.map((r) => r.resultUsd!.toString())).toEqual(['35', '45'])
    expect(rows[0]!.received).toBeNull()
  })
  it('an unpriced payment is left out, not guessed', () => expect(trades([buy(MAR2, A, 10n, 10), out(5n, { answer: 'payment' })])[0]!.issues).toEqual(['NO_PRICE']))
  it('names the movement to ask about', () => {
    const first = buy(MAR2, A, 10n, 10), o = out(1n)
    expect(trades([first, o, sell(MAR3, A, 9n, 50)])[0]!.lots[0]!.doubts).toEqual([o.signature])
  })
  it('an explained staking move no longer blocks sales', () => {
    expect(trades([buy(MAR2, A, 10n, 10), { ...base(MAR2), kind: 'review', deltas: [{ mint: A, delta: -1n }], detail: '', answer: 'own' }, sell(MAR3, A, 9n, 50)])[0]!.resultUsd!.toString()).toBe('41')
  })
})

describe('small unknowns and missing history', () => {
  it('spam too small to matter does not sink a sale, and is still disclosed', () => {
    const [row] = trades([{ ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 10_001n } }, buy(MAR2, A, 100_000_000_000n, 100), sell(MAR3, A, 100_000_000_000n, 150)])
    expect(row!.resultUsd!.toNumber()).toBeCloseTo(50, 3)
    expect(row!.unresolvedRaw).toBe(10_001n)
  })
  it('more than 1 in 10,000 does', () => expect(trades([{ ...base(MAR2), kind: 'transfer_in', asset: { mint: A, raw: 2n } }, buy(MAR2, A, 10_000n, 100), sell(MAR3, A, 10_000n, 150)])[0]!.resultUsd).toBeNull())
  it.each<[string, object]>([['a gap', { kind: 'gap', mint: A, delta: 5n, opening: false }], ['an unsupported arrival', { kind: 'review', deltas: [{ mint: A, delta: 5n }], detail: '' }]])('%s flags the sales it could change', (_, e) => {
    expect(run([buy(MAR2, A, 10n, 10), { ...base(MAR2), ...e } as LedgerEvent, sell(MAR3, A, 5n, 50)]).coverage).toMatchObject({ counted: 1, orderUncertain: 1 })
  })
})
