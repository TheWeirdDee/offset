import type { Decimal } from 'decimal.js'
import type { ReactNode } from 'react'
import { AWAITING, ngn, usd } from '@/lib/words.ts'

const tone = (d: Decimal) => (d.isZero() ? '' : d.isNeg() ? 'loss' : 'gain')
/** The only way a naira result reaches the screen. Null prints words, never ₦0. */
export function Naira({ value, waiting, dp }: { value: Decimal | null; waiting?: boolean; dp?: number }) {
  if (value === null) return <span className={waiting ? 'wait' : 'quiet'}>{waiting ? AWAITING : 'Not known'}</span>
  return <span className={`num ${tone(value)}`}>{ngn(value, dp)}</span>
}
export function Dollars({ value, plain }: { value: Decimal | null; plain?: boolean }) {
  if (value === null) return <span className="quiet">Not known</span>
  return <span className={`num ${plain ? '' : tone(value)}`}>{usd(value)}</span>
}
export const Credit = () => (
  <p className="credit">
    <a href="https://www.coingecko.com/en/api/">Data by Coingecko API</a>
  </p>
)
export const Out = ({ href, children }: { href: string; children: ReactNode }) => !href ? <span className="quiet">Example, not on Solana</span> : (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
    <span className="sr"> (opens in a new tab)</span>
  </a>
)
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  )
}
