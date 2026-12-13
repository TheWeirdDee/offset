import { Decimal } from 'decimal.js'
import { PDFDocument, rgb, StandardFonts, PDFName, PDFString, type PDFFont, type PDFPage } from 'pdf-lib'
import { assertReport, disputed, type Report, type Row } from '../engine/report.ts'
import { fxFor, lagosDate, type FxTable } from '../engine/fx.ts'
import { limits } from './coverage.ts'
import { boughtAt, type Entry } from './entered.ts'
import type { Imported } from './import.ts'
import { AWAITING, EXAMPLE, REASON, txLink } from './words.ts'

import { NRS } from './links.ts'
const CBN = 'https://www.cbn.gov.ng/rates/ExchRateByCurrency.html'

const stamp = (t: number) => new Date((t + 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ')
const qty = (raw: bigint, dp: number) => new Decimal(raw.toString()).div(new Decimal(10).pow(dp)).toFixed()
const reasons = (r: Row) => r.excludedFor.map((x) => `${x}: ${REASON[x][0]}`).join('; ')

export type SheetRow = {
  date: string; token: string; mint: string; quantity: string; proceedsUsd: string; costUsd: string; resultUsd: string; rate: string; rateDate: string; resultNgn: string
  counted: string; notes: string; acquired: string; costSource: string; priceSource: string; signature: string
}
/** Rewards the user marked, at their value the day they arrived. Income for that year, apart from any later sale (section 9.5(4)). */
export type Income = { date: string; token: string; mint: string; quantity: string; usd: string; rate: string; ngn: string; source: string; signature: string }
export function income(entries: Entry[], data: Imported, fx: FxTable, year: number, now: number): Income[] {
  return entries.filter((e) => e.basis === 'reward' && e.date.startsWith(`${year}-`)).sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
    const [signature, mint] = e.key.split(':') as [string, string]
    const rate = fxFor(fx, boughtAt(e), now)
    const dollars = e.currency === 'USD' ? new Decimal(e.paid) : rate.ok ? new Decimal(e.paid).div(rate.rate) : null
    return {
      date: e.date, token: data.tokens[mint]?.symbol || '', mint, quantity: e.amount, usd: dollars ? dollars.toDecimalPlaces(2).toFixed(2) : 'Not known', rate: rate.ok ? rate.rate.toFixed() : AWAITING,
      ngn: rate.ok && dollars ? dollars.mul(rate.rate).toDecimalPlaces(2).toFixed(2) : AWAITING, source: e.source ?? 'CoinGecko price on arrival', signature,
    }
  })
}
export const INCOME_NOTE = 'These rewards are income for the year they arrived, apart from any gain when they are sold. They are not in the net result. Confirm how to report them with an accountant.'

/** One model for the screen, the CSV and the PDF. A missing figure is words, never 0. */
export function sheet(report: Report, data: Imported): SheetRow[] {
  assertReport(report)
  return report.rows.filter((r) => !r.stablecoin).map((r) => {
    const t = data.tokens[r.mint]
    const has = (d: Decimal | null) => (d ? d.toDecimalPlaces(8).toFixed() : 'Not known')
    return {
      date: stamp(r.time), token: t?.symbol || '', mint: r.mint, quantity: qty(r.raw, t?.decimals ?? 0),
      proceedsUsd: has(r.proceedsUsd), costUsd: has(r.costUsd), resultUsd: has(r.resultUsd),
      rate: r.fx.ok ? r.fx.rate.toFixed() : AWAITING, rateDate: r.fx.date,
      resultNgn: r.resultNgn ? r.resultNgn.toFixed(2) : r.resultUsd && !r.fx.ok ? AWAITING : 'Not known',
      counted: r.counted ? 'Yes' : 'No',
      notes: [reasons(r), r.unresolvedRaw > 0n ? `Cost not known for ${qty(r.unresolvedRaw, t?.decimals ?? 0)} of this sale` : '', r.counted && r.orderUncertain ? 'Provisional: which purchase was sold first may change' : '', disputed(r.valuation) && r.valuation.ok && r.valuation.other ? `CoinGecko prices disagree: ${r.valuation.other.source} gives $${r.valuation.other.usd.toDecimalPlaces(2).toFixed(2)}` : ''].filter(Boolean).join('; '),
      acquired: [...new Set(r.lots.map((l) => (l.basis === 'unknown' ? 'not known' : lagosDate(l.acquiredAt))))].join(' + '),
      costSource: [...new Set(r.lots.map((l) => ({ swap: 'Swap on this wallet', entered: 'Entered by you', market: 'ESTIMATE: market price on arrival', reward: 'Reward: market price on arrival', unknown: 'Not known' })[l.basis]))].join(' + '),
      priceSource: r.valuation.ok ? `${r.valuation.source} (${r.valuation.granularity}, ${stamp(r.valuation.observedAt)})` : r.valuation.detail,
      signature: r.signature,
    }
  })
}

/** The header block both files carry. */
export function facts(report: Report, data: Imported, now: number): [string, string][] {
  const c = report.coverage
  // Sales that all lack a figure add up to "not known", never to nothing.
  const total = (d: Decimal) => (c.counted || !c.disposals ? d.toFixed(2) : 'Not known')
  return [
    [data.others?.length ? 'Wallets' : 'Wallet', data.address === EXAMPLE ? 'EXAMPLE. The trades in this file are made up.' : [data.address, ...(data.others ?? [])].join(', ')],
    ['Reporting period', `1 January ${report.year} to 31 December ${report.year}, Lagos time`],
    ['Data through', data.address === EXAMPLE ? `${stamp(data.facts.at(-1)!.time)} Lagos time, illustrative trades` : `${stamp(data.importedAt)} Lagos time`],
    ['Made', `${stamp(now)} Lagos time`],
    ['History found from', data.earliest ? lagosDate(data.earliest) + (data.truncated ? ' (older activity exists that was not read)' : '') : 'None'],
    ...(data.unread ? [['Transactions that could not be read', String(data.unread)] as [string, string]] : []),
    ['Exchange rate data', data.fxSavedAt ? `Saved Central Bank snapshot from ${stamp(data.fxSavedAt)} Lagos time; live service unavailable. Missing rates need review.` : `Central Bank data retrieved ${data.fxRetrievedAt ? stamp(data.fxRetrievedAt) + ' Lagos time' : 'by the app'}; historical rates may be cached.`],
    ['Sales found', String(c.disposals)],
    ['Sales in the naira total', String(c.counted)],
    ['Sales left out', String(c.excluded)],
    ['Left out, awaiting exchange-rate review', String(c.awaitingFx)],
    ['Counted, using a cost entered by you', String(c.entered)],
    ['Transfers out explained by you', String(c.answered)],
    ['Counted, but provisional: purchase order may change', String(c.orderUncertain)],
    ...(c.disputed ? [['Counted, though CoinGecko prices disagree', String(c.disputed)] as [string, string]] : []),
    ...limits(data).map((x, i): [string, string] => [i ? '' : 'Where the reading stopped short', x]),
    ['Gains (NGN)', total(report.ngn.gains)],
    ['Losses (NGN)', total(report.ngn.losses)],
    ['Supported net result (NGN)', total(report.ngn.net)],
    ...(c.estimated ? ([['Of that, resting on estimated costs (NGN)', report.estimated.net.toFixed(2)], ['Sales using an estimated cost', String(c.estimated)]] as [string, string][]) : []),
  ]
}
export const METHOD = [
  'An estimate for an accountant to review. Not tax advice and not a tax return. It covers only the wallets listed above.',
  'Each gain or loss is worked out in US dollars, oldest purchase first (FIFO), then converted to naira at the Central Bank of Nigeria NFEM weighted average for the date of sale. Source: NRS Information Circular 2026/21, sections 9.1 to 9.4.',
  'The circular says prices must come from a source approved by NRS. We found no published list of approved sources as of 9 December 2026, so CoinGecko prices are unconfirmed.',
  'Where CoinGecko has a record of the trade itself, that is used. Otherwise its SOL price for the nearest hour, then the close of the last one-minute candle finished before the trade, taken from the token\'s most liquid pool, which may not be the one traded in, then its price for the nearest hour. Each row says which, and when.',
  'Where a purchase was entered by date alone, it is taken as midday in Lagos. If another purchase of the same token was made that day, the order is uncertain and the sale is marked provisional.',
  'Where the Central Bank published no rate, the naira result is left out. No nearby rate is used in its place.',
  'Tokens sent to your own wallet, sent as a gift or staked are not treated as sales (sections 7.2.2 and 7.2.3, and table 7.1 item 15). Paying someone in tokens is (item 5). Offset takes your word for which it was.',
  'Where no more than 1 part in 10,000 of a sale has no known cost, that part is treated as costing nothing, which can only overstate the gain.',
  'A cost marked ESTIMATE is the market price when the tokens arrived, not what was paid. A reward is costed at its market price on arrival (section 9.5(4)), and that value is also income for the year it arrived.',
  'Nobody has reviewed this method yet.',
]

/** Quotes every cell, and defuses anything a spreadsheet would run as a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
export function csv(report: Report, data: Imported, now: number, rewards: Income[] = []): string {
  const line = (xs: string[]) => xs.map(cell).join(',')
  const rows = sheet(report, data)
  const head = ['Sold (Lagos time)', 'Token', 'Token address', 'Quantity', 'Proceeds USD', 'Cost USD', 'Result USD', 'NGN per USD', 'Rate date', 'Result NGN', 'In naira total', 'Notes', 'Acquired', 'Cost source', 'Price source', 'Transaction']
  return '﻿' + [
    line(['Offset worksheet']), ...facts(report, data, now).map(line), '', line(head),
    ...rows.map((r) => line([r.date, r.token, r.mint, r.quantity, r.proceedsUsd, r.costUsd, r.resultUsd, r.rate, r.rateDate, r.resultNgn, r.counted, r.notes, r.acquired, r.costSource, r.priceSource, txLink(r.signature)])),
    ...(rewards.length ? ['', line(['Rewards received']), line([INCOME_NOTE]), line(['Arrived', 'Token', 'Token address', 'Quantity', 'Value USD', 'NGN per USD', 'Value NGN', 'Price source', 'Transaction']), ...rewards.map((r) => line([r.date, r.token, r.mint, r.quantity, r.usd, r.rate, r.ngn, r.source, txLink(r.signature)]))] : []),
    '', ...METHOD.map((m) => line([m])), line(['Sources', 'Data by Coingecko API', CBN, NRS]),
  ].join('\r\n')
}

export async function pdf(report: Report, data: Imported, now: number, rewards: Income[] = []): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Offset worksheet ${report.year}`)
  const sans = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 841.89, H = 595.28, M = 40
  const ink = rgb(0.08, 0.13, 0.1), soft = rgb(0.36, 0.42, 0.38), rule = rgb(0.75, 0.8, 0.76), green = rgb(0.04, 0.36, 0.24)
  let page!: PDFPage
  let y = 0
  // The built-in font is Latin only, so token names in other scripts fall back to "?"; the address is on the row too.
  const safe = (s: string) => [...s.replace(/₦/g, 'NGN ').replace(/−/g, '-').replace(/…/g, '...').replace(/’/g, "'")].map((c) => (c.charCodeAt(0) < 256 && c.charCodeAt(0) > 31 && !(c.charCodeAt(0) > 126 && c.charCodeAt(0) < 160) ? c : '?')).join('')
  const fit = (s: string, f: PDFFont, size: number, w: number) => {
    let t = safe(s)
    if (f.widthOfTextAtSize(t, size) <= w) return t
    while (t && f.widthOfTextAtSize(t + '...', size) > w) t = t.slice(0, -1)
    return t + '...'
  }
  const wrap = (s: string, f: PDFFont, size: number, w: number) => {
    const out: string[] = []
    let l = ''
    for (const word of safe(s).split(' ')) {
      if (l && f.widthOfTextAtSize(`${l} ${word}`, size) > w) { out.push(l); l = word } else l = l ? `${l} ${word}` : word
    }
    return l ? [...out, l] : out
  }
  const text = (s: string, x: number, o: { f?: PDFFont; size?: number; color?: typeof ink; right?: number } = {}) => {
    const f = o.f ?? sans, size = o.size ?? 8, t = safe(s)
    page.drawText(t, { x: o.right !== undefined ? o.right - f.widthOfTextAtSize(t, size) : x, y, size, font: f, color: o.color ?? ink })
  }
  const link = (url: string, x: number, w: number) => {
    const a = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y - 2, x + w, y + 8], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) } }))
    const had = page.node.Annots()
    had ? had.push(a) : page.node.set(PDFName.of('Annots'), doc.context.obj([a]))
  }
  const cols: [string, number, boolean][] = [['Sold', 72, false], ['Token', 58, false], ['Quantity', 78, true], ['Proceeds USD', 68, true], ['Cost USD', 64, true], ['Result USD', 64, true], ['NGN per USD', 62, true], ['Result NGN', 82, true], ['In total', 38, true], ['Cost and notes', 128, false], ['Transaction', 48, false]]
  const header = () => {
    let x = M
    for (const [h, w, r] of cols) { text(h, x + (r ? 0 : 4), { f: bold, size: 7, color: soft, right: r ? x + w : undefined }); x += w }
    y -= 5
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: ink })
    y -= 11
  }
  const fresh = (withHeader: boolean) => {
    page = doc.addPage([W, H])
    y = H - M
    if (withHeader) header()
  }
  const two = (s: string) => (/^-?\d/.test(s) ? new Decimal(s).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ',') : s)
  fresh(false)
  text('Offset', M, { f: bold, size: 18, color: green })
  y -= 18
  text(`Estimated disposal worksheet, ${report.year}. For accountant review.`, M, { size: 11 })
  y -= 22
  for (const [k, v] of facts(report, data, now)) {
    const total = k.startsWith('Supported net')
    text(k, M, { color: soft, size: 9 })
    text(k.endsWith('(NGN)') ? two(v) : v, M + 250, { f: total ? bold : sans, size: 9 })
    if (total) { page.drawLine({ start: { x: M + 250, y: y - 4 }, end: { x: M + 400, y: y - 4 }, thickness: 0.6, color: ink }); page.drawLine({ start: { x: M + 250, y: y - 6.5 }, end: { x: M + 400, y: y - 6.5 }, thickness: 0.6, color: ink }) }
    y -= 14
  }
  y -= 10
  if (y < M + METHOD.length * 22) fresh(false)
  for (const m of METHOD) for (const l of wrap(m, sans, 8, W - 2 * M)) { text(l, M, { color: soft }); y -= 11 }
  fresh(true)
  const rows = sheet(report, data)
  if (!rows.length) text(`No sales found for ${report.year}.`, M)
  for (const r of rows) {
    const notes = wrap([/Entered|ESTIMATE|Reward/.test(r.costSource) ? `${r.costSource}.` : '', `Acquired ${r.acquired || 'not known'}.`, r.notes.replace(/[A-Z_]+: /g, '')].filter(Boolean).join(' '), sans, 6.5, 120)
    const h = Math.max(20, notes.length * 8 + 6)
    if (y - h < M + 20) fresh(true)
    const vals = [r.date, r.token || `${r.mint.slice(0, 4)}...${r.mint.slice(-4)}`, new Decimal(r.quantity).lt(1) ? new Decimal(r.quantity).toSignificantDigits(5).toFixed() : two(r.quantity), two(r.proceedsUsd), two(r.costUsd), two(r.resultUsd), r.rate === AWAITING ? 'Awaiting' : two(r.rate), r.resultNgn === AWAITING ? 'Awaiting review' : two(r.resultNgn), r.counted]
    let x = M
    vals.forEach((v, i) => { const [, w, right] = cols[i]!; const t = fit(v, sans, 7.5, w - 5); text(t, x + (right ? 0 : 4), { size: 7.5, right: right ? x + w : undefined, f: i === 7 ? bold : sans }); x += w })
    const top = y
    for (const l of notes) { text(l, x + 8, { size: 6.5, color: soft }); y -= 8 }
    y = top
    text(`${r.signature.slice(0, 8)}...`, x + 132, { size: 7, color: green })
    if (txLink(r.signature)) link(txLink(r.signature), x + 132, 44)
    y = top - h + 10
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: rule })
    y -= 11
  }
  if (rewards.length) {
    fresh(false)
    text('Rewards received', M, { f: bold, size: 12 })
    y -= 16
    for (const l of wrap(INCOME_NOTE, sans, 8, W - 2 * M)) { text(l, M, { color: soft }); y -= 11 }
    y -= 8
    const rc: [string, number, boolean][] = [['Arrived', 70, false], ['Token', 80, false], ['Quantity', 110, true], ['Value USD', 90, true], ['NGN per USD', 100, true], ['Value NGN', 110, true], ['Price source', 200, false]]
    const line = (vals: string[], o: object) => { let x = M; rc.forEach(([, w, right], i) => { text(fit(vals[i]!, sans, 7.5, w - 5), x + (right ? 0 : i === 6 ? 14 : 4), { size: 7.5, right: right ? x + w : undefined, ...o }); x += w }) }
    line(rc.map(([h]) => h), { f: bold, color: soft })
    y -= 16
    for (const r of rewards) {
      if (y < M + 20) fresh(false)
      line([r.date, r.token || `${r.mint.slice(0, 4)}...${r.mint.slice(-4)}`, r.quantity, two(r.usd), r.rate === AWAITING ? 'Awaiting' : two(r.rate), r.ngn === AWAITING ? 'Awaiting review' : two(r.ngn), r.source], {})
      y -= 16
    }
  }
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    y = 22
    text('Data by Coingecko API. Exchange rates: Central Bank of Nigeria. Not tax advice.', M, { size: 7, color: soft })
    text(`Page ${i + 1} of ${pages.length}`, 0, { size: 7, color: soft, right: W - M })
  })
  return doc.save()
}
