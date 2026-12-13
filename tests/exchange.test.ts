import { describe, expect, it } from 'vitest'
import { Decimal } from 'decimal.js'
import { match, readTrades, rows, type Gap } from '../src/lib/exchange.ts'
const header = 'Date,Token,Amount bought,Total paid,Currency\n'
const gap = (key = 'deposit:mint', left = '10'): Gap => ({ key, mint: 'mint', symbol: 'SOL', decimals: 9, time: Date.parse('2026-04-01T12:00:00Z') / 1000, left: new Decimal(left) })
describe('exchange acquisition records', () => {
  it('reads the template and prorates costs to the deposit', () => {
    const read = readTrades(header + '2026-03-01,SOL,20,1000,USD', 0)
    const result = match(read.trades, [gap()], [])
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({ amount: '10', paid: '500', currency: 'USD', date: '2026-03-01', source: 'exchange file' })
  })
  it.each(['2026-02-30', '2026-03-01 99:99', '2026-03-01 23:61', '2026-02-30T12:00:00+01:00', '2026-03-01junk'])('rejects impossible or malformed dates: %s', date => {
    expect(readTrades(header + `${date},SOL,10,100,USD`, 0).trades).toHaveLength(0)
  })
  it('does not convert negative quantities into purchases', () => expect(readTrades(header + '2026-03-01,SOL,-10,100,USD', 0).trades).toHaveLength(0))
  it('does not guess unsupported quote currency', () => expect(readTrades(header + '2026-03-01,SOL,10,100,EUR', 0).trades).toHaveLength(0))
  it('does not merge same-valued records in different currencies', () => {
    const t = readTrades(header + '2026-03-01,SOL,10,100,USD\n2026-03-01,SOL,10,100,NGN', 0).trades
    expect(t[0]!.id).not.toBe(t[1]!.id)
  })
  it('skips a symbol used by multiple wallet mints', () => {
    const t = readTrades(header + '2026-03-01,SOL,10,100,USD', 0).trades
    expect(match(t, [gap(), { ...gap('other:mint2'), mint: 'mint2' }], []).unclear).toEqual(['SOL'])
  })
  it('never uses a purchase after a deposit', () => expect(match(readTrades(header + '2026-05-01,SOL,10,100,USD', 0).trades, [gap()], []).entries).toHaveLength(0))
  it('replaying the same file never duplicates a matched purchase', () => {
    const t = readTrades(header + '2026-03-01,SOL,20,100,USD', 0).trades
    const first = match(t, [gap()], []).entries
    expect(match(t, [gap('deposit:mint', '0')], first).entries).toHaveLength(0)
  })
  it('replays withdrawals and exchange sales without consuming costs twice', () => {
    const t = readTrades('Date,Token,Amount,Total,Currency,Side\n2026-03-01,SOL,30,300,USD,buy\n2026-03-20,SOL,10,100,USD,sell', 0).trades
    const firstGap = { ...gap('first:mint'), time: Date.parse('2026-03-10T12:00:00Z') / 1000 }
    const first = match(t, [firstGap], []).entries
    const next = match(t, [{ ...firstGap, left: new Decimal(0) }, gap('second:mint')], first)
    expect(next.entries).toHaveLength(1)
    expect(next.entries[0]!.amount).toBe('10')
  })
  it('refuses incomplete quoted fields', () => expect(() => rows('Date,Token\n"unfinished,SOL')).toThrow())
  it('bounds large files before matching or applying records', () => expect(() => readTrades(header + '2026-03-01,SOL,1,1,USD\n'.repeat(10001), 0)).toThrow(/10,000/))
  it('reads quoted separators', () => expect(rows('Token,Cost\nSOL,"1,000"')[1]).toEqual(['SOL', '1,000']))
})
