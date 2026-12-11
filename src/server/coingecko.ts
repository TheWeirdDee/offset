import { z } from 'zod'
import { getJson, pool, Upstream } from './upstream.ts'
import type { Tokens } from '../lib/tokens.ts'

const BASE = 'https://pro-api.coingecko.com/api/v3'
export const hasKey = () => Boolean(process.env.COINGECKO_API_KEY?.trim())

async function cg<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const key = process.env.COINGECKO_API_KEY?.trim()
  if (!key) throw new Upstream('NO_KEY', 'CoinGecko is not connected')
  const { status, body } = await getJson(BASE + path, { headers: { 'x-cg-pro-api-key': key } }, 'CoinGecko')
  if (status === 401) throw new Upstream('PLAN', 'CoinGecko access has ended or does not cover this')
  if (status !== 200) throw new Upstream('BAD', `CoinGecko answered ${status}`)
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw new Upstream('BAD', 'CoinGecko sent something unexpected')
  return parsed.data
}

const meta = z.object({ next_cursor: z.string().nullish() })
const TransferPage = z.object({
  data: z.array(z.object({ id: z.string(), attributes: z.object({ tx_hash: z.string(), token_address: z.string(), name: z.string().nullish(), symbol: z.string().nullish(), decimals: z.number().nullish() }) })),
  meta,
})
const TradePage = z.object({
  data: z.array(z.object({ id: z.string(), attributes: z.object({
    tx_hash: z.string(), block_timestamp: z.string(), from_token_address: z.string(), to_token_address: z.string(), from_token_amount: z.string(), to_token_amount: z.string(), volume_in_usd: z.string().nullish(), pool_address: z.string(), is_anomalous: z.boolean().nullish(),
  }) })),
  meta,
})
export type CgTrade = { id: string; signature: string; time: number; from: string; to: string; fromAmount: string; toAmount: string; usd: string; pool: string }
export type CgPage = { signatures: { id: string; signature: string; mint: string }[]; trades: CgTrade[]; tokens: Tokens; next: string | null }

/** One page of one window. CoinGecko limits a window to 30 days. */
export async function walletPage(kind: 'transfers' | 'trades', address: string, from: number, to: number, cursor?: string): Promise<CgPage> {
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 16)
  const path = `/onchain/networks/solana/wallets/${address}/${kind}?from=${iso(from)}&to=${iso(to)}&per_page=300${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
  if (kind === 'transfers') {
    const p = await cg(path, TransferPage)
    const tokens: Tokens = {}
    for (const { attributes: a } of p.data) if (a.symbol && a.decimals != null) tokens[a.token_address] = { symbol: a.symbol, name: a.name ?? a.symbol, decimals: a.decimals }
    return { signatures: p.data.map((d) => ({ id: d.id, signature: d.attributes.tx_hash, mint: d.attributes.token_address })), trades: [], tokens, next: p.meta.next_cursor ?? null }
  }
  const p = await cg(path, TradePage)
  return {
    signatures: p.data.map((d) => ({ id: d.id, signature: d.attributes.tx_hash, mint: d.attributes.from_token_address })), tokens: {}, next: p.meta.next_cursor ?? null,
    trades: p.data.filter((d) => d.attributes.volume_in_usd && !d.attributes.is_anomalous).map(({ id, attributes: a }) => ({
      id, signature: a.tx_hash, time: Date.parse(a.block_timestamp) / 1000, from: a.from_token_address, to: a.to_token_address, fromAmount: a.from_token_amount, toAmount: a.to_token_amount, usd: a.volume_in_usd!, pool: a.pool_address,
    })),
  }
}

const TokenMulti = z.object({ data: z.array(z.object({ attributes: z.object({ address: z.string(), name: z.string().nullish(), symbol: z.string().nullish(), decimals: z.number().nullish(), image_url: z.string().nullish(), coingecko_coin_id: z.string().nullish() }) })) })
export type TokenInfo = Tokens[string] & { coinId?: string }
const infoCache = new Map<string, TokenInfo | null>()
export async function tokenInfo(mints: string[]): Promise<Record<string, TokenInfo>> {
  const need = [...new Set(mints)].filter((m) => !infoCache.has(m))
  const chunks = Array.from({ length: Math.ceil(need.length / 30) }, (_, i) => need.slice(i * 30, i * 30 + 30))
  await pool(chunks, 3, async (c) => {
    const r = await cg(`/onchain/networks/solana/tokens/multi/${c.join(',')}`, TokenMulti)
    for (const m of c) infoCache.set(m, null)
    for (const { attributes: a } of r.data)
      if (a.symbol && a.decimals != null)
        infoCache.set(a.address, { symbol: a.symbol, name: a.name ?? a.symbol, decimals: a.decimals, image: a.image_url?.startsWith('https://') ? a.image_url : undefined, coinId: a.coingecko_coin_id ?? undefined })
  })
  const out: Record<string, TokenInfo> = {}
  for (const m of mints) {
    const i = infoCache.get(m)
    if (i) out[m] = i
  }
  return out
}

const Balances = z.object({ data: z.object({ attributes: z.object({ balances: z.array(z.object({ address: z.string(), token_type: z.string(), name: z.string().nullish(), symbol: z.string().nullish(), decimals: z.number().nullish(), balance_raw: z.string(), price_usd: z.string().nullish(), value_usd: z.string().nullish(), total_reserve_in_usd: z.string().nullish() })) }) }) })
export type Holding = { mint: string; native: boolean; name: string; symbol: string; decimals: number; raw: string; priceUsd: string | null; valueUsd: string | null; reserveUsd: string | null }
export async function balances(address: string): Promise<Holding[]> {
  const out: Holding[] = []
  for (let page = 1; page <= 5; page++) {
    const { attributes: a } = (await cg(`/onchain/wallets/${address}/balances?networks=solana&per_page=100&page=${page}`, Balances)).data
    for (const b of a.balances) out.push({ mint: b.address, native: b.token_type === 'native', name: b.name ?? '', symbol: b.symbol ?? '', decimals: b.decimals ?? 0, raw: b.balance_raw, priceUsd: b.price_usd ?? null, valueUsd: b.value_usd ?? null, reserveUsd: b.total_reserve_in_usd ?? null })
    if (a.balances.length < 100) break
  }
  return out
}

const Range = z.object({ prices: z.array(z.tuple([z.number(), z.number()])) })
export type Observation = { at: number; price: number }
const rangeCache = new Map<string, { made: number; list: Promise<Observation[]> }>()
/** Hourly history, fetched in 60 day blocks so many trades share one call. */
export function coinHistory(coinId: string, time: number): Promise<Observation[]> {
  const block = Math.floor(time / (60 * 86400))
  const id = `${coinId}:${block}`
  const now = Math.floor(Date.now() / 1000)
  const hit = rangeCache.get(id)
  if (hit && now - hit.made < 1800) return hit.list
  const from = block * 60 * 86400 - 7200
  const to = Math.min(from + 60 * 86400 + 14400, now)
  const list = cg(`/coins/${encodeURIComponent(coinId)}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`, Range).then((r) => r.prices.filter(([, price]) => usable(price)).map(([t, price]) => ({ at: Math.floor(t / 1000), price })))
  list.catch(() => rangeCache.delete(id))
  if (rangeCache.size > 300) rangeCache.clear()
  rangeCache.set(id, { made: now, list })
  return list
}

const Ohlcv = z.object({ data: z.object({ attributes: z.object({ ohlcv_list: z.array(z.array(z.number())) }) }) })
const usable = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
/**
 * Close of the last one-minute candle that had finished by `time`. A candle is stamped with the minute it
 * starts, so the one containing the trade closes after it, and may even have been set by it.
 * CoinGecko takes these from the token's most liquid pool, which may not be the one traded in.
 */
export async function minuteClose(mint: string, time: number): Promise<Observation | null> {
  const r = await cg(`/onchain/networks/solana/tokens/${mint}/ohlcv/minute?before_timestamp=${time}&limit=3&currency=usd`, Ohlcv)
  const done = r.data.attributes.ohlcv_list.filter((c) => usable(c[0]) && c[0] + 60 <= time && usable(c[4])).sort((a, b) => b[0]! - a[0]!)[0]
  return done ? { at: done[0]! + 60, price: done[4]! } : null
}

const Worth = z.object({ data: z.array(z.object({ attributes: z.object({ address: z.string(), price_usd: z.string().nullish(), total_reserve_in_usd: z.string().nullish() }) })) })
export async function worth(mints: string[]): Promise<Record<string, { price: string | null; reserve: string | null }>> {
  const r = await cg(`/onchain/networks/solana/tokens/multi/${mints.join(',')}`, Worth)
  return Object.fromEntries(r.data.map(({ attributes: a }) => [a.address, { price: a.price_usd ?? null, reserve: a.total_reserve_in_usd ?? null }]))
}
