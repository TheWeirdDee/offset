import { describe, expect, it, vi, afterEach } from 'vitest'
import { Decimal } from 'decimal.js'
import { getBase58Encoder } from '@solana/kit'
import { mergeFacts } from '../src/engine/merge.ts'
import { toEvents, type TxFact } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { checkOutcome, type RawAccount } from '../src/server/guard.ts'
import { checkEntry } from '../src/lib/entered.ts'
import { restore, validateBackup } from '../src/lib/backup.ts'
import { sample } from '../src/lib/sample.ts'
import { getJson, withinBudget } from '../src/server/upstream.ts'

const ME = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const OTHER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const fact = (signature: string, slot: number, dollars: bigint, buy = true): TxFact => ({ signature, slot, time: 1770000000 + slot, accounts: [], decimals: {}, what: { kind: 'swap', venue: 'fixture', solCost: 0n, out: { mint: buy ? USDC : MINT, raw: buy ? dollars : 1n }, in: { mint: buy ? MINT : USDC, raw: buy ? 1n : dollars } } })
it('never treats same-slot cross-wallet FIFO order as confirmed, regardless of primary wallet', () => {
  const a = [fact('a', 1, 100n), fact('sale', 2, 300n, false)], b = [fact('b', 1, 200n)]
  const result = (lists: TxFact[][]) => buildLedger(toEvents(mergeFacts(lists), s => ({ ok: true, usd: new Decimal(s.signature === 'a' ? 100 : s.signature === 'b' ? 200 : 300), source: 'fixture', observedAt: s.time, granularity: 'exact' })), new Set([USDC])).disposals.find(d => d.signature === 'sale')!
  for (const lists of [[a, b], [b, a]]) { const row = result(lists); expect(row.resultUsd).toBeNull(); expect(row.issues).toContain('ORDER_UNCERTAIN'); expect(row.orderUncertain).toBe(true) }
})
const tok = (mint: string, amount: bigint, delegate: string | null = null, allowance = 0n, closer: string | null = null): RawAccount => {
  const d = Buffer.alloc(165), enc = getBase58Encoder()
  d.set(enc.encode(mint)); d.set(enc.encode(ME), 32); d.writeBigUInt64LE(amount, 64)
  if (delegate) { d.writeUInt32LE(1, 72); d.set(enc.encode(delegate), 76) }
  d.writeBigUInt64LE(allowance, 121)
  if (closer) { d.writeUInt32LE(1, 129); d.set(enc.encode(closer), 133) }
  return { lamports: 2039280, owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', data: [d.toString('base64'), 'base64'] }
}
const sol = (): RawAccount => ({ lamports: 1000000, owner: '11111111111111111111111111111111', data: ['', 'base64'] })
describe('existing token account privileges', () => {
  const pre = [sol(), tok(MINT, 1n), tok(USDC, 0n), tok(MINT, 10n, ME, 3n, ME)]
  const test = (last: RawAccount) => checkOutcome({ wallet: ME, mint: MINT, raw: 1n, minOut: 100n, keys: [ME, 'sold', 'received', 'unrelated'], before: pre, after: [sol(), tok(MINT, 0n), tok(USDC, 100n), last] })
  it('refuses replacement of an existing delegate', () => expect(test(tok(MINT, 10n, OTHER, 3n, ME))).not.toBeNull())
  it('refuses increased delegated allowance', () => expect(test(tok(MINT, 10n, ME, 4n, ME))).not.toBeNull())
  it('refuses replacement of an existing close authority', () => expect(test(tok(MINT, 10n, ME, 3n, OTHER))).not.toBeNull())
  it('permits unchanged rights', () => expect(test(tok(MINT, 10n, ME, 3n, ME))).toBeNull())
  it('fails closed for unchecked Token-2022 extensions', () => {
    const last = tok(MINT, 10n, ME, 3n, ME)!
    last.owner = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
    last.data = [Buffer.concat([Buffer.from(last.data[0]!, 'base64'), Buffer.alloc(8)]).toString('base64'), 'base64']
    expect(test(last)).not.toBeNull()
  })
})
const entry = { id: 'id', key: 's:T', date: '2026-01-01', amount: '1', paid: '10', currency: 'USD' as const }
const copy = (e = entry) => JSON.stringify({ offset: 1, address: 'example', entries: [e], answers: {}, linked: [] })
it.each(['2026-02-30', '2026-02-29', '2026-04-31'])('rejects impossible calendar date %s', date => {
  expect(checkEntry({ ...entry, date }, { time: 1790000000, left: new Decimal(10), decimals: 6, symbol: 'T' }).ok).toBe(false)
  expect(() => restore(copy({ ...entry, date }), 'example')).toThrow()
})
it('rejects impossible backup times, zero amounts and duplicate entries', () => {
  expect(() => restore(copy({ ...entry, time: '99:99' } as typeof entry), 'example')).toThrow()
  expect(() => restore(copy({ ...entry, amount: '0' }), 'example')).toThrow()
  const b = JSON.parse(copy()); b.entries.push(b.entries[0]); expect(() => restore(JSON.stringify(b), 'example')).toThrow()
})
it('round-trips long exchange-generated record identifiers and price provenance', () => {
  const record = { ...entry, id: `file:${'purchase:'.repeat(40)}`, source: 'CoinGecko source observation; '.repeat(10) }
  expect(restore(copy(record), 'example').entries[0]).toMatchObject(record)
})
it('rejects a saved purchase for a nonexistent deposit before mutation', () => {
  const b = restore(copy(), 'example'); expect(() => validateBackup(b, sample(1796970000))).toThrow(/does not match/)
})
describe('request deadlines', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('does not wait through a retry that exceeds the request budget', async () => {
    const fetcher = vi.fn(async () => new Response('{}', { status: 429, headers: { 'retry-after': '11' } }))
    vi.stubGlobal('fetch', fetcher)
    await expect(withinBudget(() => getJson('https://fixture.invalid', {}, 'Fixture'), 500)).rejects.toThrow(/too long/)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
