// Synthetic browser fixtures only: no real import, signing, sale or external API call.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { PDFDocument } from 'pdf-lib'
const H = process.env.SITE || 'http://localhost:3199'
const raw = JSON.parse(readFileSync('src/lib/example.json', 'utf8'))
const rates = JSON.parse(readFileSync('src/lib/saved.json', 'utf8')).rates
const W = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const deposit = raw.facts.find(f => f.signature === 'example-7')
const mint = deposit.what.asset.mint
const quantity = String(Number(deposit.what.asset.raw.$n) / 10 ** raw.tokens[mint].decimals)
const entry = { id: 'qa-purchase', key: `example-7:${mint}`, date: '2026-03-09', amount: quantity, paid: '100', currency: 'USD', basis: 'reward', source: 'Synthetic QA reward' }
const copy = (address, e = entry) => ({ offset: 1, address, entries: [e], linked: [], answers: {} })
const b = await chromium.launch()
const fixture = async width => {
  const c = await b.newContext({ viewport: { width, height: 900 } })
  let down = true
  await c.route('**/api/fx', r => r.fulfill({ status: down ? 503 : 200, contentType: 'application/json', body: JSON.stringify(down ? { code: 'DOWN', message: 'Synthetic outage' } : { rates, stale: false, savedAt: Math.floor(Date.now() / 1000) }) }))
  await c.route('**/api/coingecko**', r => r.abort())
  await c.route('**/api/signatures**', r => r.abort())
  return { c, live: () => { down = false } }
}
const upload = async (p, value) => p.locator('#restore-answers').setInputFiles({ name: 'answers.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
const file = async (p, button) => {
  const waiting = p.waitForEvent('download')
  await p.getByRole('button', { name: button, exact: true }).click()
  const download = await waiting, stream = await download.createReadStream(), chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}
try {
  for (const width of [390, 1280]) {
    const { c, live } = await fixture(width), p = await c.newPage()
    await p.goto(H + '/example')
    await p.getByText('Using saved Central Bank rates.', { exact: true }).waitFor()
    live(); await p.getByRole('button', { name: 'Retry exchange rates' }).click()
    await p.getByText('Using saved Central Bank rates.', { exact: true }).waitFor({ state: 'hidden' })
    await p.goto(H + '/w/example/export')
    await upload(p, copy('example'))
    await p.getByText('Answers restored. Your worksheet has been recalculated.').waitFor()
    const saved = JSON.parse((await file(p, 'Download answers copy')).toString())
    assert.equal(saved.entries[0].paid, '100')
    const csv = (await file(p, 'Download spreadsheet (CSV)')).toString()
    assert(csv.includes('Rewards received') && csv.includes('Synthetic QA reward'))
    const pdfBytes = await file(p, 'Download PDF')
    if (process.env.QA_OUTPUT) { mkdirSync(process.env.QA_OUTPUT, { recursive: true }); writeFileSync(process.env.QA_OUTPUT + '/rewards-' + width + '.pdf', pdfBytes); await p.screenshot({ path: process.env.QA_OUTPUT + '/export-' + width + '.png', fullPage: true }) }
    const pdf = await PDFDocument.load(pdfBytes)
    assert(pdf.getPageCount() >= 3, 'reward appendix exists in the actual PDF')
    for (const invalid of [{ ...entry, time: '99:99' }, { ...entry, key: 'missing:token' }, { ...entry, amount: String(Number(quantity) + 1) }]) {
      await upload(p, copy('example', invalid))
      await p.waitForFunction(() => /damaged|does not match|unexplained/.test(document.querySelector('#copy [role=status]')?.textContent || ''))
      assert.equal(JSON.parse((await file(p, 'Download answers copy')).toString()).entries[0].paid, '100')
    }
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    const fresh = await c.newPage(); await fresh.goto(H + '/w/example/export')
    await fresh.getByRole('button', { name: 'Download answers copy' }).waitFor()
    assert.equal(JSON.parse((await file(fresh, 'Download answers copy')).toString()).entries.length, 0)
    await upload(fresh, saved); await fresh.getByText('Answers restored. Your worksheet has been recalculated.').waitFor()
    assert.equal(JSON.parse((await file(fresh, 'Download answers copy')).toString()).entries[0].paid, '100')
    console.log('PASS FX disclosure/retry, backup roundtrip, atomic refusal, reward CSV/PDF and layout', width)
    await c.close()
  }
  const { c } = await fixture(390), p = await c.newPage()
  await p.goto(H + '/method')
  const imported = { version: 2, address: W, importedAt: Math.floor(Date.now()/1000), ...raw, earliest: raw.facts[0].time, limits: [], truncated: false, unread: 0, fromCoinGecko: 0, drops: 0, coingecko: 'ok' }
  await p.evaluate(async ([W, text]) => {
    const imported = JSON.parse(text, (_, value) => value && typeof value === 'object' && typeof value.$n === 'string' ? BigInt(value.$n) : value)
    await new Promise((resolve, reject) => { const req = indexedDB.open('keyval-store'); req.onupgradeneeded = () => req.result.createObjectStore('keyval'); req.onerror = () => reject(req.error); req.onsuccess = () => { const tx = req.result.transaction('keyval', 'readwrite'); tx.objectStore('keyval').put(imported, 'offset:import:' + W); tx.oncomplete = () => { req.result.close(); resolve() } } })
  }, [W, JSON.stringify(imported)])
  await p.goto(H + '/w/' + W + '/export'); await p.locator('#restore-answers').waitFor()
  await p.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('Synthetic quota failure', 'QuotaExceededError') } })
  await upload(p, copy(W)); await p.getByText('Answers restored. Your worksheet has been recalculated.').waitFor()
  await p.getByText(/This browser.*saving your work/).waitFor()
  await p.getByRole('link', { name: 'Download a copy of your answers' }).click()
  assert.equal(JSON.parse((await file(p, 'Download answers copy')).toString()).entries[0].paid, '100')
  console.log('PASS IndexedDB failure still permits an answers download')
  await c.close()
} finally { await b.close() }
