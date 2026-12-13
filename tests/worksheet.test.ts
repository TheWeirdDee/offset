import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { buildLedger } from '../src/engine/ledger.ts'
import { buildReport } from '../src/engine/report.ts'
import { parseCbn } from '../src/engine/fx.ts'
import type { LedgerEvent, Valuation } from '../src/engine/types.ts'
import { csv, pdf, sheet, income } from '../src/lib/export.ts'
import { checkEntry, toLots, type Entry } from '../src/lib/entered.ts'
import { plan } from '../src/lib/plan.ts'
import type { Imported } from '../src/lib/import.ts'

// Labelled fixtures. None of this is real trading history.
const at = (iso: string) => Date.parse(iso) / 1000
const usd = (n: number): Valuation => ({ ok: true, usd: new Decimal(n), source: 'fixture', observedAt: 0, granularity: 'fixture' })
const NOW = at('2026-12-31T12:00:00Z')
const fx = parseCbn([
  { ratedate: 'March-02-2026', weightedAvgRate: '1500.0000' },
  { ratedate: 'March-03-2026', weightedAvgRate: '1600.0000' },
])
let n = 0
const base = (when: string, signature = `s${++n}`) => ({ signature, slot: ++n, order: 0, time: at(when) })
const buy = (when: string, raw: bigint, cost: number): LedgerEvent => ({ ...base(when), kind: 'swap', out: { mint: 'USDC', raw: 1n }, in: { mint: 'A', raw }, valuation: usd(cost) })
const sell = (when: string, raw: bigint, got: number): LedgerEvent => ({ ...base(when), kind: 'swap', out: { mint: 'A', raw }, in: { mint: 'USDC', raw: 1n }, valuation: usd(got) })
const data: Imported = {
  version: 2, address: 'Wallet1111', importedAt: NOW, facts: [], valuations: {}, earliest: at('2025-01-01T00:00:00Z'), truncated: false, unread: 0, fromCoinGecko: 0, drops: 0, coingecko: 'ok',
  tokens: { A: { symbol: '=HYPERLINK("x")', name: 'A', decimals: 2 }, USDC: { symbol: 'USDC', name: 'USDC', decimals: 6 } },
}
describe('reward appendix currencies', () => {
  const reward: Entry = { id: 'reward', key: 'receipt:A', date: '2026-03-02', amount: '1', paid: '150000', currency: 'NGN', basis: 'reward' }
  it('converts naira reward records to dollars rather than treating naira as dollars', () => {
    const [row] = income([reward], data, fx, 2026, NOW)
    expect(row).toMatchObject({ usd: '100.00', ngn: '150000.00' })
  })
  it('keeps a naira reward dollar value unknown when the conversion rate is absent', () => {
    expect(income([reward], data, new Map(), 2026, NOW)[0]).toMatchObject({ usd: 'Not known', ngn: 'Awaiting exchange-rate review' })
  })
})
const events = (): LedgerEvent[] => [
  buy('2025-06-02T12:00:00Z', 10000n, 100),
  sell('2026-03-02T12:00:00Z', 2500n, 15), // -10 x 1500 = -15,000
  sell('2026-03-03T12:00:00Z', 2500n, 45), // +20 x 1600 = +32,000
  sell('2026-03-07T12:00:00Z', 2500n, 5), // Saturday: a dollar loss with no rate
]
const report = (e = events()) => buildReport(buildLedger(e, new Set(['USDC'])), fx, 2026, NOW)
const parse = (s: string) => s.replace('﻿', '').split('\r\n').map((l) => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]!.replace(/""/g, '"')))

describe('worksheet', () => {
  it('prints a total equal to the rows it says are in it', () => {
    const lines = parse(csv(report(), data, NOW))
    const at = lines.findIndex((l) => l[0] === 'Sold (Lagos time)')
    const ngn = lines[at]!.indexOf('Result NGN'), counted = lines[at]!.indexOf('In naira total')
    const rows = lines.slice(at + 1, at + 4)
    const sum = rows.filter((r) => r[counted] === 'Yes').reduce((s, r) => s.add(r[ngn]!), new Decimal(0))
    expect(sum.toFixed(2)).toBe('17000.00')
    expect(lines.find((l) => l[0] === 'Supported net result (NGN)')![1]).toBe('17000.00')
  })
  it('never prints zero for a missing rate, and counts what it left out', () => {
    const [, , weekend] = sheet(report(), data)
    expect(weekend!.resultNgn).toBe('Awaiting exchange-rate review')
    expect(weekend!.rate).toBe('Awaiting exchange-rate review')
    expect(weekend!.resultUsd).toBe('-20')
    expect(weekend!.counted).toBe('No')
    const lines = parse(csv(report(), data, NOW))
    expect(lines.find((l) => l[0]!.startsWith('Left out, awaiting'))![1]).toBe('1')
  })
  it('never prints zero for an unknown cost', () => {
    const e: LedgerEvent[] = [{ ...base('2026-02-01T12:00:00Z'), kind: 'transfer_in', asset: { mint: 'A', raw: 100n } }, sell('2026-03-02T12:00:00Z', 100n, 15)]
    const [row] = sheet(report(e), data)
    expect([row!.costUsd, row!.resultUsd, row!.resultNgn]).toEqual(['Not known', 'Not known', 'Not known'])
    expect(row!.notes).toContain('Cost not known for 1 of this sale')
  })
  it('defuses formulas in token names but leaves negative numbers alone', () => {
    const lines = parse(csv(report(), data, NOW))
    const row = lines.find((l) => l[1] === `'=HYPERLINK("x")`)!
    expect(row).toBeDefined()
    expect(row[6]).toBe('-10')
  })
  it('makes a PDF even when a token name has characters the font lacks', async () => {
    const odd = { ...data, tokens: { ...data.tokens, A: { symbol: '狗🐶', name: '', decimals: 2 } } }
    expect((await PDFDocument.load(await pdf(report(), odd, NOW))).getPageCount()).toBeGreaterThan(1)
  })
  it('refuses to export when a missing rate became a number', () => {
    const r = report()
    r.rows[2]!.resultNgn = new Decimal(0)
    expect(() => csv(r, data, NOW)).toThrow()
  })
})

describe('costs entered by the user', () => {
  const dep = { time: at('2026-02-01T12:00:00Z'), left: new Decimal(10), decimals: 2, symbol: 'A' }
  const good = { date: '2025-06-02', amount: '4', paid: '1,200.50', currency: 'USD' as const }
  it('accepts a good one', () => expect(checkEntry(good, dep).ok).toBe(true))
  it.each([
    ['unknown cost as zero', { paid: '0' }, 'paid'], ['blank cost', { paid: '' }, 'paid'], ['more than arrived', { amount: '10.01' }, 'amount'],
    ['negative', { amount: '-1' }, 'amount'], ['too precise', { amount: '1.001' }, 'amount'], ['bought after it arrived', { date: '2026-02-02' }, 'date'],
    ['no date', { date: '' }, 'date'], ['exponent', { amount: '1e1' }, 'amount'],
  ])('refuses %s', (_, change, field) => expect(checkEntry({ ...good, ...change }, dep)).toMatchObject({ ok: false, field }))

  const entry = (o: Partial<Entry>): Entry => ({ id: '1', key: 'dep:A', date: '2025-06-02', amount: '0.60', paid: '6', currency: 'USD', ...o })
  it('leaves the uncovered part of a deposit unknown, and says how much', () => {
    const entered = toLots([entry({})], fx, () => 2, NOW)
    const e: LedgerEvent[] = [{ ...base('2026-02-01T12:00:00Z', 'dep'), kind: 'transfer_in', asset: { mint: 'A', raw: 100n }, entered: entered['dep:A'] }, sell('2026-03-02T12:00:00Z', 100n, 15)]
    const r = report(e)
    expect(r.coverage.counted).toBe(0)
    expect(r.rows[0]!.unresolvedRaw).toBe(40n)
  })
  it('counts a fully covered deposit, labelled as entered', () => {
    const entered = toLots([entry({}), entry({ id: '2', amount: '0.40', paid: '4' })], fx, () => 2, NOW)
    const e: LedgerEvent[] = [{ ...base('2026-02-01T12:00:00Z', 'dep'), kind: 'transfer_in', asset: { mint: 'A', raw: 100n }, entered: entered['dep:A'] }, sell('2026-03-02T12:00:00Z', 100n, 15)]
    expect(report(e).ngn.net.toString()).toBe('7500')
    expect(sheet(report(e), data)[0]!.costSource).toBe('Entered by you')
  })
  it('holds a naira cost from a day with no rate rather than converting it', () => {
    expect(toLots([entry({ date: '2026-03-07', currency: 'NGN' })], fx, () => 2, NOW)['dep:A']![0]!.costUsd).toBeNull()
    expect(toLots([entry({ date: '2026-03-02', paid: '3000', currency: 'NGN' })], fx, () => 2, NOW)['dep:A']![0]!.costUsd!.toString()).toBe('2')
  })
})

describe('plan', () => {
  const c = (mint: string, loss: number, impact = 0) => ({ mint, loss, impact })
  const picks = (t: number, all: ReturnType<typeof c>[]) => plan(t, all).picks.map((p) => p.mint).sort().join()
  it('prefers fewest sales, then least overshoot', () => {
    expect(picks(10, [c('A', 6), c('B', 5), c('C', 30), c('D', 12)])).toBe('D')
    expect(picks(13, [c('A', 6), c('B', 8), c('C', 5)])).toBe('B,C')
  })
  it('breaks a tie on the lower price impact', () => expect(picks(10, [c('A', 10, 0.05), c('B', 10, 0.01)])).toBe('B'))
  it('says when a target is out of reach', () => expect(plan(100, [c('A', 6)]).reached).toBe(false))
})
