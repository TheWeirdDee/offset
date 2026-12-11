import { SOL } from '../engine/types.ts'
import { USDC } from '../lib/tokens.ts'

const SYSTEM = '11111111111111111111111111111111'
const BUDGET = 'ComputeBudget111111111111111111111111111111'
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
export const JUPITER = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'])
/** Network fee, priority fee and opening a USDC account come to well under this. */
export const MAX_LAMPORTS = 10_000_000n

type Ix = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string }

/**
 * The shape of a sale: set a fee, maybe open a USDC account, one Jupiter swap. Nothing else. Names are
 * not enough (the System program can drain a wallet), so plain transfers and approvals are refused too.
 */
export function checkInstructions(list: Ix[], wallet: string): string | null {
  let swaps = 0
  for (const ix of list) {
    if (ix.accounts.some((a) => a.isSigner && a.pubkey !== wallet)) return 'The route asked for another signature'
    if (ix.programId === BUDGET) continue
    if (ix.programId === JUPITER) {
      swaps++
      continue
    }
    const data = Buffer.from(ix.data, 'base64')
    // Create, or create if missing. Never the recover instruction.
    if (ix.programId === ATA && (data.length === 0 || (data.length === 1 && data[0]! <= 1))) continue
    return 'The route included a step Offset does not recognise'
  }
  return swaps === 1 ? null : 'The route was not a single swap'
}

export type RawAccount = { lamports: number | bigint; owner: string; data: [string, string] | string } | null
type Tok = { mint: string; owner: string; amount: bigint; delegate: string | null; allowance: bigint; closer: string | null; state: number; extended: boolean }

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58(b: Uint8Array): string {
  let n = 0n
  for (const x of b) n = n * 256n + BigInt(x)
  let s = ''
  for (; n > 0n; n /= 58n) s = ALPHABET[Number(n % 58n)]! + s
  for (const x of b) {
    if (x !== 0) break
    s = '1' + s
  }
  return s
}
const bytesOf = (a: NonNullable<RawAccount>) => Buffer.from(typeof a.data === 'string' ? a.data : a.data[0], 'base64')

function token(a: RawAccount): Tok | null {
  if (!a || !TOKEN_PROGRAMS.has(a.owner)) return null
  const d = bytesOf(a)
  if (d.length < 165) return null
  return { mint: base58(d.subarray(0, 32)), owner: base58(d.subarray(32, 64)), amount: d.readBigUInt64LE(64), delegate: d.readUInt32LE(72) ? base58(d.subarray(76, 108)) : null, allowance: d.readBigUInt64LE(121), closer: d.readUInt32LE(129) ? base58(d.subarray(133, 165)) : null, state: d[108]!, extended: a.owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' && d.length > 165 }
}

/**
 * Compares the wallet before and after a test run. Passing means: only the token being sold left, no more
 * of it than agreed, at least the promised USDC arrived, and nobody gained a right over anything.
 */
export function checkOutcome(p: { wallet: string; mint: string; raw: bigint; minOut: bigint; keys: string[]; before: RawAccount[]; after: RawAccount[] }): string | null {
  let sold = 0n
  let got = 0n
  if (p.before.length !== p.keys.length || p.after.length !== p.keys.length) return 'The test run was incomplete'
  let sawWallet = false
  for (const [i, key] of p.keys.entries()) {
    const pre = p.before[i] ?? null
    const post = p.after[i] ?? null
    if (key === p.wallet) {
      sawWallet = true
      if (!post || post.owner !== SYSTEM || bytesOf(post).length) return 'This sale would change who controls your wallet'
      if (BigInt(pre?.lamports ?? 0) - BigInt(post.lamports) > MAX_LAMPORTS) return 'This sale would take more SOL than the network fee'
      continue
    }
    const a = token(pre)
    const b = token(post)
    const was = a?.owner === p.wallet ? a : null
    const is = b?.owner === p.wallet ? b : null
    if (!was && !is) continue
    if (was && post && (!b || b.owner !== p.wallet)) return 'This sale would change who controls a token account'
    if (was && is && was.state !== is.state) return 'This sale would change the token account state'
    if (was?.extended || is?.extended) return 'This token uses Token-2022 extensions Offset cannot safely check yet'
    if (was && is && pre?.owner !== post?.owner) return 'This sale would change a token account program'
    if (was && is && was.owner !== is.owner) return 'This sale would change a token account owner'
    const change = (is?.amount ?? 0n) - (was?.amount ?? 0n)
    const mint = (was ?? is)!.mint
    if (was && is && was.mint !== is.mint) return 'This sale would change one of your token accounts'
    if (is && ((is.delegate !== null && is.delegate !== was?.delegate) || is.allowance > (was?.allowance ?? 0n) || (is.closer !== null && is.closer !== was?.closer))) return 'This sale would let someone else move your tokens'
    if (mint === USDC) got += change
    else if (mint === p.mint) sold -= change
    else if (change < 0n && mint !== SOL) return 'This sale would take a token you did not choose'
    else if (change < 0n) return 'This sale would take SOL you did not choose'
  }
  if (!sawWallet) return 'The test run was incomplete'
  if (sold > p.raw) return 'This sale would take more than you chose'
  if (got < p.minOut) return 'This sale would pay less than the minimum shown'
  return null
}
