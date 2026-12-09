import { Decimal } from 'decimal.js'
import type { Disposal, LedgerEvent, Lot, LotUse, Reason, ReviewItem } from './types.ts'
import { SOL } from './types.ts'

export type Ledger = { disposals: Disposal[]; reviews: ReviewItem[]; lots: Map<string, Lot[]> }

const toDec = (n: bigint) => new Decimal(n.toString())

/**
 * FIFO in USD. NRS circular 2026/21: 9.1.2 (USD cost and proceeds), 9.3.2 (a swapped-in token costs
 * the USD value of what was given up), 9.3.3(3) (FIFO), 9.1.1(2) (stablecoins against their peg).
 * Pure: the same events always give the same ledger, so re-importing cannot double count.
 */
export function buildLedger(input: LedgerEvent[], stablecoins: ReadonlySet<string>): Ledger {
  const lots = new Map<string, Lot[]>()
  const disposals: Disposal[] = []
  const reviews: ReviewItem[] = []

  const seen = new Set<string>()
  const events = input
    .filter((e) => {
      const key = e.kind === 'gap' ? `${e.signature}:gap:${e.mint}` : `${e.signature}:${e.kind}`
      return seen.has(key) ? false : (seen.add(key), true)
    })
    // A gap is detected before its transaction runs, so it sorts ahead of it.
    .sort((a, b) => a.slot - b.slot || a.order - b.order || Number(b.kind === 'gap') - Number(a.kind === 'gap'))

  const queue = (mint: string) => lots.get(mint) ?? (lots.set(mint, []), lots.get(mint)!)

  const add = (e: LedgerEvent, mint: string, raw: bigint, costUsd: Decimal | null, basis: Lot['basis'], issue?: Reason) => {
    if (raw <= 0n) return
    queue(mint).push({ id: `${e.signature}:${mint}`, mint, acquiredAt: e.time, signature: e.signature, raw, costUsd: issue ? null : costUsd, basis, issue })
  }

  /** Take from the front of the queue. Returns what was used and any quantity the history cannot explain. */
  const take = (mint: string, raw: bigint): { uses: LotUse[]; short: bigint } => {
    const q = queue(mint)
    const uses: LotUse[] = []
    let left = raw
    while (left > 0n && q.length) {
      const lot = q[0]!
      const n = lot.raw < left ? lot.raw : left
      // The last slice takes the exact remainder so cost is never lost to rounding.
      const cost = lot.costUsd === null ? null : n === lot.raw ? lot.costUsd : lot.costUsd.mul(toDec(n)).div(toDec(lot.raw))
      uses.push({ lotId: lot.id, signature: lot.signature, acquiredAt: lot.acquiredAt, raw: n, costUsd: cost, basis: lot.basis, issue: lot.issue })
      lot.raw -= n
      if (lot.costUsd !== null && cost !== null) lot.costUsd = lot.costUsd.sub(cost)
      left -= n
      if (lot.raw === 0n) q.shift()
    }
    return { uses, short: left }
  }

  /** An unexplained movement may have consumed different lots, so the survivors can't be relied on. */
  const taint = (mint: string, reason: Reason) => {
    for (const lot of queue(mint)) {
      lot.issue ??= reason
      lot.costUsd = null
    }
  }

  for (const e of events) {
    switch (e.kind) {
      case 'swap': {
        const { uses, short } = take(e.out.mint, e.out.raw)
        const stable = stablecoins.has(e.out.mint)
        const issues = new Set<Reason>()
        const proceeds = e.valuation.ok ? e.valuation.usd : null
        let cost: Decimal | null = null
        if (stable) {
          cost = proceeds // measured against the peg, normally nil
        } else {
          for (const u of uses) if (u.issue) issues.add(u.issue)
          if (short > 0n) issues.add('MISSING_OPENING_LOTS')
          if (issues.size === 0) cost = uses.reduce((s, u) => s.add(u.costUsd!), new Decimal(0))
        }
        if (proceeds === null) issues.add('NO_PRICE')
        const done = proceeds !== null && cost !== null
        disposals.push({
          id: `${e.signature}:${e.out.mint}`, signature: e.signature, time: e.time, mint: e.out.mint, raw: e.out.raw, received: e.in,
          stablecoin: stable, valuation: e.valuation, proceedsUsd: proceeds, costUsd: cost,
          resultUsd: done ? proceeds.sub(cost!) : null, lots: uses, issues: [...issues],
        })
        // 9.3.2: the new lot's cost depends on the value given up, not on whether the old lot was known.
        add(e, e.in.mint, e.in.raw, proceeds, proceeds ? 'swap' : 'unknown', proceeds ? undefined : 'NO_PRICE')
        if (e.solCost) take(SOL, e.solCost)
        break
      }
      case 'transfer_in':
        if (e.attestedCostUsd) add(e, e.asset.mint, e.asset.raw, e.attestedCostUsd, 'attested')
        else {
          add(e, e.asset.mint, e.asset.raw, null, 'unknown', 'UNKNOWN_BASIS_INBOUND')
          // A dollar stablecoin is measured against its peg, so its cost never needs explaining.
          if (!stablecoins.has(e.asset.mint)) reviews.push({ signature: e.signature, time: e.time, reason: 'UNKNOWN_BASIS_INBOUND', mints: [e.asset.mint], detail: 'Received by transfer. What it cost is not on this wallet.' })
        }
        break
      case 'transfer_out':
        take(e.asset.mint, e.asset.raw)
        taint(e.asset.mint, 'EARLIER_UNRESOLVED')
        if (e.solCost) take(SOL, e.solCost)
        reviews.push({ signature: e.signature, time: e.time, reason: 'TRANSFER_OUT', mints: [e.asset.mint], detail: 'Sent out. This could be your own wallet, a payment or a gift.' })
        break
      case 'fee':
        take(e.asset.mint, e.asset.raw)
        break
      case 'gap':
        if (e.delta > 0n) add(e, e.mint, e.delta, null, 'unknown', e.opening ? 'MISSING_OPENING_LOTS' : 'HISTORY_GAP')
        else {
          take(e.mint, -e.delta)
          taint(e.mint, 'HISTORY_GAP')
        }
        reviews.push({ signature: e.signature, time: e.time, reason: e.opening ? 'MISSING_OPENING_LOTS' : 'HISTORY_GAP', mints: [e.mint], detail: e.opening ? 'Already held before the earliest transaction retrieved.' : 'The balance on chain does not match the history retrieved.' })
        break
      case 'review':
        for (const d of e.deltas) {
          if (d.delta > 0n) add(e, d.mint, d.delta, null, 'unknown', 'EARLIER_UNRESOLVED')
          else if (d.delta < 0n) {
            take(d.mint, -d.delta)
            taint(d.mint, 'EARLIER_UNRESOLVED')
          }
        }
        if (e.solCost) take(SOL, e.solCost)
        reviews.push({ signature: e.signature, time: e.time, reason: 'UNSUPPORTED_ACTIVITY', mints: e.deltas.map((d) => d.mint), detail: e.detail })
        break
    }
  }
  return { disposals, reviews, lots }
}
