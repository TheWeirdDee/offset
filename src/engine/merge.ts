import { INCIDENTAL_LAMPORTS, type Classified } from './classify.ts'
import type { TxFact } from './history.ts'
import { SOL } from './types.ts'

/** What one wallet saw, as plain balance changes plus the SOL it cost to do. */
function changes(w: Classified): { deltas: [string, bigint][]; cost: bigint } {
  switch (w.kind) {
    case 'swap': return { deltas: [[w.out.mint, -w.out.raw], [w.in.mint, w.in.raw]], cost: w.solCost }
    case 'transfer_in': return { deltas: [[w.asset.mint, w.asset.raw]], cost: w.fee }
    case 'transfer_out': return { deltas: [[w.asset.mint, -w.asset.raw]], cost: w.fee }
    case 'fee': return { deltas: [], cost: w.lamports }
    case 'review': return { deltas: w.deltas.map((d) => [d.mint, d.delta]), cost: w.solCost }
    case 'ignore': return { deltas: [], cost: 0n }
  }
}

/** One transaction seen by two of the same person's wallets. What went from one to the other cancels out (circular 7.2.2). */
function join(a: Classified, b: Classified): Classified {
  const x = changes(a), y = changes(b)
  const sum = new Map<string, bigint>()
  for (const [m, d] of [...x.deltas, ...y.deltas]) sum.set(m, (sum.get(m) ?? 0n) + d)
  let cost = x.cost + y.cost
  // Opening an account in the other wallet costs a little SOL. That isn't a payment to anyone.
  const sol = sum.get(SOL) ?? 0n
  if (sol < 0n && -sol <= INCIDENTAL_LAMPORTS) {
    cost -= sol
    sum.delete(SOL)
  }
  const left = [...sum].filter(([, d]) => d !== 0n)
  if (left.length === 0) return cost > 0n ? { kind: 'fee', lamports: cost } : { kind: 'ignore' }
  const swap = [a, b].find((w) => w.kind === 'swap')
  const out = left.find(([, d]) => d < 0n), inn = left.find(([, d]) => d > 0n)
  if (swap?.kind === 'swap' && left.length === 2 && out && inn) return { kind: 'swap', venue: swap.venue, solCost: cost, out: { mint: out[0], raw: -out[1] }, in: { mint: inn[0], raw: inn[1] } }
  const plain = [a, b].every((w) => w.kind !== 'review' && w.kind !== 'swap')
  if (plain && left.length === 1) {
    const [mint, d] = left[0]!
    return { kind: d > 0n ? 'transfer_in' : 'transfer_out', asset: { mint, raw: d > 0n ? d : -d }, fee: cost }
  }
  const told = [a, b].find((w) => w.kind === 'review')
  return { kind: 'review', deltas: left.map(([mint, delta]) => ({ mint, delta })), solCost: cost, detail: told?.kind === 'review' ? told.detail : 'Several things moved between your wallets and others.' }
}

/** Several wallets of one person, as one history. Purchases are then used oldest first across all of them. */
export function mergeFacts(lists: TxFact[][]): TxFact[] {
  if (lists.length === 1) return lists[0]!
  const all = new Map<string, TxFact>()
  for (const list of lists)
    for (const f of list) {
      const had = all.get(f.signature)
      all.set(f.signature, had ? { ...had, accounts: [...had.accounts, ...f.accounts], decimals: { ...had.decimals, ...f.decimals }, what: join(had.what, f.what) } : f)
    }
  const groups = new Map<string, Set<string>>()
  const sources = new Map<string, Set<number>>()
  lists.forEach((list, index) => list.forEach(f => {
    for (const [mint, delta] of changes(f.what).deltas) {
      if (!delta) continue
      const key = `${f.slot}:${mint}`
      groups.set(key, (groups.get(key) ?? new Set()).add(f.signature))
      sources.set(key, (sources.get(key) ?? new Set()).add(index))
    }
  }))
  return [...all.values()].map(f => {
    const uncertainMints = changes(f.what).deltas.filter(([mint]) => {
      const key = `${f.slot}:${mint}`
      return (groups.get(key)?.size ?? 0) > 1 && (sources.get(key)?.size ?? 0) > 1
    }).map(([mint]) => mint)
    return { ...f, uncertainMints: [...new Set([...(f.uncertainMints ?? []), ...uncertainMints])] }
  }).sort((a, b) => a.slot - b.slot || a.signature.localeCompare(b.signature))
}
