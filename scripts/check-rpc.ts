// Live check of the classifier on public mainnet transactions. Engineering check only, not anyone's report.
import { classify, RpcTransaction, SWAP_PROGRAMS } from '../src/engine/classify.ts'
const url = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const rpc = async (method: string, params: unknown[]): Promise<any> => {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
    if (r.status === 429) { await new Promise((f) => setTimeout(f, 2000 * (i + 1))); continue }
    const j: any = await r.json()
    if (j.error) throw new Error(`${method}: ${j.error.message}`)
    return j.result
  }
  throw new Error(`${method}: rate limited`)
}
const ids = Object.keys(SWAP_PROGRAMS)
const accounts = await rpc('getMultipleAccounts', [ids, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }])
ids.forEach((id, i) => { if (!accounts.value[i]?.executable) console.log('NOT A LIVE PROGRAM', id, SWAP_PROGRAMS[id]) })
console.log('programs checked', ids.length)
const tally: Record<string, number> = {}, versions: Record<string, number> = {}
for (const program of process.argv.slice(2)) {
  const sigs = await rpc('getSignaturesForAddress', [program, { limit: 12 }])
  for (const { signature } of sigs) {
    const raw = await rpc('getTransaction', [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }])
    if (!raw) continue
    versions[raw.version] = (versions[raw.version] ?? 0) + 1
    const tx = RpcTransaction.parse(raw)
    const c = classify(tx, tx.transaction.message.accountKeys[0]!.pubkey)
    tally[c.kind] = (tally[c.kind] ?? 0) + 1
    if (c.kind === 'review' || c.kind === 'swap') console.log(c.kind, signature.slice(0, 16), c.kind === 'swap' ? `${c.venue} ${c.out.mint.slice(0, 6)} -> ${c.in.mint.slice(0, 6)}` : c.detail)
  }
}
console.log({ versions, tally })
