import { Decimal } from 'decimal.js'
import { SOL } from '../engine/types.ts'
import { coinHistory, minuteClose, tokenInfo, type Observation } from './coingecko.ts'
import { pool, Upstream } from './upstream.ts'

export type PriceAsk = { signature: string; time: number; legs: { mint: string; raw: string; decimals: number }[] }
export type WireValuation = { ok: true; usd: string; source: string; observedAt: number; granularity: string; ref?: string; other?: { usd: string; source: string } } | { ok: false; reason: 'NO_PRICE'; detail: string }

/** A price further than this from the trade is not used. */
const HOUR_LIMIT = 3600
const MINUTE_LIMIT = 900

async function hourly(coinId: string, time: number): Promise<Observation | null> {
  let best: Observation | null = null
  for (const o of await coinHistory(coinId, time)) if (!best || Math.abs(o.at - time) < Math.abs(best.at - time)) best = o
  return best && Math.abs(best.at - time) <= HOUR_LIMIT ? best : null
}

/** Used only after the dollar leg and CoinGecko's own trade record have both failed. */
async function one(ask: PriceAsk): Promise<WireValuation> {
  const found = (leg: PriceAsk['legs'][number], o: Observation, source: string, granularity: string, ref?: string): WireValuation => ({
    ok: true, usd: new Decimal(leg.raw).div(new Decimal(10).pow(leg.decimals)).mul(o.price).toString(), source, observedAt: o.at, granularity, ref,
  })
  // SOL first: it is the deepest market on either side of the trade.
  for (const leg of [...ask.legs].sort((a, b) => Number(b.mint === SOL) - Number(a.mint === SOL))) {
    if (leg.mint === SOL) {
      const o = await hourly('solana', ask.time)
      if (o) return found(leg, o, 'CoinGecko SOL price', 'nearest hour', 'solana')
      continue
    }
    const m = await minuteClose(leg.mint, ask.time).catch((e) => {
      if (e instanceof Upstream && e.code === 'BAD') return null
      throw e
    })
    if (m && ask.time - m.at <= MINUTE_LIMIT) return found(leg, m, 'CoinGecko price, most liquid pool', 'one-minute candle', leg.mint)
    const coinId = (await tokenInfo([leg.mint]))[leg.mint]?.coinId
    const o = coinId ? await hourly(coinId, ask.time) : null
    if (o) return found(leg, o, 'CoinGecko price', 'nearest hour', coinId)
  }
  return { ok: false, reason: 'NO_PRICE', detail: 'CoinGecko has no price close enough to this trade.' }
}

/** One token CoinGecko can't answer for must not cost the others their price. Losing access altogether still stops. */
export const price = (asks: PriceAsk[]) =>
  pool(asks, 5, (a) =>
    one(a).catch((e): WireValuation => {
      if (!(e instanceof Upstream) || e.code === 'NO_KEY' || e.code === 'PLAN') throw e
      return { ok: false, reason: 'NO_PRICE', detail: e.code === 'BAD' ? 'CoinGecko has no price for this token.' : 'CoinGecko was busy. Update this wallet to try again.' }
    }))
