import type { Decimal } from 'decimal.js'

export const SOL = 'So11111111111111111111111111111111111111112'

/** Every reason a figure can be left out. Nothing is ever defaulted to zero instead. */
export type Reason =
  | 'UNKNOWN_BASIS_INBOUND' // tokens arrived by transfer, so the cost is not on this wallet's record
  | 'MISSING_OPENING_LOTS' // sold more than the retrieved history shows being acquired
  | 'ORDER_UNCERTAIN' // same-slot order across wallets could not be established
  | 'HISTORY_GAP' // the chain balance does not match the history we hold
  | 'EARLIER_UNRESOLVED' // an earlier unclassified movement may change which lots remain
  | 'ENTERED_FX' // a naira cost was typed in for a date with no official rate
  | 'NO_PRICE' // no usable USD observation
  | 'FX_NOT_PUBLISHED' // CBN published no rate for that date (weekend or holiday)
  | 'FX_NOT_FINAL' // the Lagos day is not over, so the published rate can still change
  | 'FX_CONFLICT' // CBN lists two different rates for the same date
  | 'TRANSFER_OUT' // could be an own-wallet move, a payment or a gift
  | 'UNSUPPORTED_ACTIVITY' // LP, staking, bridge, or a program we do not recognise

export type Valuation =
  | { ok: true; usd: Decimal; source: string; observedAt: number; granularity: string; ref?: string; /** what a second, independent CoinGecko price made the same trade worth */ other?: { usd: Decimal; source: string } }
  | { ok: false; reason: 'NO_PRICE'; detail: string }

/** What the user said about tokens that left. A payment is a sale (circular 7.1, item 5); the others are not (7.2.2, 7.2.3, item 15). */
export type Answer = 'own' | 'gift' | 'payment'

export type Amount = { mint: string; raw: bigint }

/** A purchase the user typed in. costUsd is null when its naira amount can't be converted yet. */
export type EnteredLot = { raw: bigint; acquiredAt: number; costUsd: Decimal | null; basis?: 'entered' | 'market' | 'reward'; /** only the day is known */ dayOnly?: boolean }

type Base = { signature: string; slot: number; /** position among same-slot events */ order: number; time: number; uncertainMints?: string[] }

export type LedgerEvent = Base &
  (
    | { kind: 'swap'; out: Amount; in: Amount; valuation: Valuation; solCost?: bigint }
    | { kind: 'transfer_in'; asset: Amount; entered?: EnteredLot[] }
    | { kind: 'transfer_out'; asset: Amount; solCost?: bigint; answer?: Answer; valuation?: Valuation }
    | { kind: 'fee'; asset: Amount }
    | { kind: 'gap'; mint: string; delta: bigint; opening: boolean; entered?: EnteredLot[] }
    | { kind: 'review'; deltas: { mint: string; delta: bigint }[]; detail: string; solCost?: bigint; answer?: Answer; entered?: Record<string, EnteredLot[]> }
  )

export type Lot = {
  id: string
  mint: string
  acquiredAt: number
  signature: string
  raw: bigint
  /** null whenever `issue` is set */
  costUsd: Decimal | null
  /** market: an estimate, CoinGecko's price on arrival. reward: the same price, but as the circular sets it (9.5(4)). */
  basis: 'swap' | 'entered' | 'market' | 'reward' | 'unknown'
  issue?: Reason
  /** only the day is known, so it may be out of order with others from that day */
  dayOnly?: boolean
  /** signatures of unexplained movements that cast doubt on this lot */
  doubts?: string[]
}

export type LotUse = { lotId: string; signature: string; acquiredAt: number; raw: bigint; costUsd: Decimal | null; basis: Lot['basis']; issue?: Reason; doubts?: string[] }

export type Disposal = {
  id: string
  signature: string
  time: number
  mint: string
  raw: bigint
  /** null when it was spent rather than swapped */
  received: Amount | null
  stablecoin: boolean
  valuation: Valuation
  proceedsUsd: Decimal | null
  costUsd: Decimal | null
  resultUsd: Decimal | null
  lots: LotUse[]
  issues: Reason[]
  /** how much of this sale has no supported cost */
  unresolvedRaw: bigint
  /** a token of unknown purchase date or time was in the wallet, so FIFO might pick different lots */
  orderUncertain: boolean
}

export type ReviewItem = { signature: string; time: number; reason: Reason; mints: string[]; raw?: bigint; detail: string; /** tokens of unknown cost arrived, so a typed-in cost can fix it */ inbound?: boolean }
