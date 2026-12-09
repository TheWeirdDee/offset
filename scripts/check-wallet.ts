// Live check of the CoinGecko wallet endpoints. Usage: node --env-file=.env scripts/check-wallet.ts <address>
// Prints counts and field names only. Never prints the key.
const key = process.env.COINGECKO_API_KEY
const address = process.argv[2]
if (!key || !address) throw new Error('Needs COINGECKO_API_KEY in .env and a wallet address')
const get = async (path: string): Promise<{ status: number; body: any }> => {
  const r = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, { headers: { 'x-cg-pro-api-key': key }, signal: AbortSignal.timeout(30_000) })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const usage = await get('/key')
console.log('key', usage.status, usage.body?.plan, usage.body?.rate_limit_request_per_minute, usage.body?.current_remaining_monthly_calls)
const bal = await get(`/onchain/wallets/${address}/balances?networks=solana`)
const held = bal.body?.data?.attributes
console.log('balances', bal.status, { holdings: held?.total_holdings, priced: held?.balances?.filter((b: any) => b.price_usd !== null).length, fields: Object.keys(held?.balances?.[0] ?? {}) })
const pnl = await get(`/onchain/wallets/${address}/pnl?networks=solana`)
console.log('pnl', pnl.status, { tokens: pnl.body?.data?.attributes?.total_tokens })
for (const kind of ['transfers', 'trades']) {
  const ids = new Set<string>()
  let duplicates = 0
  // 30 day windows, newest first, back to July 2025.
  for (let to = Date.now(); to > Date.UTC(2025, 6, 1); to -= 30 * 86400_000) {
    const iso = (t: number) => new Date(t).toISOString().slice(0, 16)
    let cursor = '', n = 0, pages = 0, oldest = ''
    do {
      const r = await get(`/onchain/networks/solana/wallets/${address}/${kind}?from=${iso(to - 30 * 86400_000)}&to=${iso(to)}&per_page=300${cursor && `&cursor=${encodeURIComponent(cursor)}`}`)
      if (r.status !== 200) { console.log(kind, iso(to), r.status, JSON.stringify(r.body)?.slice(0, 200)); break }
      for (const row of r.body.data) { ids.has(row.id) ? duplicates++ : ids.add(row.id); n++; oldest = row.attributes.block_timestamp }
      cursor = r.body.meta?.next_cursor ?? ''
    } while (cursor && ++pages < 40)
    console.log(kind, iso(to).slice(0, 10), n, oldest, cursor ? 'MORE PAGES LEFT' : '')
  }
  console.log(kind, 'total', ids.size, 'duplicates', duplicates)
}
const ohlcv = await get('/onchain/networks/solana/tokens/So11111111111111111111111111111111111111112/ohlcv/minute?before_timestamp=1767700000&limit=3&currency=usd')
console.log('SOL minute price, January 2026', ohlcv.status, ohlcv.body?.data?.attributes?.ohlcv_list)
export {}
