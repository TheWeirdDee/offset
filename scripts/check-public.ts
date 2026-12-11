// Bounded read-only public-chain smoke test, never a complete tax history.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { Decimal } from 'decimal.js'
import { runImport, revive } from '../src/lib/import.ts'
import { encode } from '../src/lib/json.ts'
import { signatures, facts } from '../src/server/rpc.ts'
import { walletPage } from '../src/server/coingecko.ts'
import { price } from '../src/server/prices.ts'
import { toEvents } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { assertReport, buildReport } from '../src/engine/report.ts'
import { STABLECOINS } from '../src/lib/tokens.ts'
const saved = JSON.parse(readFileSync(new URL('../src/lib/saved.json', import.meta.url), 'utf8'))
import { parseCbn } from '../src/engine/fx.ts'
import { csv, pdf } from '../src/lib/export.ts'
const address = process.argv[2]
assert(address, 'Supply a publicly documented Solana address')
const now = Math.floor(Date.now()/1000)
const recentTrades = await walletPage('trades', address, now - 30*86400, now)
const selected = [...new Map(recentTrades.trades.map(t => [t.signature, { signature: t.signature, slot: 0, time: t.time }])).values()].slice(0, 40)
let reads = 0, pages = 1
const data = await runImport(address, {
  signatures: async (a, before) => a !== address || before ? [] : selected.length ? selected : (await signatures(a)).slice(0, 40),
  facts: async (a, ids) => {
    const allowed = ids.slice(0, Math.max(0, 40 - reads)); reads += allowed.length
    return allowed.length ? facts(a, allowed) : { facts: [], missing: ids }
  },
  walletPage: async (kind, a, from, to, cursor) => {
    if (to < now - 30*86400 || cursor) return { signatures: [], trades: [], tokens: {}, next: null }
    if (kind === 'trades') return { ...recentTrades, next: null }
    if (++pages > 4) return { signatures: [], trades: [], tokens: {}, next: null }
    const page = await walletPage(kind, a, from, to)
    return { ...page, next: null }
  },
  prices: price,
}, now, p => console.log(p.step, p.done, p.total))
data.fxSavedAt = saved.savedAt
data.truncated = true
data.limits = [...(data.limits || []), { kind: 'older', n: 1 }, { kind: 'windows', n: 1 }]
const fx = parseCbn(saved.rates)
const report = assertReport(buildReport(buildLedger(toEvents(data.facts, s => revive(data.valuations[s.signature])), STABLECOINS), fx, 2026, now))
const table = csv(report, data, now).split('\r\n').map(l => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1]!))
const header = table.findIndex(r => r.includes('Result NGN')), idx = (s: string) => table[header]!.indexOf(s)
const rows = table.slice(header+1, table.findIndex((r,i) => i>header && !r.length))
const total = rows.filter(r => r[idx('In naira total')] === 'Yes').reduce((a,r) => a.add(r[idx('Result NGN')]!), new Decimal(0))
assert(total.sub(report.ngn.net).abs().lte(new Decimal('0.01').mul(Math.max(rows.length,1))), 'CSV rows reconcile within per-row rounding')
const bytes = await pdf(report, data, now)
assert(bytes.length > 1000)
console.log(JSON.stringify({ partial: true, transactionReadLimit: 40, coinGeckoPagesLimit: 4, facts: data.facts.length, unread: data.unread, coingecko: data.coingecko, sales: report.coverage.disposals, counted: report.coverage.counted, excluded: report.coverage.excluded, csvReconciles: true, pdfBytes: bytes.length }))
if (process.env.QA_OUTPUT) {
 writeFileSync(process.env.QA_OUTPUT + '/public-sample.json', encode(data))
 writeFileSync(process.env.QA_OUTPUT + '/public-sample.pdf', bytes)
}
