import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { tradeValue, windows } from '../src/lib/import.ts'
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
