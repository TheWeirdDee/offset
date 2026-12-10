import { getBase58Encoder } from '@solana/kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkInstructions, checkOutcome, JUPITER, type RawAccount } from '../src/server/guard.ts'
import { USDC } from '../src/lib/tokens.ts'
import { price } from '../src/server/prices.ts'

// Labelled fixtures. No real wallet or sale.
const ME = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', THEM = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', OTHER = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const SYS = '11111111111111111111111111111111', TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const ix = (programId: string, data = '', signer = ME) => ({ programId, data, accounts: [{ pubkey: signer, isSigner: true, isWritable: true }] })
const b64 = (...b: number[]) => Buffer.from(b).toString('base64')

describe('what a sale may contain', () => {
  it('a fee, a new USDC account and one swap', () => expect(checkInstructions([ix('ComputeBudget111111111111111111111111111111'), ix(ATA, b64(1)), ix(JUPITER)], ME)).toBeNull())
  it.each([
    ['sending SOL away', [ix(JUPITER), ix(SYS, b64(2, 0, 0, 0))]], ['a token transfer', [ix(JUPITER), ix(TOKEN, b64(3))]], ['a token approval', [ix(JUPITER), ix(TOKEN, b64(4))]],
    ['recovering a nested account', [ix(JUPITER), ix(ATA, b64(2))]], ['no swap', [ix(ATA, b64(1))]], ['two swaps', [ix(JUPITER), ix(JUPITER)]],
    ['an unknown program', [ix(JUPITER), ix(THEM)]], ['someone else signing', [ix(JUPITER, '', THEM)]],
  ])('refuses %s', (_, list) => expect(checkInstructions(list, ME)).not.toBeNull())
})

const tok = (mint: string, amount: bigint, o: { owner?: string; delegate?: boolean; closer?: boolean } = {}): RawAccount => {
  const d = Buffer.alloc(165)
  d.set(getBase58Encoder().encode(mint), 0)
  d.set(getBase58Encoder().encode(o.owner ?? ME), 32)
  d.writeBigUInt64LE(amount, 64)
  if (o.delegate) d.writeUInt32LE(1, 72)
  if (o.closer) d.writeUInt32LE(1, 129)
  return { lamports: 2039280, owner: TOKEN, data: [d.toString('base64'), 'base64'] }
}
const sol = (lamports: number, owner = SYS): RawAccount => ({ lamports, owner, data: ['', 'base64'] })
const keys = [ME, 'bonk', 'usdc', 'other']
const before = [sol(1e9), tok(BONK, 100n), tok(USDC, 5n), tok(OTHER, 50n)]
const good = [sol(1e9 - 5000), tok(BONK, 0n), tok(USDC, 1005n), tok(OTHER, 50n)]
const run = (after: RawAccount[], pre = before) => checkOutcome({ wallet: ME, mint: BONK, raw: 100n, minOut: 1000n, keys, before: pre, after })
const swap = (i: number, a: RawAccount) => good.map((x, j) => (j === i ? a : x))

describe('what a test run may do to the wallet', () => {
  it('a plain sale passes', () => expect(run(good)).toBeNull())
  it('a first sale opens the USDC account', () => expect(run(good.map((x, i) => (i === 2 ? tok(USDC, 1000n) : x)), before.map((x, i) => (i === 2 ? null : x)))).toBeNull())
  it.each<[string, RawAccount[]]>([
    ['draining SOL', swap(0, sol(5e8))], ['handing over the wallet', swap(0, sol(1e9, THEM))], ['underpaying', swap(2, tok(USDC, 1004n))], ['taking another token', swap(3, tok(OTHER, 49n))],
    ['a hidden delegate', swap(1, tok(BONK, 0n, { delegate: true }))], ['a hidden closer', swap(2, tok(USDC, 1005n, { closer: true }))], ['giving away another account', swap(3, tok(OTHER, 50n, { owner: THEM }))],
    ['paying a stranger', swap(2, tok(USDC, 1005n, { owner: THEM }))],
  ])('refuses %s', (_, after) => expect(run(after)).not.toBeNull())
  it('refuses to guess when the test run is incomplete', () => expect(run([])).not.toBeNull())
  it('refuses to take more than agreed', () => expect(checkOutcome({ wallet: ME, mint: BONK, raw: 99n, minOut: 1000n, keys, before, after: good })).not.toBeNull())
})

describe('pricing', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('one token CoinGecko does not know leaves the others priced', async () => {
    vi.stubEnv('COINGECKO_API_KEY', 'test')
    vi.stubGlobal('fetch', async (u: string) => (u.includes('/coins/') ? Response.json({ prices: [[1770000000000, 100]] }) : new Response('{}', { status: 404 })))
    const leg = (mint: string) => ({ mint, raw: '1000000000', decimals: 9 })
    const got = await price([{ signature: 'a', time: 1770000000, legs: [leg('So11111111111111111111111111111111111111112')] }, { signature: 'b', time: 1770000000, legs: [leg(BONK)] }])
    expect(got.map((v) => v.ok)).toEqual([true, false])
  })
})
