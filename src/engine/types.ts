import type { Decimal } from 'decimal.js'

export const SOL = 'So11111111111111111111111111111111111111112'

/** Every reason a figure can be left out. Nothing is ever defaulted to zero instead. */
export type Reason =
  | 'UNKNOWN_BASIS_INBOUND' // tokens arrived by transfer, so the cost is not on this wallet's record
  | 'MISSING_OPENING_LOTS' // sold more than the retrieved history shows being acquired
  | 'HISTORY_GAP' // the chain balance does not match the history we hold
  | 'EARLIER_UNRESOLVED' // an earlier unclassified movement may change which lots remain
  | 'NO_PRICE' // no usable USD observation
  | 'FX_NOT_PUBLISHED' // CBN published no rate for that date (weekend or holiday)
  | 'FX_NOT_FINAL' // the Lagos day is not over, so the published rate can still change
  | 'FX_CONFLICT' // CBN lists two different rates for the same date
  | 'TRANSFER_OUT' // could be an own-wallet move, a payment or a gift
  | 'UNSUPPORTED_ACTIVITY' // LP, staking, bridge, or a program we do not recognise
  | 'FAILED_CLASSIFICATION'

export type Valuation =
  | { ok: true; usd: Decimal; source: string; observedAt: number; granularity: string; ref?: string }
  | { ok: false; reason: 'NO_PRICE'; detail: string }

export type Amount = { mint: string; raw: bigint }

type Base = { signature: string; slot: number; /** position among same-slot events */ order: number; time: number }

export type LedgerEvent = Base &
  (
    | { kind: 'swap'; out: Amount; in: Amount; valuation: Valuation; solCost?: bigint }
    | { kind: 'transfer_in'; asset: Amount; attestedCostUsd?: Decimal }
    | { kind: 'transfer_out'; asset: Amount; solCost?: bigint }
    | { kind: 'fee'; asset: Amount }
    | { kind: 'gap'; mint: string; delta: bigint; opening: boolean }
    | { kind: 'review'; deltas: { mint: string; delta: bigint }[]; detail: string; solCost?: bigint }
  )

export type Lot = {
  id: string
  mint: string
  acquiredAt: number
  signature: string
  raw: bigint
  /** null whenever `issue` is set */
  costUsd: Decimal | null
  basis: 'swap' | 'attested' | 'unknown'
  issue?: Reason
}

export type LotUse = { lotId: string; signature: string; acquiredAt: number; raw: bigint; costUsd: Decimal | null; basis: Lot['basis']; issue?: Reason }

export type Disposal = {
  id: string
  signature: string
  time: number
  mint: string
  raw: bigint
  received: Amount
  stablecoin: boolean
  valuation: Valuation
  proceedsUsd: Decimal | null
  costUsd: Decimal | null
  resultUsd: Decimal | null
  lots: LotUse[]
  issues: Reason[]
}

export type ReviewItem = { signature: string; time: number; reason: Reason; mints: string[]; detail: string }
