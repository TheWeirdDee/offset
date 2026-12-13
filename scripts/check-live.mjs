// Owner-supplied address; read-only browser import, navigation and exports.
// Usage: npm run check:live -- <address> (production app on port 3199).
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const address = process.argv[2]
assert(address, 'Supply a Solana wallet address')
const origin = process.env.SITE || 'http://localhost:3199'
const browser = await chromium.launch()
try {
  const width = Number(process.env.LIVE_WIDTH) || 390
  const output = process.env.QA_OUTPUT
  if (output) mkdirSync(output, { recursive: true })
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  const capture = async name => { if (output) await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true }) }
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin)
  await capture('home')
  await page.getByRole('textbox', { name: 'Your Solana wallet address' }).fill(address)
  await page.getByRole('button', { name: 'Review my trades', exact: true }).click()
  await page.getByRole('heading', { name: 'Your 2026 on Solana', exact: true }).waitFor({ timeout: 300_000 })
  const result = await page.locator('main').innerText()
  assert(!result.includes('couldn’t be read'), 'Wallet import has unread transactions')
  if (process.env.EXPECT_REVIEW === '1') {
    await page.getByText('2 · Purchase cost unknown', { exact: true }).waitFor()
    await page.getByText('1 · Earlier wallet activity needs review', { exact: true }).waitFor()
    assert(result.includes('6 of 9 sales counted'))
    assert(result.includes('2 counted sales'))
    assert(result.includes('Provisional'))
    console.log('PASS exclusion grouping 2 cost / 1 earlier activity; 2 provisional counted sales')
  }
  await capture('result')
  console.log('PASS real wallet imported through the address form')
  for (const [tab, heading] of [['Sales', 'Sales in 2026'], ['Gaps', 'Fill the gaps'], ['Sell', 'What a sale could change'], ['Export', 'Export for your accountant']]) {
    await page.getByRole('navigation', { name: 'This wallet' }).getByRole('link', { name: tab, exact: true }).click()
    await page.getByRole('heading', { name: heading, exact: true }).waitFor()
    if (tab === 'Sell') {
      await page.getByText('Checking what you hold…', { exact: true }).waitFor({ state: 'hidden', timeout: 65_000 })
      assert.equal(await page.getByText('Can’t see what you hold right now', { exact: true }).count(), 0, 'Live holdings unavailable')
    }
    if (tab === 'Gaps') assert(!/used it\.\./.test(await page.locator('main').innerText()), 'Double punctuation in deposit copy')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Mobile overflow on ${tab}`)
    console.log('PASS real wallet navigation and mobile layout:', tab)
    await capture(tab.toLowerCase())
    if (tab === 'Sales') {
      const first = page.locator('.rows > li a').first()
      if (await first.count()) {
        await first.click()
        await page.waitForURL('**/trades/*')
        await page.locator('main h1').waitFor()
        await capture('sale-detail')
      }
    }
  }
  for (const name of ['Download spreadsheet (CSV)', 'Download PDF']) {
    const waiting = page.waitForEvent('download')
    await page.getByRole('button', { name, exact: true }).click()
    const download = await waiting
    assert.equal(await download.failure(), null)
    const stream = await download.createReadStream(), chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    assert(bytes.length > 100)
    if (name.endsWith('PDF')) assert(bytes.subarray(0, 4).toString() === '%PDF')
    console.log('PASS real wallet export:', name, bytes.length, 'bytes')
  }
  await page.reload()
  await page.getByRole('button', { name: 'Download PDF', exact: true }).waitFor()
  assert.deepEqual(errors, [], 'Browser runtime errors')
  console.log('PASS saved wallet reopens after refresh; no browser runtime errors; no signing requested')
} finally { await browser.close() }
