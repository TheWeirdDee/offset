import { Decimal } from 'decimal.js'
import { disputed, type Report, type Row } from '../engine/report.ts'
import type { Reason } from '../engine/types.ts'
import { TRADE_RECORD, type Imported, type Limit } from './import.ts'
import { plural } from './words.ts'

export type Cause = 'cost' | 'moved' | 'history' | 'entered' | 'price' | 'rate'
const OF: Partial<Record<Reason, Cause>> = {
  UNKNOWN_BASIS_INBOUND: 'cost', MISSING_OPENING_LOTS: 'cost', EARLIER_UNRESOLVED: 'moved', HISTORY_GAP: 'history', ORDER_UNCERTAIN: 'history', ENTERED_FX: 'entered', NO_PRICE: 'price',
  FX_NOT_PUBLISHED: 'rate', FX_NOT_FINAL: 'rate', FX_CONFLICT: 'rate',
}
// Explain an earlier unresolved movement before asking for downstream costs:
// its interpretation can change which purchases this sale used.
const FIRST: Cause[] = ['moved', 'cost', 'history', 'entered', 'price', 'rate']
export const CAUSE: Record<Cause, { name: string; what: string; act?: 'costs' }> = {
  cost: { name: 'Purchase cost unknown', what: 'Add the purchase records for tokens that arrived from somewhere else.', act: 'costs' },
  moved: { name: 'Earlier wallet activity needs review', what: 'Explain where tokens went before this sale; that can change which purchase costs apply.', act: 'costs' },
  history: { name: 'History is missing', what: 'A balance changed in a way Offset can’t explain.' },
  entered: { name: 'A naira cost has no rate', what: 'Enter it in dollars instead.', act: 'costs' },
  price: { name: 'No price found', what: 'CoinGecko has none close enough to the sale.' },
  rate: { name: 'No usable official naira rate', what: 'The rate may be unpublished, not final, conflicting, or missing from the available snapshot.' },
}
/** The first thing standing between a sale and the total, in the order you'd fix them. */
export const causeOf = (r: Row): Cause => {
  const had = new Set(r.excludedFor.map((x) => OF[x]))
  return FIRST.find((c) => had.has(c)) ?? 'price'
}

/** Why sales are left out, the largest cause first, and how much of their value is covered. */
export function breakdown(report: Report) {
  const trades = report.rows.filter((r) => !r.stablecoin)
  const out = new Map<Cause, number>()
  for (const r of trades) if (!r.counted) out.set(causeOf(r), (out.get(causeOf(r)) ?? 0) + 1)
  const worth = (rows: Row[]) => rows.reduce((s, r) => s.add(r.proceedsUsd ?? 0), new Decimal(0))
  return {
    causes: [...out].map(([cause, n]) => ({ cause, n })).sort((a, b) => b.n - a.n),
    /** sales' dollar value: how much is in the total, and of how much */
    inTotal: worth(trades.filter((r) => r.counted)), known: worth(trades),
    unpriced: trades.filter((r) => !r.proceedsUsd).length,
  }
}

const LIMIT: Record<Limit['kind'], (n: number) => string> = {
  older: () => 'This wallet has more transactions than Offset reads, so the oldest are missing.',
  unread: (n) => `${plural(n, 'transaction')} couldn’t be read. Update to try again.`,
  pages: (n) => `CoinGecko had more records than Offset reads in ${plural(n, 'period')}.`,
  windows: () => 'CoinGecko couldn’t go back as far as this wallet does.',
  accounts: (n) => `${plural(n, 'token account')} with missing history ${n === 1 ? 'wasn’t' : 'weren’t'} looked into.`,
  signatures: (n) => `${plural(n, 'token account')} couldn’t be followed back all the way.`,
  deposits: (n) => `${plural(n, 'deposit')} ${n === 1 ? 'is' : 'are'} still to be read. Update to carry on.`,
}
export const limits = (d: Imported): string[] => {
  const list = (d.limits ?? []).map((l) => LIMIT[l.kind](l.n))
  if (!d.limits && d.truncated) list.push(LIMIT.older(1))
  return d.coingecko === 'ok' ? list : [`${d.coingecko.replace(/\.$/, '')}, so some trades have no price.`, ...list]
}

/** What CoinGecko's data did for this result. */
export function coingeckoUse(d: Imported) {
  const swaps = d.facts.filter((f) => f.what.kind === 'swap')
  const of = { records: 0, prices: 0, dollars: 0, none: 0, checked: 0, apart: 0 }
  const distance: number[] = []
  const kinds = new Map<string, number>()
  for (const f of swaps) {
    const v = d.valuations[f.signature]
    if (!v?.ok) of.none++
    else if (v.source === TRADE_RECORD) of.records++
    else if (v.source.startsWith('CoinGecko')) {
      of.prices++
      distance.push(Math.abs(v.observedAt - f.time))
      const k = `${v.source}, ${v.granularity}`
      kinds.set(k, (kinds.get(k) ?? 0) + 1)
    } else of.dollars++
    if (v?.ok && v.other) {
      of.checked++
      if (disputed({ ...v, usd: new Decimal(v.usd), other: { usd: new Decimal(v.other.usd), source: v.other.source } })) of.apart++
    }
  }
  distance.sort((a, b) => a - b)
  return { swaps: swaps.length, ...of, deposits: d.fromCoinGecko, typical: distance.length ? Math.round(distance[Math.floor(distance.length / 2)]! / 60) : null, furthest: distance.length ? Math.round(distance.at(-1)! / 60) : null, kinds: [...kinds].sort((a, b) => b[1] - a[1]) }
}
