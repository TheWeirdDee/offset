// Browser regressions against the built app. Synthetic example only; no funds move.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rows as csvRows } from '../src/lib/exchange.ts'
const H = process.env.SITE || 'http://localhost:3199'
const rates = JSON.parse(readFileSync('src/lib/saved.json', 'utf8')).rates
const output = process.env.QA_OUTPUT || 'docs/frontend-verification'
mkdirSync(output, { recursive: true })
const browser = await chromium.launch()
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 960 } })
    const errors = []
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/api/fx', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ rates, stale: false, savedAt: 1796880000 }) }))
    await page.goto(H)
    await page.getByRole('heading', { name: 'See what you gained or lost on Solana, in naira.' }).waitFor()
    assert.equal(await page.locator('html').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(14, 18, 13)')
    await page.locator('.stagecard .review').waitFor()
    assert(await page.locator('.stagecard .review').innerText().then(t => t.includes('Illustrative example') && t.includes('sales counted')))
    await page.screenshot({ path: `${output}/home-${width}.png`, fullPage: false })
    await page.screenshot({ path: `${output}/home-full-${width}.png`, fullPage: true })
    await page.goto(H + '/#faq')
    await page.locator('.faq .story').waitFor()
    await page.getByText('Is this my tax bill?', { exact: true }).click()
    await page.getByText('No. It’s what you gained or lost', { exact: false }).waitFor()
    await page.screenshot({ path: `${output}/faq-${width}.png` })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    assert(await page.locator('.story').innerText().then(t => t.includes('Included in the review')))
    await page.goto(H + '/w/example/costs')
    await page.locator('#exchange-file').waitFor()
    await page.locator('#exchange-file').setInputFiles({ name: 'purchases.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Token,Amount bought,Total paid,Currency\n2026-03-09,WIF,900,150,USD\n2026-02-30,WIF,1,10,USD') })
    await page.getByText('1 purchase records matched', { exact: true }).waitFor()
    assert(await page.getByRole('button', { name: 'Add reviewed purchases' }).isDisabled())
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Add reviewed purchases' }).click()
    await page.getByText('1 purchase records added.', { exact: false }).waitFor()
    await page.screenshot({ path: `${output}/import-${width}.png` })
    // Re-upload cannot duplicate an applied acquisition.
    await page.locator('#exchange-file').setInputFiles({ name: 'purchases.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Token,Amount bought,Total paid,Currency\n2026-03-09,WIF,900,150,USD') })
    await page.getByText('0 purchase records matched', { exact: true }).waitFor()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    const waiting = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download answers copy' }).click()
    const download = await waiting, stream = await download.createReadStream(), chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    const answers = JSON.parse(Buffer.concat(chunks).toString())
    assert.equal(answers.entries.filter(e => e.source === 'exchange file').length, 1)
    assert.equal(answers.entries[0].paid, '150')
    const csvWaiting = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download spreadsheet (CSV)' }).click()
    const csvDownload = await csvWaiting, csvStream = await csvDownload.createReadStream(), csvChunks = []
    for await (const chunk of csvStream) csvChunks.push(chunk)
    const exported = csvRows(Buffer.concat(csvChunks).toString())
    assert(exported.some(row => row[1] === 'WIF' && row[5] === '150' && row[13]?.includes('Entered by you')), 'corrected purchase reaches CSV')
    await page.getByRole('link', { name: 'Result', exact: true }).click()
    await page.getByRole('heading', { name: 'What is covered?' }).waitFor()
    await page.getByText('What CoinGecko contributed', { exact: true }).click()
    await page.getByText('Swaps valued from trade records', { exact: true }).waitFor()
    for (const route of ['/w/example', '/w/example/trades', '/w/example/costs', '/w/example/export', '/method']) {
      await page.goto(H + route); await page.locator('h1').waitFor()
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width} ${route}`)
      if (width === 390 && route === '/w/example') await page.screenshot({ path: 'docs/result.png' })
      if (width === 390 && route === '/w/example/costs') await page.screenshot({ path: 'docs/gaps.png' })
    }
    await page.goto(H + '/demo')
    await page.locator('video').waitFor()
    const media = await page.locator('video').evaluate(v => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Video metadata timed out')), 15000)
      const done = () => { clearTimeout(timer); resolve({ duration: v.duration, width: v.videoWidth, height: v.videoHeight }) }
      v.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Video failed to load')) }, { once: true })
      if (v.readyState >= 1) done(); else v.addEventListener('loadedmetadata', done, { once: true })
    }))
    assert(media.duration > 0 && media.duration < 180, `demo duration ${media.duration}`)
    assert.equal(media.width, 1280)
    await page.locator('video').evaluate(async v => { v.muted = true; await v.play(); v.pause(); v.currentTime = 90 })
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${output}/demo-${width}.png` })
    assert.deepEqual(errors, [])
    await context.close()
    console.log(`PASS dark frontend, FAQ, reduced motion, CSV review/apply/dedup/export, ${media.duration}s video and layout at ${width}px`)
  }
} finally { await browser.close() }
