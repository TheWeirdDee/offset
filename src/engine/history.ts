import { classify, DUST_LAMPORTS, type RpcTransaction } from './classify.ts'
import { SOL, type LedgerEvent, type Valuation } from './types.ts'

export type Swap = { signature: string; time: number; slot: number; out: { mint: string; raw: bigint }; in: { mint: string; raw: bigint } }

/**
 * Chain transactions, oldest first, to ledger events. Each transaction carries the balance before and
 * after it, so a balance that jumped between two of them proves something is missing from the history.
 */
export function toEvents(txs: RpcTransaction[], wallet: string, valuate: (s: Swap) => Valuation): LedgerEvent[] {
  const events: LedgerEvent[] = []
  const last = new Map<string, bigint>() // account -> balance after its latest transaction
  const seen = new Set<string>()

  txs.forEach((tx, order) => {
    const signature = tx.transaction.signatures[0]!
    if (seen.has(signature)) return
    seen.add(signature)
    const base = { signature, slot: tx.slot, order, time: tx.blockTime ?? 0 }
    const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey)

    const gaps = new Map<string, { delta: bigint; opening: boolean }>()
    const check = (account: string, mint: string, pre: bigint, post: bigint) => {
      const known = last.get(account)
      last.set(account, post)
      const delta = pre - (known ?? 0n)
      if (delta === 0n) return
      const had = gaps.get(mint)
      gaps.set(mint, { delta: (had?.delta ?? 0n) + delta, opening: known === undefined && (had?.opening ?? true) })
    }
    const w = keys.indexOf(wallet)
    if (w >= 0) check(wallet, SOL, BigInt(tx.meta.preBalances[w]!), BigInt(tx.meta.postBalances[w]!))
    const tokens = new Map<number, { mint: string; pre: bigint; post: bigint }>()
    for (const [list, side] of [[tx.meta.preTokenBalances, 'pre'], [tx.meta.postTokenBalances, 'post']] as const)
      for (const b of list ?? []) {
        if (b.owner !== wallet || b.mint === SOL) continue
        const t = tokens.get(b.accountIndex) ?? { mint: b.mint, pre: 0n, post: 0n }
        t[side] = BigInt(b.uiTokenAmount.amount)
        tokens.set(b.accountIndex, t)
      }
    for (const [i, t] of tokens) check(keys[i]!, t.mint, t.pre, t.post)
    for (const [mint, g] of gaps) {
      if (g.delta === 0n || (mint === SOL && g.delta > 0n && g.delta <= DUST_LAMPORTS)) continue
      events.push({ ...base, kind: 'gap', mint, delta: g.delta, opening: g.opening })
    }

    const c = classify(tx, wallet)
    switch (c.kind) {
      case 'swap':
        events.push({ ...base, kind: 'swap', out: c.out, in: c.in, solCost: c.solCost, valuation: valuate({ signature, time: base.time, slot: tx.slot, out: c.out, in: c.in }) })
        break
      case 'transfer_in':
        events.push({ ...base, kind: 'transfer_in', asset: c.asset })
        if (c.fee > 0n) events.push({ ...base, kind: 'fee', asset: { mint: SOL, raw: c.fee } })
        break
      case 'transfer_out':
        events.push({ ...base, kind: 'transfer_out', asset: c.asset, solCost: c.fee })
        break
      case 'fee':
        events.push({ ...base, kind: 'fee', asset: { mint: SOL, raw: c.lamports } })
        break
      case 'review':
        events.push({ ...base, kind: 'review', deltas: c.deltas, detail: c.detail, solCost: c.solCost })
        break
    }
  })
  return events
}
