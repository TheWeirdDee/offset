import { Decimal } from 'decimal.js'
import type { Reason } from '../engine/types.ts'
import type { Tokens } from './tokens.ts'

export const REPORT_YEAR = 2026
export const AWAITING = 'Awaiting exchange-rate review'

/** Short name, and what it means in a sentence. */
export const REASON: Record<Reason, [string, string]> = {
  UNKNOWN_BASIS_INBOUND: ['Cost not known', 'Some of what you sold arrived by transfer, so this wallet doesn’t show what you paid for it.'],
  MISSING_OPENING_LOTS: ['Cost not known', 'You sold some that was already here before the earliest transaction Offset could find.'],
  HISTORY_GAP: ['History missing', 'The balance on Solana changed in a way none of the transactions Offset found explain.'],
  EARLIER_UNRESOLVED: ['Earlier activity unclear', 'Tokens left this wallet before this sale, and Offset doesn’t know why. Say what happened on the Gaps page.'],
  ENTERED_FX: ['Your naira cost needs a rate', 'You entered a naira cost for a date with no official exchange rate. Enter what you paid in dollars instead.'],
  NO_PRICE: ['No price found', 'CoinGecko has no price close enough to the moment of this trade.'],
  FX_NOT_PUBLISHED: [AWAITING, 'The Central Bank published no dollar rate for this date, usually because it was a weekend or holiday.'],
  FX_NOT_FINAL: [AWAITING, 'This happened today, and today’s official rate isn’t final yet. Check again tomorrow.'],
  FX_CONFLICT: [AWAITING, 'The Central Bank lists two different dollar rates for this date.'],
  TRANSFER_OUT: ['Sent out', 'This could be your own wallet, a payment or a gift. Offset doesn’t treat it as a sale.'],
  UNSUPPORTED_ACTIVITY: ['Not a plain trade', 'Offset only works out plain swaps. This looks like something else, such as lending, staking or a liquidity pool.'],
}

export function amount(raw: bigint, decimals: number): string {
  const d = new Decimal(raw.toString()).div(new Decimal(10).pow(decimals))
  const p = d.abs().gte(1000) ? 0 : d.abs().gte(1) ? 4 : 8
  if (!d.isZero() && d.abs().lt('0.00000001')) return 'under 0.00000001'
  const [int, frac] = d.toDecimalPlaces(p, Decimal.ROUND_DOWN).toFixed().split('.')
  return int!.replace(/\B(?=(\d{3})+$)/g, ',') + (frac ? `.${frac}` : '')
}
const money = (sign: string) => (d: Decimal, dp = 2) => {
  const r = d.toDecimalPlaces(dp, Decimal.ROUND_HALF_EVEN)
  if (r.isZero() && !d.isZero()) return `under ${sign}${dp ? '0.01' : '1'}`
  return `${r.isNeg() && !r.isZero() ? '−' : ''}${sign}${r.abs().toFixed(dp).replace(/\B(?=(\d{3})+(\.|$))/g, ',')}`
}
export const usd = money('$')
/** Takes a Decimal only. A missing naira figure has no number to print. */
export const ngn = money('₦')

export const tokenName = (tokens: Tokens, mint: string) => tokens[mint]?.symbol?.trim().slice(0, 14) || `${mint.slice(0, 4)}…${mint.slice(-4)}`
export const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`
const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', ...o })
export const day = (t: number) => part({ day: 'numeric', month: 'short', year: 'numeric' }).format(t * 1000)
export const moment = (t: number) => `${part({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(t * 1000)} Lagos time`
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`
/** The example's trades are made up, so they have no transaction to open. */
export const txLink = (s: string) => (s.startsWith('example') ? '' : `https://solscan.io/tx/${s}`)
export const EXAMPLE = 'example'
export const walletName = (a: string) => (a === EXAMPLE ? 'Example' : short(a))

/** Days left in the reporting year, counted in Lagos. */
export function daysLeft(now: number): number | null {
  const d = Math.ceil((Date.UTC(REPORT_YEAR + 1, 0, 1) / 1000 - 3600 - now) / 86400)
  return d > 0 && d <= 366 ? d : null
}
