import { Decimal } from 'decimal.js'
import { lagosDate } from '../engine/fx.ts'
import { validDate, type Entry } from './entered.ts'

/** One line of an exchange's own record. */
export type Trade = { id: string; side: 'buy' | 'sell'; symbol: string; amount: Decimal; paid: Decimal; currency: 'USD' | 'NGN'; at: number; /** the file gave a time, not only a date */ timed: boolean }
export type Read = { trades: Trade[]; skipped: { line: number; why: string }[]; /** 05/03/2026 read as 5 March */ dayFirst: boolean }

export function rows(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '')
  const top = t.slice(0, 2000)
  const sep = [',', ';', '\t'].map((s) => [s, top.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const out: string[][] = [[]]
  let cell = ''
  let quoted = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') (cell += '"', i++)
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === sep || c === '\n') {
      out.at(-1)!.push(cell.trim())
      cell = ''
      if (c === '\n') out.push([])
    } else if (c !== '\r') cell += c
  }
  out.at(-1)!.push(cell.trim())
  if (quoted) throw new Error('A quoted field was not closed. Export the file again or use the template.')
  return out.filter((r) => r.some(Boolean))
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
// Most specific first. Exchanges name the same column differently.
const NAMES = {
  date: ['dateutc', 'timeutc', 'timestamputc', 'datetimeutc', 'filledtime', 'tradetime', 'tradecreatedat', 'transactiontime', 'ordertime', 'createdtime', 'createtime', 'createdat', 'datetime', 'timestamp', 'date', 'time'],
  side: ['side', 'direction', 'ordertype', 'transactiontype', 'type'],
  pair: ['pair', 'spotpairs', 'tradingpair', 'market', 'instrument', 'symbol', 'pairs'],
  asset: ['asset', 'assettype', 'token', 'coin', 'crypto', 'cryptocurrency', 'basecurrency', 'baseasset'],
  quote: ['quotecurrency', 'quoteasset', 'fiattype', 'fiat', 'paidin', 'paymentcurrency', 'currency'],
  total: ['totalpaid', 'youpaid', 'totalprice', 'filledvalue', 'funds', 'total', 'paid', 'cost', 'turnover', 'ordervalue', 'fiatamount', 'value'],
  amount: ['executed', 'filledquantity', 'filledqty', 'executedqty', 'amountbought', 'coinamount', 'cryptoamount', 'quantity', 'qty', 'size', 'filled', 'amount'],
  price: ['averageprice', 'avgprice', 'filledprice', 'price'],
  fee: ['tradingfee', 'fee', 'fees', 'commission'],
  feein: ['feecurrency', 'feecoin', 'feeasset'],
  status: ['status', 'orderstatus'],
} as const
type Column = keyof typeof NAMES

const QUOTES = ['FDUSD', 'USDT', 'USDC', 'BUSD', 'TUSD', 'NGNT', 'NGN', 'USD', 'DAI', 'EUR', 'BTC', 'ETH', 'BNB', 'SOL']
const DOLLARS = new Set(['USD', 'USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'DAI'])
const money = (q: string): 'USD' | 'NGN' | null => (DOLLARS.has(q) ? 'USD' : q === 'NGN' || q === 'NGNT' ? 'NGN' : null)
const split = (pair: string): [string, string] | null => {
  const p = pair.toUpperCase().trim()
  const parts = p.split(/[-_/ ]+/)
  if (parts.length >= 2) return [parts[0]!, parts[1]!]
  const q = QUOTES.find((x) => p.endsWith(x) && p.length > x.length)
  return q ? [p.slice(0, -q.length), q] : null
}
/** "1,500.5 USDT" is a number and a unit. */
const value = (s: string | undefined): { n: Decimal; unit: string } | null => {
  const m = /^([₦$])?\s*(-?[\d,]*\.?\d+(?:e-?\d+)?)\s*([A-Za-z]{2,12})?$/i.exec((s ?? '').trim())
  if (!m) return null
  return { n: new Decimal(m[2]!.replace(/,/g, '')), unit: (m[3] ?? (m[1] === '₦' ? 'NGN' : m[1] === '$' ? 'USD' : '')).toUpperCase() }
}

function when(s: string, zone: number, dayFirst: boolean): { at: number; timed: boolean } | null {
  const t = s.trim()
  if (/^\d{10}$/.test(t)) return { at: Number(t), timed: true }
  if (/^\d{13}$/.test(t)) return { at: Number(t) / 1000, timed: true }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2}:?\d{2}$/.test(t)) {
    if (!validDate(t.slice(0, 10)) || Number(t.slice(11, 13)) > 23 || Number(t.slice(14, 16)) > 59 || Number(t.slice(17, 19).replace(/\D.*/, '') || 0) > 59 || !Number.isFinite(Date.parse(t))) return null
    return { at: Math.floor(Date.parse(t) / 1000), timed: true }
  }
  const m = /^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[T ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([AP]M)?\s*(Z|UTC)?)?\s*$/i.exec(t)
  if (!m) return null
  let [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (m[1]!.length < 4 && m[3]!.length === 4) [y, mo, d] = dayFirst ? [d, mo, y] : [d, y, mo]
  else if (m[1]!.length === 2) y += 2000 // Binance writes 26-03-05
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const timed = m[4] !== undefined
  let h = Number(m[4] ?? 11)
  if (h > (m[7] ? 12 : 23) || (m[7] && h < 1) || Number(m[5] ?? 0) > 59 || Number(m[6] ?? 0) > 59) return null
  if (m[7]) h = (h % 12) + (/p/i.test(m[7]) ? 12 : 0)
  const utc = Date.UTC(y, mo - 1, d, h, Number(m[5] ?? 0), Number(m[6] ?? 0)) / 1000
  const check = new Date(Date.UTC(y, mo - 1, d))
  if (check.getUTCDate() !== d) return null
  return { at: timed && !m[8] ? utc - zone * 3600 : utc, timed }
}

/** Finds the header row and what each column is. Reads the file here: it is never sent anywhere. */
export function readTrades(text: string, zone: number): Read {
  if (!Number.isInteger(zone) || zone < -12 || zone > 14) throw new Error('Choose a valid file timezone.')
  const all = rows(text)
  const find = (head: string[], c: Column) => {
    for (const n of NAMES[c]) {
      const i = head.indexOf(n)
      if (i >= 0) return i
    }
    return -1
  }
  const at = all.slice(0, 30).findIndex((r) => {
    const h = r.map(plain)
    return find(h, 'date') >= 0 && find(h, 'amount') >= 0 && (find(h, 'pair') >= 0 || find(h, 'asset') >= 0)
  })
  if (at < 0) throw new Error('Offset couldn’t find the columns it needs: a date, a token, how much, and what you paid.')
  const head = all[at]!.map(plain)
  const body = all.slice(at + 1)
  if (body.length > 10000) throw new Error('This file has more than 10,000 rows. Split it into smaller files before importing.')
  const col = Object.fromEntries((Object.keys(NAMES) as Column[]).map((c) => [c, find(head, c)])) as Record<Column, number>
  // The buy or sell column is the one that says so. "Order type" is Limit or Market on some exchanges.
  const sides = head.map((h, i) => [h, i] as const).filter(([h, i]) => (NAMES.side as readonly string[]).includes(h) && body.some((r) => /^(buy|sell|bought|sold)/i.test(r[i] ?? '')))
  col.side = sides[0]?.[1] ?? -1
  // Where one column is what filled, a plain "Amount" is the money.
  if (col.total < 0 && head.includes('amount') && col.amount !== head.indexOf('amount')) col.total = head.indexOf('amount')
  const dayFirst = !body.some((r) => /^\d{1,2}[-/.](1[3-9]|2\d|3[01])[-/.]\d{4}/.test(r[col.date] ?? ''))
  const out: Read = { trades: [], skipped: [], dayFirst }
  const occurrences = new Map<string, number>()
  body.forEach((r, i) => {
    const line = at + 2 + i
    const get = (c: Column) => (col[c] >= 0 ? (r[col[c]] ?? '') : '')
    const skip = (why: string) => void out.skipped.push({ line, why })
    if (col.status >= 0 && get('status') && !/^(partially )?(completed?|filled|success(ful)?|done|finished|closed)/i.test(get('status'))) return skip('Not a completed trade')
    const t = when(get('date'), zone, dayFirst)
    if (!t) return skip('No date Offset can read')
    const amt = value(get('amount'))
    if (!amt || amt.n.lte(0)) return skip('No amount')
    const pair = col.pair >= 0 ? split(get('pair')) : null
    const total = value(get('total'))
    const symbol = (pair?.[0] || get('asset') || (col.pair >= 0 ? get('pair') : '')).toUpperCase().replace(/^\$/, '').trim()
    const quote = (pair?.[1] || get('quote') || total?.unit || '').toUpperCase().trim()
    const currency = money(quote === '₦' ? 'NGN' : quote === '$' ? 'USD' : quote)
    if (!symbol) return skip('No token named')
    if (!currency) return skip(quote ? `Paid in ${quote.slice(0, 8)}, which has no dollar amount here` : 'Doesn’t say if it was naira or dollars')
    const price = value(get('price'))
    let paid = total?.n ?? (price ? price.n.mul(amt.n) : null)
    if (!paid || paid.lte(0)) return skip('Doesn’t say what you paid')
    const side = col.side < 0 ? 'buy' : /^(buy|bought)/i.test(get('side')) ? 'buy' : /^(sell|sold)/i.test(get('side')) ? 'sell' : null
    if (!side) return skip('Not a purchase or a sale')
    let amount = amt.n
    const fee = value(get('fee'))
    if (side === 'buy' && fee?.n.gt(0)) {
      const unit = (fee.unit || get('feein')).toUpperCase()
      if (unit === quote) paid = paid.add(fee.n)
      else if (unit === symbol && fee.n.lt(amount)) amount = amount.sub(fee.n)
    }
    // The same line gives the same id, so reading a file twice can't count it twice.
    const same = `${t.at}:${symbol}:${side}:${amount}:${paid}:${currency}`
    const n = occurrences.get(same) ?? 0
    occurrences.set(same, n + 1)
    out.trades.push({ id: `${same}#${n}`, side, symbol, amount, paid, currency, at: t.at, timed: t.timed })
  })
  return out
}

export type Gap = { key: string; mint: string; symbol: string; decimals: number; time: number; left: Decimal }
export type Match = { entries: Entry[]; /** tokens bought that match no deposit */ unused: string[]; /** two different tokens share this name here */ unclear: string[] }

/**
 * Fills deposits from an exchange's record: oldest purchase first, never one made after the deposit
 * arrived. What the file says was sold on the exchange uses up the oldest purchases too.
 */
export function match(trades: Trade[], gaps: Gap[], had: Entry[]): Match {
  const entries: Entry[] = []
  const unused: string[] = []
  const unclear: string[] = []
  for (const symbol of [...new Set(trades.map((t) => t.symbol))]) {
    const mine = gaps.filter((g) => g.symbol.toUpperCase() === symbol)
    if (!mine.length) {
      if (trades.some((t) => t.symbol === symbol && t.side === 'buy')) unused.push(symbol)
      continue
    }
    if (new Set(mine.map((g) => g.mint)).size > 1) {
      unclear.push(symbol)
      continue
    }
    const pool = trades.filter((t) => t.symbol === symbol && t.side === 'buy').sort((a, b) => a.at - b.at).map((t) => ({ t, left: t.amount }))
    // Replaying a file must consume earlier matched withdrawals at their original time, not
    // before replaying exchange sales (which would consume the same purchases twice).
    const prior = had.flatMap(e => {
      const p = pool.find(p => e.id.startsWith(`file:${p.t.id}:`))
      if (!p) return []
      const gap = gaps.find(g => g.key === e.key)
      return [{ at: gap?.time ?? p.t.at, run: () => { p.left = Decimal.max(0, p.left.sub(e.amount)) } }]
    })
    const draw = (want: Decimal, until: number, put?: (t: Trade, n: Decimal) => Decimal) => {
      let need = want
      for (const p of pool) {
        if (need.lte(0)) return
        if (p.left.lte(0) || p.t.at > until) continue
        const n = Decimal.min(p.left, need)
        const took = put ? put(p.t, n) : n
        p.left = p.left.sub(took)
        need = need.sub(took)
      }
    }
    const steps = [
      ...prior,
      ...trades.filter((t) => t.symbol === symbol && t.side === 'sell').map((t) => ({ at: t.at, run: () => draw(t.amount, t.at) })),
      ...mine.map((g) => ({ at: g.time, run: () => draw(g.left, g.time, (t, n) => {
        const amount = n.toDecimalPlaces(g.decimals, Decimal.ROUND_DOWN)
        if (amount.lte(0)) return new Decimal(0)
        const clock = new Date((t.at + 3600) * 1000).toISOString().slice(11, 16)
        const id = `file:${t.id}:${g.key}`
        if (had.some(e => e.id === id) || entries.some(e => e.id === id)) return new Decimal(0)
        const cost = t.paid.mul(amount).div(t.amount)
        entries.push({ id, key: g.key, date: lagosDate(t.at), time: t.timed ? clock : undefined, amount: amount.toFixed(), paid: cost.toFixed(), currency: t.currency, source: 'exchange file' })
        return amount
      }) })),
    ].sort((a, b) => a.at - b.at)
    for (const s of steps) s.run()
    if (!entries.some((e) => mine.some((g) => g.key === e.key))) unused.push(symbol)
  }
  return { entries, unused, unclear }
}
export const TEMPLATE = 'Date,Token,Amount bought,Total paid,Currency\r\n'
