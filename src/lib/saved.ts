import { parseCbn, type FxTable } from '../engine/fx.ts'
import saved from './saved.json'

/** Central Bank rates and CoinGecko prices from one day, kept for when the live ones can't be reached. Always shown with that date. Rebuilt by scripts/make-example.ts. */
export const SAVED_AT = saved.savedAt
export const savedRates = (): FxTable => parseCbn(saved.rates)
export const savedPrices = saved.prices as Record<string, { price: string | null; reserve: string | null }>
