import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import type { Classified } from '../src/engine/classify.ts'
import { toEvents, type TxFact } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { buildReport } from '../src/engine/report.ts'
import { mergeFacts } from '../src/engine/merge.ts'
import { SOL } from '../src/engine/types.ts'
import { toLots } from '../src/lib/entered.ts'

// Labelled fixtures. One person, two wallets.
const A = 'TOKEN_A', B = 'TOKEN_B'
const fact = (signature: string, slot: number, what: Classified): TxFact => ({ signature, slot, time: slot, accounts: [], decimals: {}, what })
const buy = fact('buy', 1, { kind: 'swap', venue: 'x', solCost: 0n, out: { mint: 'USDC', raw: 10n }, in: { mint: A, raw: 10n } })
const sent = fact('move', 2, { kind: 'transfer_out', asset: { mint: A, raw: 10n }, fee: 5000n })
const got = fact('move', 2, { kind: 'transfer_in', asset: { mint: A, raw: 10n }, fee: 0n })
const sell = fact('sell', 3, { kind: 'swap', venue: 'x', solCost: 0n, out: { mint: A, raw: 10n }, in: { mint: 'USDC', raw: 10n } })
const ledger = (f: TxFact[]) => buildLedger(toEvents(f, (s) => ({ ok: true, usd: new Decimal(s.signature === 'buy' ? 100 : 150), source: '', observedAt: 0, granularity: '' })), new Set(['USDC']))
const sale = (f: TxFact[]) => ledger(f).disposals.find((d) => d.signature === 'sell')!

describe('several wallets', () => {
  it('a cost follows tokens moved to another of your wallets', () => {
    expect(sale([got, sell]).resultUsd).toBeNull() // alone, the second wallet can't know
    expect(sale(mergeFacts([[got, sell], [buy, sent]])).resultUsd!.toString()).toBe('50')
  })
  it('the move itself costs only its fee, and asks nothing', () => {
    const m = mergeFacts([[buy, sent], [got, sell]])
    expect(m.find((f) => f.signature === 'move')!.what).toEqual({ kind: 'fee', lamports: 5000n })
    expect(ledger(m).reviews).toEqual([])
  })
  it('what went to a stranger in the same transaction still counts as sent', () => {
    const m = mergeFacts([[sent], [fact('move', 2, { kind: 'transfer_in', asset: { mint: A, raw: 6n }, fee: 0n })]])
    expect(m[0]!.what).toMatchObject({ kind: 'transfer_out', asset: { mint: A, raw: 4n } })
  })
  it('SOL moved between wallets nets to the fee', () => {
    const m = mergeFacts([[fact('m', 1, { kind: 'transfer_out', asset: { mint: SOL, raw: 10n ** 9n }, fee: 5000n })], [fact('m', 1, { kind: 'transfer_in', asset: { mint: SOL, raw: 10n ** 9n }, fee: 0n })]])
    expect(m[0]!.what).toEqual({ kind: 'fee', lamports: 5000n })
  })
  it('anything stranger is left for review', () => {
    const m = mergeFacts([[fact('m', 1, { kind: 'transfer_out', asset: { mint: A, raw: 5n }, fee: 0n })], [fact('m', 1, { kind: 'transfer_in', asset: { mint: B, raw: 5n }, fee: 0n })]])
    expect(m[0]!.what.kind).toBe('review')
  })
  it('order of adding wallets does not matter', () => {
    expect(sale(mergeFacts([[buy, sent], [got, sell]])).resultUsd!.toString()).toBe(sale(mergeFacts([[got, sell], [buy, sent]])).resultUsd!.toString())
  })
})

it('an estimate stays marked as one all the way to the sale', () => {
  const entered = toLots([{ id: '1', key: `move:${A}`, date: '1970-01-01', amount: '10', paid: '40', currency: 'USD', basis: 'market' }], new Map(), () => 0, 0)
  const l = buildLedger(toEvents([got, sell], () => ({ ok: true, usd: new Decimal(150), source: '', observedAt: 0, granularity: '' }), entered), new Set(['USDC']))
  expect(l.disposals[0]!.lots[0]!.basis).toBe('market')
  expect(l.disposals[0]!.resultUsd!.toString()).toBe('110')
})

it('an estimate that turns a loss into a gain is counted apart from what is confirmed', () => {
  const t = Date.UTC(2026, 5, 10) / 1000
  const at = (f: TxFact): TxFact => ({ ...f, time: t })
  const price = () => ({ ok: true as const, usd: new Decimal(100), source: '', observedAt: 0, granularity: '' })
  const other = at(fact('loss', 1, { kind: 'swap', venue: 'x', solCost: 0n, out: { mint: B, raw: 10n }, in: { mint: 'USDC', raw: 10n } }))
  const bought = at(fact('bought', 0, { kind: 'transfer_in', asset: { mint: B, raw: 10n }, fee: 0n }))
  const cost = (key: string, paid: string, basis?: 'market') => ({ id: key, key, date: '2026-06-10', amount: '10', paid, currency: 'USD' as const, basis })
  const entered = toLots([cost(`bought:${B}`, '130'), cost(`move:${A}`, '20', 'market')], new Map(), () => 0, t)
  const l = buildLedger(toEvents([bought, other, at(got), at(sell)], price, entered), new Set(['USDC']))
  const r = buildReport(l, new Map([['2026-06-10', { rate: new Decimal(1000) }]]), 2026, t + 86400 * 5)
  expect(r.ngn.net.toString()).toBe('50000') // a gain, with the estimate
  expect(r.ngn.net.sub(r.estimated.net).toString()).toBe('-30000') // a loss, without it
  expect(r.coverage).toMatchObject({ counted: 2, entered: 1, estimated: 1 })
})
