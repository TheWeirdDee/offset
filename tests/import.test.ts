import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import type { TxFact } from '../src/engine/history.ts'
import { MAX_TX, runImport, tradeValue, windows, type Progress, type Source } from '../src/lib/import.ts'
import { decode, encode } from '../src/lib/json.ts'

describe('CoinGecko windows', () => {
  it('join edge to edge, never exceed 30 days, and cover the whole span', () => {
    const w = windows(1_735_000_000, 1_796_000_000)
    for (const [a, b] of w) expect(b - a).toBeLessThanOrEqual(30 * 86400)
    for (let i = 1; i < w.length; i++) expect(w[i]![1]).toBe(w[i - 1]![0])
    expect(w.at(-1)![0]).toBeLessThanOrEqual(1_735_000_000)
    expect(1_796_000_000 - w[0]![1]).toBeLessThan(60)
  })
})

describe('CoinGecko trade value', () => {
  const t = (from: string, to: string, fa: string, ta: string, usd: string) => ({ id: from + to + fa, signature: 's', time: 1, from, to, fromAmount: fa, toAmount: ta, usd, pool: 'p' })
  const D = (n: number) => new Decimal(n)
  it('counts a two-hop route once', () => {
    expect(tradeValue([t('A', 'SOL', '18', '0.04', '8.5'), t('SOL', 'B', '0.04', '9', '8.5')], { mint: 'A', amount: D(18) }, { mint: 'B', amount: D(9) })!.usd.toString()).toBe('8.5')
  })
  it('adds a split route together', () => {
    expect(tradeValue([t('A', 'B', '10', '5', '4'), t('A', 'B', '8', '4', '3')], { mint: 'A', amount: D(18) }, { mint: 'B', amount: D(9) })!.usd.toString()).toBe('7')
  })
  it('refuses a record that covers only part of the trade', () => {
    expect(tradeValue([t('A', 'B', '10', '5', '4')], { mint: 'A', amount: D(18) }, { mint: 'B', amount: D(9) })).toBeNull()
  })
})

it('bigint survives JSON', () => expect(decode(encode({ a: [2n ** 70n], b: 1 }))).toEqual({ a: [2n ** 70n], b: 1 }))

describe('reading a busy wallet', () => {
  const name = (i: number) => `sig${i}`
  const fact = (signature: string): TxFact => ({ signature, slot: 1e6 - Number(signature.slice(3)), time: 1_790_000_000, accounts: [], decimals: {}, what: { kind: 'ignore' } })
  /** A wallet of n transactions, newest first, on a network that does what it is told. */
  const wallet = (n: number, o: Partial<Source> = {}): Source & { asked: string[][] } => {
    const asked: string[][] = []
    return {
      asked,
      signatures: async (_a, before) => { const from = before ? Number(before.slice(3)) + 1 : 0; return Array.from({ length: Math.min(1000, n - from) }, (_, i) => ({ signature: name(from + i), slot: 1e6 - from - i, time: 1_790_000_000 })) },
      walletPage: async () => ({ signatures: [], trades: [], tokens: {}, next: null }) as never,
      facts: async (_a, list) => { asked.push(list); return { facts: list.map(fact), missing: [] } },
      prices: async () => [],
      ...o,
    }
  }
  const go = (s: Source, prior?: Parameters<typeof runImport>[4], onRead?: (f: TxFact[]) => void, log: Progress[] = []) => runImport('W', s, 1_796_000_000, (p) => log.push(p), prior, onRead)

  it('says so when there is more than it reads', async () => {
    const r = await go(wallet(MAX_TX + 500))
    expect(r.truncated).toBe(true)
    expect(r.facts).toHaveLength(MAX_TX)
  })
  it('carries on from where it stopped, without asking again', async () => {
    const src = wallet(100)
    await go(src, { facts: Array.from({ length: 60 }, (_, i) => fact(name(i))), valuations: {} })
    expect(new Set(src.asked.flat()).size).toBe(40)
    expect(src.asked.flat()).not.toContain('sig0')
  })
  it('keeps what it read when the connection drops for good', async () => {
    let calls = 0, kept: TxFact[] = []
    const src = wallet(100, { facts: async (_a, list) => { if (++calls > 3) throw new Error('gone'); return { facts: list.map(fact), missing: [] } } })
    const r = await go(src, undefined, (f) => (kept = f))
    expect(kept).toHaveLength(30)
    expect(r.unread).toBe(70) // counted, never hidden
  })
  it('asks again for a batch that failed once', async () => {
    let calls = 0
    const r = await go(wallet(100, { facts: async (_a, list) => { if (++calls === 2) throw new Error('busy'); return { facts: list.map(fact), missing: [] } } }))
    expect(r.unread).toBe(0)
    expect(r.facts).toHaveLength(100)
  })
  it('counts a transaction once when two CoinGecko windows both return it', async () => {
    const r = await go(wallet(5, { walletPage: async () => ({ signatures: [{ signature: 'sig3', mint: 'M' }], trades: [], tokens: {}, next: null }) as never }))
    expect(r.facts).toHaveLength(5)
  })
  it('never asks Solana more than two batches at once', async () => {
    let open = 0, most = 0
    await go(wallet(200, { facts: async (_a, list) => { most = Math.max(most, ++open); await new Promise((f) => setTimeout(f, 1)); open--; return { facts: list.map(fact), missing: [] } } }))
    expect(most).toBeLessThanOrEqual(2)
  })
  it('says CoinGecko failed instead of passing the result off as whole', async () => {
    const r = await go(wallet(5, { walletPage: async () => { throw new Error('CoinGecko is busy') } }))
    expect(r.coingecko).toBe('CoinGecko is busy')
    expect(r.facts).toHaveLength(5)
  })
})
