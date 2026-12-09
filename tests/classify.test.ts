import { describe, expect, it } from 'vitest'
import { classify, type RpcTransaction } from '../src/engine/classify.ts'
import { toEvents as events, toFact, type Swap } from '../src/engine/history.ts'
import { SOL, type Valuation } from '../src/engine/types.ts'

// Labelled fixtures, not real transactions.
const ME = 'ME', JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const toEvents = (txs: RpcTransaction[], wallet: string, v: (s: Swap) => Valuation) => events(txs.map((t) => toFact(t, wallet)), v)
type Opt = { sol?: [number, number]; tokens?: [mint: string, pre: number, post: number, rent?: [number, number]][]; program?: string; logs?: string[]; signer?: boolean; err?: boolean; sig?: string; slot?: number; inner?: string }
const tx = (o: Opt): RpcTransaction => {
  const t = o.tokens ?? []
  const bal = (side: 1 | 2) => t.map((x, i) => ({ accountIndex: i + 1, mint: x[0], owner: ME, uiTokenAmount: { amount: String(x[side]), decimals: 6 } }))
  const signer = o.signer ?? true
  const keys = [{ pubkey: signer ? ME : 'OTHER', signer: true }, ...t.map((_, i) => ({ pubkey: `ata${i}`, signer: false })), ...(signer ? [] : [{ pubkey: ME, signer: false }])]
  const sol = o.sol ?? (signer ? [1e9, 1e9 - 5000] : [1e9, 1e9])
  const col = (s: 0 | 1) => [signer ? sol[s] : 0, ...t.map((x) => x[3]?.[s] ?? 2039280), ...(signer ? [] : [sol[s]])]
  return {
    slot: o.slot ?? 1, blockTime: 1, transaction: { signatures: [o.sig ?? 'sig'], message: { accountKeys: keys, instructions: [{ programId: o.program ?? JUP }] } },
    meta: { err: o.err ? {} : null, fee: 5000, preBalances: col(0), postBalances: col(1), preTokenBalances: bal(1), postTokenBalances: bal(2), logMessages: o.logs ?? [], innerInstructions: o.inner ? [{ instructions: [{ programId: o.inner }] }] : [] },
  }
}

describe('classify from balance changes', () => {
  it('token for token', () => expect(classify(tx({ tokens: [['A', 10, 0], ['B', 0, 7]] }), ME)).toMatchObject({ kind: 'swap', out: { mint: 'A', raw: 10n }, in: { mint: 'B', raw: 7n } }))
  it('SOL for token, with account rent not counted as SOL spent', () =>
    expect(classify(tx({ sol: [2e9, 1e9 - 5000 - 2039280], tokens: [['B', 0, 7, [0, 2039280]]] }), ME)).toMatchObject({ kind: 'swap', out: { mint: SOL, raw: 1_000_000_000n } }))
  it('a small tip on a token swap is a cost, not a third asset', () => expect(classify(tx({ sol: [1e9, 1e9 - 5000 - 100000], tokens: [['A', 10, 0], ['B', 0, 7]] }), ME)).toMatchObject({ kind: 'swap', solCost: 105000n }))
  it('wrapping SOL is not a trade', () => expect(classify(tx({ sol: [2e9, 1e9 - 5000], tokens: [[SOL, 0, 1e9, [0, 1e9]]], program: TOKEN }), ME)).toMatchObject({ kind: 'fee' }))
  it('a plain transfer', () => expect(classify(tx({ tokens: [['A', 10, 4]], program: TOKEN }), ME)).toMatchObject({ kind: 'transfer_out', asset: { raw: 6n } }))
  it('one in and one out through an unknown program needs review', () => expect(classify(tx({ tokens: [['A', 10, 0], ['B', 0, 7]], program: 'UNKNOWN' }), ME).kind).toBe('review'))
  it('a swap wrapped by a trading bot still counts', () => expect(classify(tx({ tokens: [['A', 10, 0], ['B', 0, 7]], program: 'BOT', inner: 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA' }), ME)).toMatchObject({ kind: 'swap', venue: 'PumpSwap' }))
  it('one in and one out that this wallet did not sign needs review', () => expect(classify(tx({ signer: false, tokens: [['A', 10, 0], ['B', 0, 7]] }), ME).kind).toBe('review'))
  it('one-sided liquidity is not a transfer out', () => expect(classify(tx({ tokens: [['A', 10, 0]], program: 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo' }), ME).kind).toBe('review'))
  it('a deposit for a receipt token is not a swap', () => expect(classify(tx({ tokens: [['A', 10, 0], ['LP', 0, 7]], program: 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', logs: ['Program log: Instruction: AddLiquidity'] }), ME).kind).toBe('review'))
  it('a Jupiter route through a vault is still a swap', () => expect(classify(tx({ tokens: [['A', 10, 0], ['B', 0, 7]], logs: ['Program log: Instruction: Deposit'] }), ME).kind).toBe('swap'))
  it('a token sent with its account deposit is one receipt', () => expect(classify(tx({ signer: false, program: TOKEN, tokens: [['A', 0, 7, [0, 2039280]]] }), ME)).toMatchObject({ kind: 'transfer_in', asset: { mint: 'A' } }))
  it('three assets need review', () => expect(classify(tx({ tokens: [['A', 10, 0], ['B', 5, 0], ['C', 0, 1]] }), ME).kind).toBe('review'))
  it('a failed transaction costs its fee and nothing else', () => expect(classify(tx({ err: true, tokens: [['A', 10, 10]] }), ME)).toEqual({ kind: 'fee', lamports: 5000n }))
  it('a few spam lamports are ignored', () => expect(classify(tx({ signer: false, sol: [1e9, 1e9 + 1], program: '11111111111111111111111111111111' }), ME).kind).toBe('ignore'))
})

describe('missing history', () => {
  const noValue = () => ({ ok: false as const, reason: 'NO_PRICE' as const, detail: '' })
  const s0: [number, number] = [1e9, 1e9], step = { sol: s0, err: false, program: TOKEN }
  it('spots tokens held before the first transaction', () => {
    const gaps = toEvents([tx({ ...step, tokens: [['A', 10, 4]] })], ME, noValue).filter((e) => e.kind === 'gap' && e.mint === 'A')
    expect(gaps).toMatchObject([{ delta: 10n, opening: true }])
  })
  it('spots a balance that changed between two transactions', () => {
    const gaps = toEvents([tx({ ...step, sig: 'a', tokens: [['A', 0, 4]] }), tx({ ...step, sig: 'b', slot: 2, tokens: [['A', 9, 0]] })], ME, noValue).filter((e) => e.kind === 'gap' && e.mint === 'A')
    expect(gaps).toMatchObject([{ delta: 5n, opening: false }])
  })
  it('stays quiet when nothing is missing', () => {
    const gaps = toEvents([tx({ ...step, sig: 'a', tokens: [['A', 0, 4]] }), tx({ ...step, sig: 'b', slot: 2, tokens: [['A', 4, 0]] })], ME, noValue).filter((e) => e.kind === 'gap' && e.mint === 'A')
    expect(gaps).toEqual([])
  })
})
