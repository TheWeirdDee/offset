import { compileTransaction, createNoopSigner, pipe, createTransactionMessage, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, appendTransactionMessageInstructions, getBase64EncodedWireTransaction, address, AccountRole, type Blockhash, type Instruction, type Address } from '@solana/kit'
import { Decimal } from 'decimal.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildLedger, nextCost, orderInDoubt } from '../src/engine/ledger.ts'
import { buildReport } from '../src/engine/report.ts'
import type { EnteredLot, LedgerEvent } from '../src/engine/types.ts'
import { checkEntry, toLots, boughtAt } from '../src/lib/entered.ts'
import { plan } from '../src/lib/plan.ts'
import { runImport, type Source } from '../src/lib/import.ts'
import { messageOf, sameMessage } from '../src/lib/same.ts'
import { minuteClose } from '../src/server/coingecko.ts'
import { issue, redeem } from '../src/server/receipt.ts'
import type { TxFact } from '../src/engine/history.ts'

// Labelled fixtures. No real wallet, sale or price.
const ME = address('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'), THEM = address('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM')
const JUP = address('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'), LIGHTHOUSE = address('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95')
const ix = (programAddress: Address, data: number[], accounts: Address[] = [ME]): Instruction => ({ programAddress, data: new Uint8Array(data), accounts: accounts.map((a) => ({ address: a, role: a === ME ? AccountRole.WRITABLE_SIGNER : AccountRole.WRITABLE })) })
const wire = (list: Instruction[], payer: Address = ME): string => getBase64EncodedWireTransaction(compileTransaction(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayer(payer, m), (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: ME as string as Blockhash, lastValidBlockHeight: 1n }, m), (m) => appendTransactionMessageInstructions(list, m))))
const swap = ix(JUP, [1, 2, 3], [ME, THEM])
const reviewed = wire([swap])
const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))
const same = (b: string) => sameMessage(messageOf(bytes(reviewed)), messageOf(bytes(b)))

describe('what comes back from the wallet', () => {
  it('may be the same sale, signed', () => expect(same(reviewed)).toBe(true))
  it('may carry the wallet’s own assertions', () => expect(same(wire([ix(LIGHTHOUSE, [5, 0]), swap, ix(LIGHTHOUSE, [6, 0], [ME, THEM])]))).toBe(true))
  it.each([
    ['different numbers', [ix(JUP, [1, 2, 4], [ME, THEM])]], ['a different recipient', [ix(JUP, [1, 2, 3], [ME, LIGHTHOUSE])]], ['an extra transfer', [swap, ix(address('11111111111111111111111111111111'), [2, 0, 0, 0], [ME, THEM])]],
    ['a second sale', [swap, swap]], ['no sale', []], ['a Lighthouse instruction that writes', [swap, ix(LIGHTHOUSE, [0], [ME, THEM])]],
  ] as [string, Instruction[]][])('may not be %s', (_, list) => expect(same(wire(list))).toBe(false))
  it('may not be somebody else’s transaction', () => expect(same(wire([swap], THEM))).toBe(false))
  it('a wallet that returns an altered sale is refused before anything is sent', async () => {
    const { sign } = await import('../src/lib/wallet.ts')
    const altered = bytes(wire([ix(JUP, [1, 2, 4], [ME, THEM])]))
    const fake = (tx: Uint8Array) => ({ features: { 'solana:signTransaction': { signTransaction: async () => [{ signedTransaction: tx }] } } }) as never
    const account = { address: ME, chains: ['solana:mainnet'], features: ['solana:signTransaction'] } as never
    await expect(sign(fake(altered), account, reviewed)).rejects.toThrow('CHANGED')
    await expect(sign(fake(bytes(reviewed)), account, reviewed)).resolves.toMatchObject({ tx: reviewed })
  })
})

describe('the send endpoint', () => {
  const sale = { wallet: ME, mint: THEM, raw: '10', minOut: '9' }
  it('takes the sale it prepared', () => expect(redeem(issue(reviewed, sale, 1000), reviewed, 1010)).toBe(true))
  it('refuses a transaction that only lists Jupiter', () => {
    const lists = wire([ix(address('11111111111111111111111111111111'), [2, 0, 0, 0], [ME, THEM, JUP])])
    expect(redeem(issue(reviewed, sale, 1000), lists, 1010)).toBe(false)
    expect(redeem('', lists, 1010)).toBe(false)
  })
  it('refuses a late one', () => expect(redeem(issue(reviewed, sale, 1000), reviewed, 1200)).toBe(false))
  it('refuses a receipt that was edited', () => {
    const [body, tag] = issue(reviewed, sale, 1000).split('.') as [string, string]
    const edited = Buffer.from(Buffer.from(body, 'base64url').toString().replace(/"expires":\d+/, '"expires":9999999999')).toString('base64url')
    expect(redeem(`${edited}.${tag}`, reviewed, 1010)).toBe(false)
  })
})

describe('which purchase was sold', () => {
  const A = 'TOKEN', day = Date.UTC(2026, 5, 10) / 1000
  const price = (n: number) => ({ ok: true as const, usd: new Decimal(n), source: '', observedAt: 0, granularity: '' })
  const base = (n: number) => ({ signature: `s${n}`, slot: n, order: 0, time: day + n })
  const buy = (n: number, usd: number): LedgerEvent => ({ ...base(n), kind: 'swap', out: { mint: 'USDC', raw: 1n }, in: { mint: A, raw: 10n }, valuation: price(usd) })
  const sell = (n: number, raw: bigint): LedgerEvent => ({ ...base(n), kind: 'swap', out: { mint: A, raw }, in: { mint: 'USDC', raw: 1n }, valuation: price(100) })
  const got = (n: number, entered: EnteredLot[] = []): LedgerEvent => ({ ...base(n), kind: 'transfer_in', asset: { mint: A, raw: 10n }, entered })
  const typed = (o: Partial<EnteredLot> = {}): EnteredLot => ({ raw: 10n, acquiredAt: day, costUsd: new Decimal(5), ...o })
  const L = (e: LedgerEvent[]) => buildLedger(e, new Set(['USDC']))

  it('a deposit of unknown date puts a preview in doubt, even when the next lot has a cost', () => {
    const l = L([buy(1, 50), got(2)])
    expect(nextCost(l.lots.get(A)!, 10n)!.toString()).toBe('50')
    expect(orderInDoubt(l, A, 10n)).toBe(true)
  })
  it('and stops being in doubt once the deposit is explained with a time', () => expect(orderInDoubt(L([buy(1, 50), got(2, [typed()])]), A, 10n)).toBe(false))
  it('a purchase known only by its day is in doubt against another from that day', () => {
    const l = L([buy(1, 50), got(2, [typed({ dayOnly: true })]), sell(3, 10n), sell(4, 10n)])
    expect(l.disposals.filter((d) => d.mint === A).map((d) => d.orderUncertain)).toEqual([true, true])
    expect(orderInDoubt(L([buy(1, 50), got(2, [typed({ dayOnly: true })])]), A, 10n)).toBe(true)
  })
  it('but not when the sale uses both of them', () => {
    const l = L([buy(1, 50), got(2, [typed({ dayOnly: true })]), sell(3, 20n)])
    expect(l.disposals.find((d) => d.mint === A)!.orderUncertain).toBe(false)
    expect(orderInDoubt(L([buy(1, 50), got(2, [typed({ dayOnly: true })])]), A, 20n)).toBe(false)
  })
  it('nor against a purchase from another day', () => expect(orderInDoubt(L([buy(1, 50), got(2, [typed({ dayOnly: true, acquiredAt: day - 86400 * 3 })])]), A, 10n)).toBe(false))
  it('prices that disagree are counted and flagged', () => {
    const e = [buy(1, 50), { ...sell(2, 10n), valuation: { ...price(100), other: { usd: new Decimal(60), source: 'x' } } } as LedgerEvent]
    const r = buildReport(L(e), new Map([['2026-06-10', { rate: new Decimal(1000) }]]), 2026, day + 86400 * 5)
    expect(r.coverage).toMatchObject({ counted: 1, disputed: 1 })
  })
})

describe('a typed purchase time', () => {
  const deposit = { time: Date.UTC(2026, 5, 10, 12) / 1000, left: new Decimal(10), decimals: 2, symbol: 'X' }
  const f = { date: '2026-06-10', amount: '5', paid: '10', currency: 'USD' as const }
  it('is Lagos time', () => expect(boughtAt({ date: '2026-06-10', time: '13:00' })).toBe(deposit.time))
  it('can be left out', () => expect(checkEntry(f, deposit)).toMatchObject({ ok: true, entry: { time: undefined } }))
  it('cannot be after the tokens arrived', () => expect(checkEntry({ ...f, time: '13:01' }, deposit)).toMatchObject({ ok: false, field: 'time' }))
  it('settles the order within the day', () => {
    const [a] = toLots([{ id: '1', key: 's:m', ...f, time: '09:00' }], new Map(), () => 0, 0)['s:m']!
    expect(a).toMatchObject({ dayOnly: undefined })
    expect(toLots([{ id: '1', key: 's:m', ...f }], new Map(), () => 0, 0)['s:m']![0]).toMatchObject({ dayOnly: true })
  })
})

describe('the planner', () => {
  const c = (mint: string, loss: number, impact = 0) => ({ mint, loss, impact })
  it('considers every holding, not only the twelve largest', () => {
    const many = [...Array.from({ length: 12 }, (_, i) => c(`big${i}`, 100 + i)), c('small', 7)]
    expect(plan(7, many).picks.map((x) => x.mint)).toEqual(['small'])
    const thirteen = Array.from({ length: 13 }, (_, i) => c(`t${i}`, 10))
    expect(plan(130, thirteen)).toMatchObject({ reached: true, total: 130 })
  })
  it('matches trying everything', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let t = 0; t < 60; t++) {
      const all = Array.from({ length: 9 }, (_, i) => c(`${i}`, Math.round(rnd() * 100) + 1, rnd()))
      const target = rnd() * 400
      let best = [99, Infinity]
      for (let b = 1; b < 512; b++) {
        const p = all.filter((_, i) => b & (1 << i)), s = p.reduce((n, x) => n + x.loss, 0)
        if (s >= target && (p.length < best[0]! || (p.length === best[0] && s < best[1]!))) best = [p.length, s]
      }
      const got = plan(target, all)
      if (best[0] === 99) expect(got.reached).toBe(false)
      else expect([got.picks.length, got.total]).toEqual(best)
    }
  })
  it('stays quick with hundreds of holdings', () => {
    const t = Date.now()
    const p = plan(5000, Array.from({ length: 300 }, (_, i) => c(`${i}`, 50 + ((i * 37) % 101) / 7)))
    expect(p.reached).toBe(true)
    expect(Date.now() - t).toBeLessThan(2000)
  })
})

describe('candles', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  const candles = (list: number[][]) => {
    vi.stubEnv('COINGECKO_API_KEY', 'test')
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ data: { attributes: { ohlcv_list: list } } }), { headers: { 'content-type': 'application/json' } }))
  }
  it('uses the last candle that had closed, not the one still forming', async () => {
    candles([[120, 1, 1, 1, 9, 1], [60, 1, 1, 1, 5, 1]])
    expect(await minuteClose('m', 150)).toEqual({ at: 120, price: 5 })
    expect(await minuteClose('m', 180)).toEqual({ at: 180, price: 9 })
  })
  it('refuses a price of nothing', async () => {
    candles([[60, 1, 1, 1, 0, 1], [0, 1, 1, 1, -3, 1]])
    expect(await minuteClose('m', 150)).toBeNull()
  })
})

describe('an import that stops short', () => {
  const T = 1_790_000_000
  const fact = (signature: string, o: Partial<TxFact> = {}): TxFact => ({ signature, slot: 1, time: T, accounts: [], decimals: {}, what: { kind: 'ignore' }, ...o })
  const src = (o: Partial<Source>, facts: Record<string, TxFact> = {}): Source => ({
    signatures: async () => [{ signature: 'own', time: T, slot: 5, failed: false } as never], walletPage: async () => ({ signatures: [], trades: [], tokens: {}, next: null }),
    facts: async (_, list) => ({ facts: list.map((s) => facts[s] ?? fact(s)), missing: [] }), prices: async () => [], ...o,
  })
  const run = (s: Source) => runImport('me', s, T + 100, () => {})
  it('says nothing when nothing was cut short', async () => expect((await run(src({}))).limits).toEqual([]))
  it('says when CoinGecko had more pages', async () => {
    const r = await run(src({ walletPage: async (kind) => ({ signatures: [], trades: [], tokens: {}, next: kind === 'trades' ? 'more' : null }) }))
    expect(r.limits!.find((l) => l.kind === 'pages')!.n).toBeGreaterThan(0)
  })
  it('says when there were more accounts to look into than it does', async () => {
    const own = fact('own', { accounts: Array.from({ length: 70 }, (_, i) => ({ account: `acc${i}`, mint: `m${i}`, pre: 5n, post: 5n })) })
    expect((await run(src({ signatures: async (a) => (a === 'me' ? [{ signature: 'own', time: T, slot: 5 } as never] : []) }, { own }))).limits).toContainEqual({ kind: 'accounts', n: 10 })
  })
  it('follows an account past its first page', async () => {
    const own = fact('own', { slot: 9, accounts: [{ account: 'acc', mint: 'm', pre: 5n, post: 5n }] })
    const page = (n: number) => Array.from({ length: n }, (_, i) => ({ signature: i === n - 1 ? `last${n}` : 'own', time: T, slot: 1 }) as never)
    const asked: string[] = []
    await run(src({ signatures: async (a, before) => (a === 'me' ? [{ signature: 'own', time: T, slot: 5 } as never] : (asked.push(before ?? ''), page(before ? 3 : 1000))) }, { own }))
    expect(asked).toEqual(['', 'last1000'])
  })
  it('a deposit of two tokens is read when either was sold', async () => {
    const own = fact('own', { accounts: [{ account: 'a', mint: 'SOLD', pre: 5n, post: 0n }] })
    const read: string[] = []
    const s = src({
      walletPage: async (kind) => ({ signatures: kind === 'transfers' ? [{ id: '1', signature: 'both', mint: 'SOLD' }, { id: '2', signature: 'both', mint: 'DUST' }] : [], trades: [], tokens: {}, next: null }),
      facts: async (_, list) => (read.push(...list), { facts: list.map((x) => (x === 'own' ? own : fact(x))), missing: [] }),
    })
    await run(s)
    expect(read).toContain('both')
  })
})
