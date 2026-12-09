// Full import of one wallet, outside the app. Usage: npm run check:import -- <address>
import { runImport, revive } from '../src/lib/import.ts'
import { encode } from '../src/lib/json.ts'
import { signatures, facts, rpc } from '../src/server/rpc.ts'
import { walletPage } from '../src/server/coingecko.ts'
import { price } from '../src/server/prices.ts'
import { toEvents, gapAccounts } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { assertReport, buildReport } from '../src/engine/report.ts'
import { CBN_API, parseCbn } from '../src/engine/fx.ts'
import { STABLECOINS } from '../src/lib/tokens.ts'
import { writeFileSync } from 'node:fs'

const address = process.argv[2]
if (!address) throw new Error('Needs a wallet address')
const now = Math.floor(Date.now() / 1000)
const t0 = Date.now()
let step = ''
const got = await runImport(address, { signatures, walletPage, facts, prices: price }, now, (p) => {
  if (p.step !== step) console.log((step = p.step), p.total, `${Math.round((Date.now() - t0) / 1000)}s`)
})
if (process.argv[3]) writeFileSync(process.argv[3], encode(got))
const kinds: Record<string, number> = {}, why: Record<string, number> = {}, sources: Record<string, number> = {}
for (const f of got.facts) {
  kinds[f.what.kind] = (kinds[f.what.kind] ?? 0) + 1
  if (f.what.kind === 'review') why[f.what.detail] = (why[f.what.detail] ?? 0) + 1
}
for (const v of Object.values(got.valuations)) sources[v.ok ? v.source : v.detail] = (sources[v.ok ? v.source : v.detail] ?? 0) + 1
console.log({ tx: got.facts.length, unread: got.unread, onlyInCoinGecko: got.fromCoinGecko, drops: got.drops, earliest: got.earliest && new Date(got.earliest * 1000).toISOString(), coingecko: got.coingecko, kinds, why, sources, gapAccounts: gapAccounts(got.facts).size })
// Does replaying every transaction land on the balances Solana shows now?
const last = new Map<string, { mint: string; post: bigint }>()
for (const f of got.facts) for (const a of f.accounts) last.set(a.account, a)
const live = new Map<string, bigint>([[address, BigInt((await rpc('getBalance', [address])).value)]])
for (const programId of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'])
  for (const a of (await rpc('getTokenAccountsByOwner', [address, { programId }, { encoding: 'jsonParsed' }])).value) live.set(a.pubkey, BigInt(a.account.data.parsed.info.tokenAmount.amount))
const off = [...last].filter(([account, v]) => (live.get(account) ?? 0n) !== v.post)
console.log('balances that match the chain:', last.size - off.length, 'of', last.size, '| held but never seen:', [...live].filter(([a, n]) => !last.has(a) && n > 0n).length, off.slice(0, 3).map(([a]) => a))
const fx = parseCbn(await (await fetch(CBN_API)).json())
const ledger = buildLedger(toEvents(got.facts, (s) => revive(got.valuations[s.signature])), STABLECOINS)
for (const y of [2024, 2025, 2026]) {
  const r = assertReport(buildReport(ledger, fx, y, now))
  console.log(y, r.coverage, 'net $', r.usd.net.toFixed(2), 'NGN', r.ngn.net.toFixed(2))
  if (y === 2026)
    for (const row of r.rows.filter((x) => x.resultUsd && !x.stablecoin).slice(0, 8))
      console.log(row.signature, got.tokens[row.mint]?.symbol, 'bought', row.lots.map((l) => new Date(l.acquiredAt * 1000).toISOString().slice(0, 10)).join(), '$' + row.proceedsUsd!.toFixed(2), '-', '$' + row.costUsd!.toFixed(2), row.fx.date, row.fx.ok ? row.fx.rate.toString() : row.fx.reason, row.resultNgn?.toString())
}
