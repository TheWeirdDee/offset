import { z } from 'zod'
import { SOL } from './types.ts'

const Key = z.union([z.string().transform((pubkey) => ({ pubkey, signer: false })), z.object({ pubkey: z.string(), signer: z.boolean() })])
const TokenBalance = z.object({ accountIndex: z.number(), mint: z.string(), owner: z.string().optional(), uiTokenAmount: z.object({ amount: z.string(), decimals: z.number() }) })
export const RpcTransaction = z.object({
  slot: z.number(),
  blockTime: z.number().nullable(),
  meta: z.object({
    err: z.unknown(),
    fee: z.number(),
    preBalances: z.array(z.number()),
    postBalances: z.array(z.number()),
    preTokenBalances: z.array(TokenBalance).nullish(),
    postTokenBalances: z.array(TokenBalance).nullish(),
    logMessages: z.array(z.string()).nullish(),
    innerInstructions: z.array(z.object({ instructions: z.array(z.object({ programId: z.string() })) })).nullish(),
  }),
  transaction: z.object({
    signatures: z.array(z.string()).min(1),
    message: z.object({ accountKeys: z.array(Key), instructions: z.array(z.object({ programId: z.string() })) }),
  }),
})
export type RpcTransaction = z.infer<typeof RpcTransaction>

export const SWAP_PROGRAMS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter',
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8': 'Raydium',
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: 'Raydium CLMM',
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: 'Raydium CPMM',
  routeUGWgWzqBWFcrCfv8tritsqukccJPu3q5GPP3xS: 'Raydium router',
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: 'Raydium LaunchLab',
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: 'Orca',
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: 'Meteora DLMM',
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: 'Meteora',
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: 'Meteora DAMM v2',
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: 'Meteora DBC',
  '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'Pump.fun',
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: 'PumpSwap',
  PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: 'Phoenix',
  '61DFfeTKM7trxYcPQCM78bJ794ddZprZpAwAnLiwTpYH': 'Jupiter', // order engine, per Jupiter's docs
  DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH: 'DFlow', // per Helius' program registry
  '6m2CDdhRgxpH4WjvdzxAYbGxwdGUz5MziiL5jek2kBma': 'OKX DEX', // per okxlabs/DEX-Router-Solana-V1
}
const PLAIN_PROGRAMS = new Set([
  '11111111111111111111111111111111', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', 'ComputeBudget111111111111111111111111111111', 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
])
const LIQUIDITY_LOG = /Instruction: \w*(add_?liquidity|remove_?liquidity|increase_?liquidity|decrease_?liquidity|open_?position|close_?position|deposit|withdraw|stake|claim|harvest|collect_?fees?)/i

/** Priority tips and rent for someone else's account ride along with a swap. Above this it is not incidental. */
export const INCIDENTAL_LAMPORTS = 10_000_000n
/** Spam sends a few lamports to millions of wallets. Below this a SOL receipt is not treated as a lot. */
export const DUST_LAMPORTS = 10_000n

export type Delta = { mint: string; delta: bigint }
export type Classified =
  | { kind: 'swap'; out: { mint: string; raw: bigint }; in: { mint: string; raw: bigint }; venue: string; solCost: bigint }
  | { kind: 'transfer_in' | 'transfer_out'; asset: { mint: string; raw: bigint }; fee: bigint }
  | { kind: 'fee'; lamports: bigint }
  | { kind: 'review'; deltas: Delta[]; detail: string; solCost: bigint }
  | { kind: 'ignore' }

/**
 * What this transaction did to the wallet, from real balance changes. SOL counts the wallet plus the
 * lamports in token accounts it owns, so wrapping (10.1) and refundable rent are not mistaken for trades.
 */
export function walletDeltas(tx: RpcTransaction, wallet: string): { deltas: Delta[]; fee: bigint } {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey)
  const lamports = (i: number) => BigInt(tx.meta.postBalances[i] ?? 0) - BigInt(tx.meta.preBalances[i] ?? 0)
  const fee = keys[0] === wallet ? BigInt(tx.meta.fee) : 0n
  const totals = new Map<string, bigint>()
  const owned = new Set<number>()
  const apply = (list: RpcTransaction['meta']['preTokenBalances'], sign: bigint) => {
    for (const b of list ?? []) {
      if (b.owner !== wallet) continue
      owned.add(b.accountIndex)
      if (b.mint !== SOL) totals.set(b.mint, (totals.get(b.mint) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount))
    }
  }
  apply(tx.meta.preTokenBalances, -1n)
  apply(tx.meta.postTokenBalances, 1n)
  const w = keys.indexOf(wallet)
  let sol = fee // put the fee back so it is reported on its own
  if (w >= 0) sol += lamports(w)
  for (const i of owned) if (i !== w) sol += lamports(i)
  totals.set(SOL, sol)
  return { deltas: [...totals].filter(([, d]) => d !== 0n).map(([mint, delta]) => ({ mint, delta })), fee }
}

export function classify(tx: RpcTransaction, wallet: string): Classified {
  const { deltas: all, fee } = walletDeltas(tx, wallet)
  if (tx.meta.err) return fee > 0n ? { kind: 'fee', lamports: fee } : { kind: 'ignore' }

  const abs = (n: bigint) => (n < 0n ? -n : n)
  const sol = all.find((d) => d.mint === SOL)
  const tokens = all.filter((d) => d.mint !== SOL)
  const incidental = sol !== undefined && tokens.length > 0 && sol.delta < 0n && abs(sol.delta) <= INCIDENTAL_LAMPORTS &&
    (tokens.length >= 2 || tokens[0]!.delta < 0n)
  // Whoever sends a token also pays the deposit that opens its account here. That SOL is not a second receipt.
  const signedHere = tx.transaction.message.accountKeys.some((k) => k.pubkey === wallet && k.signer)
  const sendersRent = !signedHere && sol !== undefined && sol.delta > 0n && sol.delta <= INCIDENTAL_LAMPORTS && tokens.length === 1 && tokens[0]!.delta > 0n
  const deltas = incidental || sendersRent ? tokens : all
  const solCost = fee + (incidental ? abs(sol.delta) : 0n)

  if (deltas.length === 0) return solCost > 0n ? { kind: 'fee', lamports: solCost } : { kind: 'ignore' }
  if (deltas.length === 1 && deltas[0]!.mint === SOL && deltas[0]!.delta > 0n && deltas[0]!.delta <= DUST_LAMPORTS) return { kind: 'ignore' }

  const programs = tx.transaction.message.instructions.map((i) => i.programId)
  const review = (detail: string): Classified => ({ kind: 'review', detail, deltas, solCost })

  if (deltas.length === 1) {
    const d = deltas[0]!
    if (!programs.every((p) => PLAIN_PROGRAMS.has(p))) return review('Only one asset moved, through a program we do not recognise as a plain transfer.')
    return { kind: d.delta > 0n ? 'transfer_in' : 'transfer_out', asset: { mint: d.mint, raw: abs(d.delta) }, fee: solCost }
  }
  if (deltas.length === 2) {
    const out = deltas.find((d) => d.delta < 0n)
    const inn = deltas.find((d) => d.delta > 0n)
    // Trading bots and wallets wrap the exchange call, so it often shows up one level down.
    const inner = tx.meta.innerInstructions?.flatMap((i) => i.instructions.map((x) => x.programId)) ?? []
    const venue = [...programs, ...inner].map((p) => SWAP_PROGRAMS[p]).find(Boolean)
    if (out && inn) {
      if (!venue) return review('One asset went out and another came in, but not through an exchange we recognise.')
      if (!signedHere) return review('This wallet did not sign the transaction.')
      // Jupiter's routes pass through vaults that log their own deposits and withdrawals, so the log proves nothing there.
      if (venue !== 'Jupiter' && tx.meta.logMessages?.some((l) => LIQUIDITY_LOG.test(l))) return review('The transaction includes liquidity or staking activity.')
      return { kind: 'swap', out: { mint: out.mint, raw: -out.delta }, in: { mint: inn.mint, raw: inn.delta }, venue, solCost }
    }
  }
  return review(`${deltas.length} assets moved together.`)
}
