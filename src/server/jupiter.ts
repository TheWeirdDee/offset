import {
  AccountRole, address, appendTransactionMessageInstructions, compileTransaction, compressTransactionMessageUsingAddressLookupTables, createTransactionMessage,
  getBase58Decoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Blockhash, type Instruction,
} from '@solana/kit'
import { z } from 'zod'
import { USDC } from '../lib/tokens.ts'
import { getJson, Upstream } from './upstream.ts'
import { checkInstructions, checkOutcome } from './guard.ts'
import { issue } from './receipt.ts'
import { rpc } from './rpc.ts'

const Ix = z.object({ programId: z.string(), accounts: z.array(z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() })), data: z.string() })
const Build = z.object({
  inputMint: z.string(), outputMint: z.string(), inAmount: z.string(), outAmount: z.string(), otherAmountThreshold: z.string(), slippageBps: z.number(), priceImpactPct: z.string(),
  routePlan: z.array(z.object({ swapInfo: z.object({ label: z.string() }) })),
  computeBudgetInstructions: z.array(Ix), setupInstructions: z.array(Ix), swapInstruction: Ix, cleanupInstruction: Ix.nullish(), otherInstructions: z.array(Ix).nullish(),
  addressesByLookupTableAddress: z.record(z.string(), z.array(z.string())).nullish(),
  blockhashWithMetadata: z.object({ blockhash: z.array(z.number()), lastValidBlockHeight: z.number() }),
})
type Build = z.infer<typeof Build>
export type Quote =
  | { ok: true; mint: string; raw: string; out: string; minOut: string; impact: number; slippageBps: number; venues: string[]; at: number }
  | { ok: false; mint: string; raw: string; at: number }

const BUDGET = 'ComputeBudget111111111111111111111111111111'

/** The /build route, because Jupiter adds its own fee to /order and not to this one. */
export async function quote(wallet: string, mint: string, raw: string): Promise<{ quote: Quote; build: Build | null }> {
  const at = Math.floor(Date.now() / 1000)
  const key = process.env.JUPITER_API_KEY?.trim()
  const q = new URLSearchParams({ inputMint: mint, outputMint: USDC, amount: raw, taker: wallet, slippageBps: '100' })
  const url = `https://api.jup.ag/swap/v2/build?${q}`
  const free = () => getJson(url, {}, 'Jupiter')
  // A wrong or expired key is worse than none: Jupiter also answers without one, only slower.
  const { status, body } = key ? await getJson(url, { headers: { 'x-api-key': key } }, 'Jupiter').then((r) => (r.status === 401 ? free() : r), free) : await free()
  if (status === 400) return { quote: { ok: false, mint, raw, at }, build: null }
  if (status !== 200) throw new Upstream('DOWN', 'Jupiter is not available')
  const b = Build.safeParse(body)
  if (!b.success || b.data.inputMint !== mint || b.data.outputMint !== USDC || b.data.inAmount !== raw) throw new Upstream('BAD', 'Jupiter sent something unexpected')
  const d = b.data
  return {
    build: d,
    quote: { ok: true, mint, raw, out: d.outAmount, minOut: d.otherAmountThreshold, impact: Math.abs(Number(d.priceImpactPct)), slippageBps: d.slippageBps, venues: [...new Set(d.routePlan.map((r) => r.swapInfo.label))], at },
  }
}

const instruction = (ix: z.infer<typeof Ix>): Instruction => ({
  programAddress: address(ix.programId),
  accounts: ix.accounts.map((a) => ({ address: address(a.pubkey), role: a.isSigner ? (a.isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER) : a.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY })),
  data: Uint8Array.from(Buffer.from(ix.data, 'base64')),
})
const limitUnits = (units: number): z.infer<typeof Ix> => {
  const data = Buffer.alloc(5)
  data.writeUInt8(2, 0)
  data.writeUInt32LE(units, 1)
  return { programId: BUDGET, accounts: [], data: data.toString('base64') }
}

function assemble(b: Build, wallet: string, units: number): { wire: string; writable: string[] } {
  const budget = b.computeBudgetInstructions.filter((ix) => Buffer.from(ix.data, 'base64')[0] !== 2)
  const list = [limitUnits(units), ...budget, ...b.setupInstructions, b.swapInstruction, ...(b.cleanupInstruction ? [b.cleanupInstruction] : []), ...(b.otherInstructions ?? [])]
  const wrong = checkInstructions(list, wallet)
  if (wrong) throw new Upstream('BAD', `${wrong}, so nothing was sold.`)
  const tables = Object.fromEntries(Object.entries(b.addressesByLookupTableAddress ?? {}).map(([k, v]) => [address(k), v.map((a) => address(a))]))
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(wallet), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: getBase58Decoder().decode(Uint8Array.from(b.blockhashWithMetadata.blockhash)) as Blockhash, lastValidBlockHeight: BigInt(b.blockhashWithMetadata.lastValidBlockHeight) }, m),
    (m) => appendTransactionMessageInstructions(list.map(instruction), m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
  )
  const wire = getBase64EncodedWireTransaction(compileTransaction(message))
  if (Buffer.from(wire, 'base64').length > 1232) throw new Upstream('BAD', 'This sale is too large for one transaction')
  return { wire, writable: [...new Set([wallet, ...list.flatMap((ix) => ix.accounts.filter((a) => a.isWritable).map((a) => a.pubkey))])] }
}

export type Built =
  | { state: 'ready'; tx: string; receipt: string; quote: Quote & { ok: true }; lastBlock: number; networkFeeLamports: string }
  | { state: 'changed'; quote: Quote }
  | { state: 'fails'; why: 'sol' | 'other'; quote: Quote }

/** A fresh route for what was reviewed. A worse minimum than the one on screen goes back for review. */
export async function buildSwap(a: { wallet: string; mint: string; raw: string; minOut: string }): Promise<Built> {
  const { quote: q, build } = await quote(a.wallet, a.mint, a.raw)
  if (!q.ok || !build) return { state: 'changed', quote: q }
  // Prices tick constantly. The review step shows the new minimum either way; only a real drop interrupts.
  if (BigInt(q.minOut) * 100n < BigInt(a.minOut) * 99n) return { state: 'changed', quote: q }
  const first = assemble(build, a.wallet, 1_400_000)
  if (first.writable.length > 100) throw new Upstream('BAD', 'This sale is too large for one transaction')
  const [before, trial] = await Promise.all([
    rpc('getMultipleAccounts', [first.writable, { encoding: 'base64', commitment: 'confirmed' }]).then((r) => r?.value),
    rpc('simulateTransaction', [first.wire, { encoding: 'base64', sigVerify: false, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: first.writable } }]).then((r) => r?.value),
  ])
  if (!trial) throw new Upstream('DOWN', 'Solana is not available')
  if (trial.err) {
    const text = JSON.stringify(trial.err) + (trial.logs ?? []).join('\n')
    return { state: 'fails', why: /InsufficientFundsFor(Fee|Rent)|insufficient lamports|AccountNotFound/i.test(text) ? 'sol' : 'other', quote: q }
  }
  const unsafe = checkOutcome({ wallet: a.wallet, mint: a.mint, raw: BigInt(a.raw), minOut: BigInt(q.minOut), keys: first.writable, before: before ?? [], after: trial.accounts ?? [] })
  if (unsafe) throw new Upstream('BAD', `${unsafe}, so Offset stopped it. Nothing was sold.`)
  const units = Math.min(1_400_000, Math.ceil(Number(trial.unitsConsumed) * 1.2) + 5000)
  const priceIx = build.computeBudgetInstructions.map((ix) => Buffer.from(ix.data, 'base64')).find((d) => d[0] === 3)
  const priority = priceIx ? (priceIx.readBigUInt64LE(1) * BigInt(units)) / 1_000_000n : 0n
  const { wire } = assemble(build, a.wallet, units)
  return { state: 'ready', tx: wire, receipt: issue(wire, { wallet: a.wallet, mint: a.mint, raw: a.raw, minOut: q.minOut }), quote: q, lastBlock: build.blockhashWithMetadata.lastValidBlockHeight, networkFeeLamports: (5000n + priority).toString() }
}
