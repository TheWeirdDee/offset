import { classify, DUST_LAMPORTS, type Classified, type RpcTransaction } from './classify.ts'
import { SOL, type Answer, type EnteredLot, type LedgerEvent, type Valuation } from './types.ts'

export type Swap = { signature: string; time: number; slot: number; out: { mint: string; raw: bigint }; in: { mint: string; raw: bigint } }

/** The part of a transaction that concerns one wallet. Small enough to keep in the browser. */
export type TxFact = {
  signature: string
  slot: number
  uncertainMints?: string[]
  time: number
  accounts: { account: string; mint: string; pre: bigint; post: bigint }[]
  decimals: Record<string, number>
  what: Classified
}

export function toFact(tx: RpcTransaction, wallet: string): TxFact {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey)
  const accounts: TxFact['accounts'] = []
  const decimals: Record<string, number> = { [SOL]: 9 }
  const w = keys.indexOf(wallet)
  if (w >= 0) accounts.push({ account: wallet, mint: SOL, pre: BigInt(tx.meta.preBalances[w]!), post: BigInt(tx.meta.postBalances[w]!) })
  const tokens = new Map<number, { mint: string; pre: bigint; post: bigint }>()
  for (const [list, side] of [[tx.meta.preTokenBalances, 'pre'], [tx.meta.postTokenBalances, 'post']] as const)
    for (const b of list ?? []) {
      if (b.owner !== wallet || b.mint === SOL) continue
      decimals[b.mint] = b.uiTokenAmount.decimals
      const t = tokens.get(b.accountIndex) ?? { mint: b.mint, pre: 0n, post: 0n }
      t[side] = BigInt(b.uiTokenAmount.amount)
      tokens.set(b.accountIndex, t)
    }
  for (const [i, t] of tokens) accounts.push({ account: keys[i]!, ...t })
  return { signature: tx.transaction.signatures[0]!, slot: tx.slot, time: tx.blockTime ?? 0, accounts, decimals, what: classify(tx, wallet) }
}

/** Token accounts whose balance moved without a transaction we hold. */
export function gapAccounts(facts: TxFact[]): Set<string> {
  const last = new Map<string, bigint>()
  const out = new Set<string>()
  for (const f of facts)
    for (const a of f.accounts) {
      if (a.pre !== (last.get(a.account) ?? 0n)) out.add(a.account)
      last.set(a.account, a.post)
    }
  return out
}

/**
 * Facts, oldest first, to ledger events. Each transaction carries the balance before and after it, so
 * a balance that jumped between two of them proves something is missing from the history.
 */
export function toEvents(facts: TxFact[], valuate: (s: Swap) => Valuation, entered: Record<string, EnteredLot[]> = {}, answers: Record<string, Answer> = {}): LedgerEvent[] {
  const events: LedgerEvent[] = []
  const last = new Map<string, bigint>()
  const seen = new Set<string>()

  facts.forEach((f, order) => {
    if (seen.has(f.signature)) return
    seen.add(f.signature)
    const base = { signature: f.signature, slot: f.slot, order, time: f.time, uncertainMints: f.uncertainMints }
    const mine = (mint: string) => entered[`${f.signature}:${mint}`]
    const answer = answers[f.signature]

    const gaps = new Map<string, { delta: bigint; opening: boolean }>()
    for (const a of f.accounts) {
      const known = last.get(a.account)
      last.set(a.account, a.post)
      const delta = a.pre - (known ?? 0n)
      if (delta === 0n) continue
      const had = gaps.get(a.mint)
      gaps.set(a.mint, { delta: (had?.delta ?? 0n) + delta, opening: known === undefined && (had?.opening ?? true) })
    }
    for (const [mint, g] of gaps) {
      if (g.delta === 0n || (mint === SOL && g.delta > 0n && g.delta <= DUST_LAMPORTS)) continue
      events.push({ ...base, kind: 'gap', mint, delta: g.delta, opening: g.opening, entered: g.delta > 0n ? mine(mint) : undefined })
    }

    const c = f.what
    switch (c.kind) {
      case 'swap':
        events.push({ ...base, kind: 'swap', out: c.out, in: c.in, solCost: c.solCost, valuation: valuate({ signature: f.signature, time: f.time, slot: f.slot, out: c.out, in: c.in }) })
        break
      case 'transfer_in':
        events.push({ ...base, kind: 'transfer_in', asset: c.asset, entered: mine(c.asset.mint) })
        if (c.fee > 0n) events.push({ ...base, kind: 'fee', asset: { mint: SOL, raw: c.fee } })
        break
      case 'transfer_out':
        events.push({ ...base, kind: 'transfer_out', asset: c.asset, solCost: c.fee, answer, valuation: answer === 'payment' ? valuate({ signature: f.signature, time: f.time, slot: f.slot, out: c.asset, in: c.asset }) : undefined })
        break
      case 'fee':
        events.push({ ...base, kind: 'fee', asset: { mint: SOL, raw: c.lamports } })
        break
      case 'review':
        events.push({ ...base, kind: 'review', deltas: c.deltas, detail: c.detail, solCost: c.solCost, answer, entered: Object.fromEntries(c.deltas.flatMap((d) => (mine(d.mint) ? [[d.mint, mine(d.mint)!]] : []))) })
        break
    }
  })
  return events
}
