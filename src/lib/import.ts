import { Decimal } from 'decimal.js'
import { gapAccounts, type TxFact } from '../engine/history.ts'
import { mergeFacts } from '../engine/merge.ts'
import { SOL, type Valuation } from '../engine/types.ts'
import type { CgPage, CgTrade } from '../server/coingecko.ts'
import type { PriceAsk, WireValuation } from '../server/prices.ts'
import type { Sig } from '../server/rpc.ts'
import { KNOWN, STABLECOINS, type Tokens } from './tokens.ts'

/** Where data comes from: the app's own API in the browser, direct calls in scripts. */
export type Source = {
  signatures(address: string, before?: string, /** refuse programs and tokens */ check?: boolean): Promise<Sig[]>
  walletPage(kind: 'transfers' | 'trades', address: string, from: number, to: number, cursor?: string): Promise<CgPage>
  facts(address: string, signatures: string[]): Promise<{ facts: TxFact[]; missing: string[] }>
  prices(asks: PriceAsk[]): Promise<WireValuation[]>
}
export type Progress = { step: 'find' | 'coingecko' | 'read' | 'repair' | 'price' | 'done'; done: number; total: number }
export type Imported = {
  version: 2
  address: string
  /** more wallets of the same person, read along with it */
  others?: string[]
  fxRetrievedAt?: number
  fxSavedAt?: number
  importedAt: number
  facts: TxFact[]
  valuations: Record<string, WireValuation>
  tokens: Tokens
  earliest: number | null
  /** older activity exists that was not read */
  truncated: boolean
  unread: number
  /** transactions only CoinGecko knew about */
  fromCoinGecko: number
  /** unsolicited deposits of tokens this wallet never sold */
  drops: number
  coingecko: 'ok' | string
  /** every place the reading stopped short. Absent on readings made before this was kept. */
  limits?: Limit[]
}
/** Somewhere a limit was reached, so something could be missing. `n` is how many times. */
export type Limit = { kind: 'older' | 'unread' | 'pages' | 'windows' | 'accounts' | 'signatures' | 'deposits'; n: number }

const DAY = 86400
export const MAX_TX = 3000
const MAX_PAGES = 60
const MAX_DEPOSITS = 600
const MAX_ACCOUNTS = 60
const MAX_REPAIR = 600
const START_2026 = Date.UTC(2026, 0, 1) / 1000 - 3600 // Lagos midnight

/** Windows of at most 30 days that share an edge, so nothing falls between two of them. */
export function windows(from: number, to: number): [number, number][] {
  const out: [number, number][] = []
  const lo = Math.floor(from / 60) * 60
  for (let hi = Math.floor(to / 60) * 60; hi > lo; hi -= 30 * DAY) out.push([Math.max(hi - 30 * DAY, lo), hi])
  return out
}

/**
 * The dollar value CoinGecko recorded for this trade. A routed swap is several hops, so only the hops
 * that start from the token sold (or end at the token bought) count, and they must add up to the
 * quantity the chain shows.
 */
export function tradeValue(trades: CgTrade[], out: { mint: string; amount: Decimal }, inn: { mint: string; amount: Decimal }): { usd: Decimal; pool: string; at: number } | null {
  for (const [mint, amount, side] of [[out.mint, out.amount, 'from'], [inn.mint, inn.amount, 'to']] as const) {
    const hops = trades.filter((t) => t[side] === mint)
    if (!hops.length) continue
    const qty = hops.reduce((s, t) => s.add(side === 'from' ? t.fromAmount : t.toAmount), new Decimal(0))
    if (qty.sub(amount).abs().gt(amount.mul('0.02'))) continue
    const usd = hops.reduce((s, t) => s.add(t.usd), new Decimal(0))
    if (usd.isFinite() && usd.gt(0)) return { usd, pool: hops[0]!.pool, at: hops[0]!.time }
  }
  return null
}

export const TRADE_RECORD = 'CoinGecko trade record'
const message = (e: unknown) => (e instanceof Error ? e.message : 'CoinGecko is not available')

export async function runImport(address: string, src: Source, now: number, onProgress: (p: Progress) => void, prior?: Pick<Imported, 'facts' | 'valuations'>, onRead?: (facts: TxFact[]) => void): Promise<Imported> {
  const order = new Map<string, number>() // rank among same-slot transactions
  const tokens: Tokens = { ...KNOWN }
  let truncated = false
  const limits = new Map<Limit['kind'], number>()
  const hit = (kind: Limit['kind'], n = 1) => limits.set(kind, (limits.get(kind) ?? 0) + n)

  // 1. Every transaction that names the wallet.
  const sigs: Sig[] = []
  for (let before: string | undefined; ; before = sigs.at(-1)!.signature) {
    onProgress({ step: 'find', done: sigs.length, total: 0 })
    const page = await src.signatures(address, before, !before)
    sigs.push(...page)
    if (page.length < 1000) break
    if (sigs.length >= MAX_TX) {
      truncated = true
      break
    }
  }
  sigs.forEach((s, i) => order.set(s.signature, -i))

  // 2. CoinGecko: trade values, names, and token deposits that never name the wallet.
  const trades = new Map<string, CgTrade>()
  const extra = new Map<string, Set<string>>() // signature -> every token it moved
  const note = (signature: string, mint: string) => {
    if (!order.has(signature)) extra.set(signature, (extra.get(signature) ?? new Set()).add(mint))
  }
  let coingecko: Imported['coingecko'] = 'ok'
  const oldest = Math.min(sigs.at(-1)?.time || now, START_2026)
  const jobs = windows(oldest, now).flatMap(([a, b]) => (['trades', 'transfers'] as const).map((k) => [k, a, b] as const))
  let next = 0
  let finished = 0
  const coingeckoWorker = async () => {
    while (next < jobs.length) {
      const [kind, a, b] = jobs[next++]!
      let cursor: string | undefined
      try {
        for (let pages = 0; ; pages++) {
          if (pages >= MAX_PAGES) {
            hit('pages')
            break
          }
          const p = await src.walletPage(kind, address, a, b, cursor)
          for (const t of p.trades) {
            trades.set(t.id, t)
            note(t.signature, t.from)
            note(t.signature, t.to)
          }
          for (const s of p.signatures) note(s.signature, s.mint)
          Object.assign(tokens, p.tokens)
          if (!p.next) break
          cursor = p.next
        }
      } catch (e) {
        if (b > now - 4 * 365 * DAY) throw e
        hit('windows') // CoinGecko can't go back that far. Everything newer still counts.
      }
      onProgress({ step: 'coingecko', done: ++finished, total: jobs.length })
    }
  }
  try {
    await Promise.all([1, 2, 3, 4].map(coingeckoWorker))
  } catch (e) {
    next = jobs.length
    coingecko = message(e)
  }

  // 3. Read each transaction from Solana.
  // A refresh keeps what it already read, so a transaction can only ever be counted once.
  const facts = new Map<string, TxFact>(prior?.facts.map((f) => [f.signature, f]))
  const unread = new Set<string>()
  const read = async (asked: string[], step: 'read' | 'repair') => {
    const total = asked.filter((s) => !facts.has(s)).length
    let failure: unknown
    // A busy endpoint drops some. Ask again for those before giving up on them.
    for (let round = 0; round < 4; round++) {
      const list = asked.filter((s) => !facts.has(s))
      if (!list.length) break
      const batches = Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10))
      let i = 0
      onProgress({ step, done: total - list.length, total })
      const worker = async () => {
        while (i < batches.length) {
          const b = batches[i++]!
          try {
            for (const f of (await src.facts(address, b)).facts) facts.set(f.signature, f)
          } catch (e) {
            failure = e
          }
          onRead?.([...facts.values()])
          onProgress({ step, done: total - list.filter((s) => !facts.has(s)).length, total })
        }
      }
      await Promise.all([worker(), worker()])
    }
    const left = asked.filter((s) => !facts.has(s))
    if (failure && total && left.length === total) throw failure // nothing came back at all
    for (const s of asked) unread.delete(s)
    for (const s of left) unread.add(s)
  }
  await read([...order.keys()].slice(0, MAX_TX), 'read')
  // Wallets collect thousands of unsolicited token drops. One matters only if that token ever left.
  let wanted: string[] = []
  let room = MAX_DEPOSITS
  for (let pass = 0; pass < 3; pass++) {
    const spent = new Set<string>()
    for (const f of facts.values()) for (const a of f.accounts) if (a.post < a.pre) spent.add(a.mint)
    wanted = [...extra].filter(([, mints]) => [...mints].some((m) => spent.has(m))).map(([s]) => s)
    const toRead = wanted.filter((s) => !facts.has(s) && !unread.has(s))
    if (!toRead.length) break
    const now = toRead.slice(0, room)
    room -= now.length
    if (now.length) await read(now, 'read')
    for (const s of toRead.slice(now.length)) unread.add(s) // the next update carries on from here
    if (toRead.length > now.length) hit('deposits', toRead.length - now.length)
  }
  const sorted = () => [...facts.values()].sort((a, b) => a.slot - b.slot || (order.get(a.signature) ?? 1) - (order.get(b.signature) ?? 1))

  // 4. A balance that jumped means a missed transaction. Ask that token account directly.
  const jumped = [...gapAccounts(sorted())].filter((a) => a !== address)
  const gaps = jumped.slice(0, MAX_ACCOUNTS)
  if (jumped.length > gaps.length) hit('accounts', jumped.length - gaps.length)
  const found = new Set<string>()
  for (const [i, account] of gaps.entries()) {
    onProgress({ step: 'repair', done: i, total: gaps.length })
    // One account that won't answer isn't worth losing the whole reading for. Its gap stays flagged.
    let before: string | undefined
    for (let page = 0; ; page++) {
      const got = await src.signatures(account, before).catch(() => null)
      if (!got || page >= 5) {
        hit('signatures')
        break
      }
      for (const s of got) if (!facts.has(s.signature) && !unread.has(s.signature)) found.add(s.signature)
      if (got.length < 1000) break
      before = got.at(-1)!.signature
    }
  }
  if (found.size) await read([...found].slice(0, MAX_REPAIR), 'repair')
  for (const s of [...found].slice(MAX_REPAIR)) unread.add(s)

  // 5. Price each swap.
  const all = sorted()
  for (const f of all) for (const [m, d] of Object.entries(f.decimals)) tokens[m] ??= { symbol: '', name: '', decimals: d }
  const bySig = new Map<string, CgTrade[]>()
  for (const t of trades.values()) bySig.set(t.signature, [...(bySig.get(t.signature) ?? []), t])
  const valuations: Imported['valuations'] = {}
  const asks: PriceAsk[] = []
  for (const f of all) {
    if (f.what.kind !== 'swap') continue
    const leg = (x: { mint: string; raw: bigint }) => ({ mint: x.mint, raw: x.raw.toString(), decimals: f.decimals[x.mint] ?? tokens[x.mint]?.decimals ?? 0 })
    const out = leg(f.what.out)
    const inn = leg(f.what.in)
    const amount = (l: typeof out) => new Decimal(l.raw).div(new Decimal(10).pow(l.decimals))
    const dollar = [out, inn].find((l) => STABLECOINS.has(l.mint))
    if (dollar) {
      valuations[f.signature] = { ok: true, usd: amount(dollar).toString(), source: `${tokens[dollar.mint]?.symbol ?? 'Stablecoin'} amount at $1`, observedAt: f.time, granularity: 'this transaction' }
      continue
    }
    const had = prior?.valuations[f.signature]
    if (had?.ok && had.source !== 'CoinGecko pool price') { // that older kind could close after the trade
      valuations[f.signature] = had
      continue
    }
    const t = tradeValue(bySig.get(f.signature) ?? [], { mint: out.mint, amount: amount(out) }, { mint: inn.mint, amount: amount(inn) })
    if (t) valuations[f.signature] = { ok: true, usd: t.usd.toString(), source: TRADE_RECORD, observedAt: t.at, granularity: 'this trade', ref: t.pool }
    else asks.push({ signature: f.signature, time: f.time, legs: [out, inn] })
  }
  let failed = 0
  for (let i = 0; i < asks.length; i += 25) {
    onProgress({ step: 'price', done: i, total: asks.length })
    const part = asks.slice(i, i + 25)
    try {
      const got = await src.prices(part)
      got.forEach((v, j) => (valuations[part[j]!.signature] = v))
    } catch (e) {
      coingecko = message(e)
      if (++failed >= 3) break // the rest stay unpriced, and say so
    }
  }
  // 6. Where CoinGecko recorded the trade and one side was SOL, its SOL price is a second opinion. Never essential.
  const second = all.flatMap((f): PriceAsk[] => {
    const v = valuations[f.signature]
    if (f.what.kind !== 'swap' || !v?.ok || v.source !== TRADE_RECORD || v.other) return []
    const sol = [f.what.out, f.what.in].find((x) => x.mint === SOL)
    return sol ? [{ signature: f.signature, time: f.time, legs: [{ mint: SOL, raw: sol.raw.toString(), decimals: 9 }] }] : []
  })
  try {
    for (let i = 0; i < second.length; i += 25) {
      const part = second.slice(i, i + 25)
      const got = await src.prices(part)
      got.forEach((o, j) => {
        const v = valuations[part[j]!.signature]
        if (v?.ok && o?.ok) valuations[part[j]!.signature] = { ...v, other: { usd: o.usd, source: o.source } }
      })
    }
  } catch {}
  if (truncated) hit('older')
  if (unread.size) hit('unread', unread.size)
  onProgress({ step: 'done', done: 1, total: 1 })
  return {
    version: 2, address, importedAt: now, facts: all, valuations, tokens, earliest: all[0]?.time ?? null, truncated, unread: unread.size,
    fromCoinGecko: wanted.filter((s) => facts.has(s)).length, drops: extra.size - wanted.length, coingecko, limits: [...limits].map(([kind, n]) => ({ kind, n })),
  }
}

const addLimits = (parts: Imported[]): Limit[] => {
  const n = new Map<Limit['kind'], number>()
  for (const l of parts.flatMap((p) => p.limits ?? [])) n.set(l.kind, (n.get(l.kind) ?? 0) + l.n)
  return [...n].map(([kind, n]) => ({ kind, n }))
}

/** Several wallets of one person as one. The first is the one being looked at. */
export function combine(parts: Imported[]): Imported {
  const [first, ...rest] = parts as [Imported, ...Imported[]]
  if (!rest.length) return first
  const add = (k: 'unread' | 'fromCoinGecko' | 'drops') => parts.reduce((n, p) => n + p[k], 0)
  const starts = parts.flatMap((p) => p.earliest ?? [])
  return {
    ...first, others: rest.map((p) => p.address), importedAt: Math.min(...parts.map((p) => p.importedAt)), facts: mergeFacts(parts.map((p) => p.facts)),
    valuations: Object.assign({}, ...parts.map((p) => p.valuations)), tokens: Object.assign({}, ...parts.map((p) => p.tokens)), earliest: starts.length ? Math.min(...starts) : null,
    truncated: parts.some((p) => p.truncated), unread: add('unread'), fromCoinGecko: add('fromCoinGecko'), drops: add('drops'), coingecko: parts.find((p) => p.coingecko !== 'ok')?.coingecko ?? 'ok', limits: addLimits(parts),
  }
}

export const revive = (v: WireValuation | undefined): Valuation =>
  !v ? { ok: false, reason: 'NO_PRICE', detail: 'Not priced yet.' } : v.ok ? { ...v, usd: new Decimal(v.usd), other: v.other && { usd: new Decimal(v.other.usd), source: v.other.source } } : v
