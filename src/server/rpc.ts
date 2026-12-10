import { getJson, pool, Upstream, wait } from './upstream.ts'
import { RpcTransaction } from '../engine/classify.ts'
import { toFact, type TxFact } from '../engine/history.ts'

const url = () => process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com'
/** The public endpoint allows 10 reads of each kind per 10 seconds. Anyone else's limit is far higher. */
const gap = () => (url().includes('api.mainnet-beta.solana.com') ? 1050 : 60)
const nextSlot = new Map<string, number>()
async function pace(method: string) {
  const now = Date.now()
  const at = Math.max(now, nextSlot.get(method) ?? 0)
  nextSlot.set(method, at + gap())
  if (at > now) await wait(at - now)
}

export async function rpc(method: string, params: unknown[], tries = 6): Promise<any> {
  await pace(method)
  const { body } = await getJson(url(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }, 'Solana', tries)
  if (body?.error) throw new Upstream('BAD', `Solana: ${String(body.error.message).slice(0, 160)}`)
  return body?.result
}
/** Wallets belong to the System program, or have never been used. Programs, tokens and token accounts do not. */
export async function isWallet(address: string): Promise<boolean> {
  const r = await rpc('getAccountInfo', [address, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }])
  return !r?.value || (r.value.owner === '11111111111111111111111111111111' && !r.value.executable)
}
export type Sig = { signature: string; slot: number; time: number }
export async function signatures(address: string, before?: string): Promise<Sig[]> {
  const r = await rpc('getSignaturesForAddress', [address, { limit: 1000, commitment: 'confirmed', ...(before ? { before } : {}) }])
  return (r ?? []).map((s: any) => ({ signature: s.signature, slot: s.slot, time: s.blockTime ?? 0 }))
}
const BUDGET_MS = 40_000 // well inside the function's own limit, so a slow endpoint returns what it has
/** Version 1 must be allowed: most mainnet traffic is v1 and a lower ceiling returns an error instead. */
export async function facts(wallet: string, sigs: string[]): Promise<{ facts: TxFact[]; missing: string[] }> {
  const missing: string[] = []
  const stop = Date.now() + BUDGET_MS
  const got = await pool(sigs, 5, async (s) => {
    const raw = Date.now() > stop ? null : await rpc('getTransaction', [s, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 1 }], 3).catch(() => null)
    const parsed = raw && RpcTransaction.safeParse(raw)
    if (!parsed?.success) {
      missing.push(s)
      return null
    }
    return toFact(parsed.data, wallet)
  })
  return { facts: got.filter((f) => f !== null), missing }
}
