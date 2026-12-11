// Writes src/lib/example.json and src/lib/saved.json: made-up trades at real prices from CoinGecko. Usage: npm run make:example
import { writeFileSync } from 'node:fs'
import { Decimal } from 'decimal.js'
import { CBN_API, parseCbn } from '../src/engine/fx.ts'
import { worth } from '../src/server/coingecko.ts'
import { price } from '../src/server/prices.ts'

const SOL = 'So11111111111111111111111111111111111111112', USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const T: Record<string, [string, string, number]> = {
  JUP: ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'Jupiter', 6], BONK: ['DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'Bonk', 5],
  WIF: ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'dogwifhat', 6], SOL: [SOL, 'Solana', 9], USDC: [USDC, 'USD Coin', 6],
}
// date (Lagos noon), what, and how much. Dollar amounts come from the price that day.
type Plan = ['buy' | 'sell', string, number] | ['in' | 'out', string, number]
const plans: [string, Plan][] = [
  ['2025-06-10', ['in', 'USDC', 6000]],
  ['2025-06-11', ['buy', 'SOL', 12]],
  ['2025-07-08', ['buy', 'JUP', 800]],
  ['2025-09-16', ['buy', 'BONK', 30_000_000]],
  ['2026-01-14', ['sell', 'JUP', 600]],
  ['2026-02-10', ['buy', 'JUP', 3000]],
  ['2026-03-10', ['in', 'WIF', 900]],
  ['2026-04-15', ['sell', 'BONK', 12_000_000]],
  ['2026-05-12', ['sell', 'WIF', 900]],
  ['2026-06-13', ['sell', 'JUP', 200]], // a Saturday: no official rate
  ['2026-07-15', ['sell', 'SOL', 2]],
  ['2026-08-11', ['buy', 'WIF', 1500]],
  ['2026-09-08', ['out', 'BONK', 3_000_000]],
  ['2026-10-14', ['sell', 'JUP', 2500]],
  ['2026-10-20', ['sell', 'BONK', 8_000_000]],
  ['2026-11-17', ['sell', 'SOL', 1]],
]
const raw = (s: string, n: number | Decimal) => new Decimal(n).mul(new Decimal(10).pow(T[s]![2])).toFixed(0)
const facts: unknown[] = []
const valuations: Record<string, unknown> = {}
for (const [i, [date, [what, sym, n]]] of plans.entries()) {
  const signature = `example-${i + 1}`
  const time = Date.parse(`${date}T11:00:00Z`) / 1000
  const asset = { mint: T[sym]![0], raw: { $n: raw(sym, n) } }
  const base = { signature, slot: i + 1, time, accounts: [], decimals: Object.fromEntries(Object.values(T).map(([m, , d]) => [m, d])) }
  if (what === 'in') facts.push({ ...base, what: { kind: 'transfer_in', asset, fee: { $n: '0' } } })
  else if (what === 'out') facts.push({ ...base, what: { kind: 'transfer_out', asset, fee: { $n: '0' } } })
  else {
    const [v] = await price([{ signature, time, legs: [{ mint: asset.mint, raw: asset.raw.$n, decimals: T[sym]![2] }] }])
    if (!v!.ok) throw new Error(`No price for ${sym} on ${date}`)
    const usd = new Decimal(v!.usd).toDecimalPlaces(2)
    const dollars = { mint: USDC, raw: { $n: raw('USDC', usd) } }
    facts.push({ ...base, what: { kind: 'swap', venue: 'Example', solCost: { $n: '0' }, ...(what === 'buy' ? { out: dollars, in: asset } : { out: asset, in: dollars }) } })
    valuations[signature] = { ok: true, usd: usd.toString(), source: `${v!.source}`, observedAt: v!.observedAt, granularity: v!.granularity }
    console.log(date, what, n, sym, '$' + usd)
  }
}
// What moved in or out needs a price too, for an estimate or a payment.
for (const f of facts as any[]) if (f.what.kind !== 'swap') valuations[f.signature] = (await price([{ signature: f.signature, time: f.time, legs: [{ mint: f.what.asset.mint, raw: f.what.asset.raw.$n, decimals: f.decimals[f.what.asset.mint] }] }]))[0]
writeFileSync('src/lib/example.json', JSON.stringify({ facts, valuations, tokens: Object.fromEntries(Object.entries(T).map(([s, [m, name, decimals]]) => [m, { symbol: s, name, decimals }])) }, null, 1) + '\n')

// The Central Bank's rates and CoinGecko's prices as they are now, dated. Used, and labelled, only when the live ones can't be reached.
const rows = ((await (await fetch(CBN_API)).json()) as { ratedate: string; weightedAvgRate: string }[]).filter((r) => Number(r.ratedate.slice(-4)) >= 2024).map(({ ratedate, weightedAvgRate }) => ({ ratedate, weightedAvgRate }))
parseCbn(rows)
writeFileSync('src/lib/saved.json', JSON.stringify({ savedAt: Math.floor(Date.now() / 1000), rates: rows, prices: await worth(Object.values(T).map(([m]) => m)) }) + '\n')
