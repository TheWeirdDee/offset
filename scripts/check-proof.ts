// Follows one real wallet from its transactions to the files an accountant gets, and checks that every
// total agrees. Then does it again without CoinGecko. Read-only. Usage: npm run check:proof -- <address>
// Ask the owner before publishing what it prints.
import { inflateSync } from 'node:zlib'
import { Decimal } from 'decimal.js'
import { CBN_API, CBN_PAGE, parseCbn } from '../src/engine/fx.ts'
import { toEvents } from '../src/engine/history.ts'
import { buildLedger } from '../src/engine/ledger.ts'
import { assertReport, buildReport } from '../src/engine/report.ts'
import { csv, pdf } from '../src/lib/export.ts'
import { revive, runImport, type Imported, type Source } from '../src/lib/import.ts'
import { STABLECOINS } from '../src/lib/tokens.ts'
import { REPORT_YEAR } from '../src/lib/words.ts'
import { walletPage } from '../src/server/coingecko.ts'
import { price } from '../src/server/prices.ts'
import { facts, signatures } from '../src/server/rpc.ts'

const address = process.argv[2]
if (!address) throw new Error('Needs a wallet address')
const now = Math.floor(Date.now() / 1000)
const fx = parseCbn(await (await fetch(CBN_API)).json())
const report = (d: Imported) => assertReport(buildReport(buildLedger(toEvents(d.facts, (s) => revive(d.valuations[s.signature])), STABLECOINS), fx, REPORT_YEAR, now))
const t0 = Date.now()
let first = 0
const source: Source = { signatures, walletPage, facts, prices: price }
const data = await runImport(address, source, now, (p) => { if (p.step === 'read' && p.done && !first) first = Date.now() - t0 })
const r = report(data)
console.log({ seconds: Math.round((Date.now() - t0) / 1000), firstTransactionsRead: Math.round(first / 1000), transactions: data.facts.length, unread: data.unread, partial: data.truncated, depositsOnlyCoinGeckoKnew: data.fromCoinGecko, sales: r.coverage.disposals, counted: r.coverage.counted })

// The same numbers, read back out of each file.
const cells = csv(r, data, now).split('\r\n').map((l) => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1]!))
const head = cells.findIndex((c) => c.includes('Result NGN'))
const at = (k: string) => cells[head]!.indexOf(k)
const rows = cells.slice(head + 1, cells.findIndex((c, i) => i > head && !c.length))
const csvNet = rows.filter((c) => c[at('In naira total')] === 'Yes').reduce((s, c) => s.add(c[at('Result NGN')]!), new Decimal(0))
const words = [...Buffer.from(await pdf(r, data, now)).toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => { try { return inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1') } catch { return '' } }).join('\n')
const pdfText = [...words.matchAll(/<([0-9A-Fa-f]+)> Tj/g)].map((m) => Buffer.from(m[1]!, 'hex').toString('latin1'))
const net = r.ngn.net.toFixed(2)
console.log('net naira', r.coverage.counted ? net : 'not known', '| CSV rows add up to it:', csvNet.toFixed(2) === net, '| PDF prints it:', !r.coverage.counted || pdfText.some((t) => t.replace(/,/g, '').includes(net)))

const one = r.rows.find((x) => x.counted && x.valuation.ok && x.valuation.source.startsWith('CoinGecko')) ?? r.rows.find((x) => x.counted)
if (one) console.log('one sale', { transaction: one.signature, purchases: [...new Set(one.lots.map((l) => l.signature))], price: one.valuation, costUsd: one.costUsd?.toFixed(2), resultUsd: one.resultUsd?.toFixed(2), rate: one.fx.ok ? { date: one.fx.date, rate: one.fx.rate.toString(), source: CBN_PAGE } : one.fx.reason, resultNgn: one.resultNgn?.toFixed(2) })
const left = r.rows.find((x) => !x.counted && !x.stablecoin)
if (left) console.log('one left out', { transaction: left.signature, because: left.excludedFor })

const off = async () => { throw new Error('CoinGecko switched off') }
const known = new Set(data.facts.map((f) => f.signature))
const bare = report(await runImport(address, { signatures, walletPage: off, facts, prices: off }, now, () => {}, { facts: data.facts.filter((f) => known.has(f.signature)), valuations: {} }))
console.log('without CoinGecko:', bare.coverage.counted, 'of', bare.coverage.disposals, 'sales counted; lost:', r.rows.filter((x) => x.counted && !bare.rows.find((b) => b.id === x.id)?.counted).length)
