// Records the real example UI, with explicit illustrative-data captions. No wallet is signed.
import { chromium } from 'playwright'
import { readFileSync, mkdirSync, copyFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const H = process.env.SITE || 'http://localhost:3199'
const saved = JSON.parse(readFileSync('src/lib/saved.json', 'utf8'))
const browser = await chromium.launch()
mkdirSync('public', { recursive: true })
mkdirSync('internal/demo-recording', { recursive: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, recordVideo: { dir: 'internal/demo-recording', size: { width: 1280, height: 900 } }, reducedMotion: 'reduce' })
await context.route('**/api/fx', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ rates: saved.rates, stale: true, savedAt: saved.savedAt }) }))
const page = await context.newPage()
const caption = async (title, body, seconds = 15) => {
  await page.evaluate(([title, body]) => {
    let box = document.getElementById('recording-caption')
    if (!box) { box = document.createElement('aside'); box.id = 'recording-caption'; document.body.append(box) }
    box.style.cssText = 'position:fixed;bottom:14px;left:24px;right:24px;z-index:99999;border:1px solid #687d51;border-radius:18px;background:#102016f5;color:#f4f6ee;padding:18px 24px;box-shadow:0 8px 40px #0008;font:18px/1.5 system-ui;pointer-events:none'
    box.replaceChildren()
    const heading = document.createElement('strong'); heading.textContent = title; heading.style.cssText = 'display:block;color:#c3e09a;font-size:21px'
    const text = document.createElement('span'); text.textContent = body
    box.append(heading, text)
  }, [title, body])
  console.log(title)
  await page.waitForTimeout(seconds * 1000)
}
try {
  await page.goto(H)
  await page.locator('.stagecard .review').waitFor()
  await page.screenshot({ path: 'public/demo-poster.png' })
  await caption('Offset — a naira worksheet for Nigerian Solana traders', 'Paste a public Solana address. Review supported gains and losses, identify missing records, then export the working for an accountant.', 18)
  await page.goto(H + '/w/example')
  await page.getByRole('heading', { name: 'Your 2026 on Solana' }).waitFor()
  await caption('Illustrative trades. Genuine provider observations. No funds move.', 'This walkthrough uses the labeled example and saved historical CBN rates. It demonstrates the worksheet workflow, not a real mainnet sale.', 16)
  await page.locator('.sumbox').first().scrollIntoViewIfNeeded()
  await caption('A supported total, with exclusions visible', 'Only sales with usable costs, prices and exchange rates enter the naira total. An excluded sale is unknown — never silently zero.', 17)
  await page.getByRole('link', { name: 'Gaps', exact: true }).click()
  await page.locator('#exchange-file').waitFor()
  await page.locator('.exchange-import').scrollIntoViewIfNeeded()
  await caption('Bring purchase records that the blockchain cannot show', 'If you bought on an exchange, the wallet may show the deposit but not its acquisition cost. Upload history locally; the file stays in this browser.', 16)
  await page.locator('#exchange-file').setInputFiles({ name: 'illustrative-purchase.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Token,Amount bought,Total paid,Currency\n2026-03-09,WIF,900,150,USD') })
  await page.getByText('1 purchase records matched', { exact: true }).waitFor()
  await page.getByRole('checkbox').scrollIntoViewIfNeeded()
  await caption('Review before adding anything', 'This is an illustrative $150 purchase of 900 WIF, not a receipt from a real owner. Check the token, date and cost. Ambiguous symbols and malformed rows are not guessed.', 16)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Add reviewed purchases' }).click()
  await page.getByRole('link', { name: 'Result', exact: true }).click()
  await page.locator('.sumbox').first().scrollIntoViewIfNeeded()
  await caption('The worksheet recalculates from the entered record', 'The missing cost is now labeled as user supplied. Supported coverage and the result update. Estimates remain distinct from actual purchase records.', 17)
  await page.getByRole('link', { name: 'Sales', exact: true }).click()
  const row = page.locator('.rows > li').filter({ hasText: 'WIF' }).first()
  await row.getByRole('link').first().click()
  await page.locator('h1').waitFor()
  await caption('Follow one sale through its working', 'The sale detail shows purchase lots, dollar proceeds, the historical exchange rate when available, and the resulting naira figure. The example transactions remain labeled as fictional.', 18)
  await page.getByRole('link', { name: 'Export', exact: true }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PDF' }).click()
  const download = await waiting
  assert((await download.failure()) === null)
  await caption('Export the same working as PDF or CSV', 'The report lists supported and excluded sales with sources. The separate rewards appendix does not inflate disposal gains. This is a gain/loss worksheet, not tax owed.', 17)
  await page.locator('#copy').scrollIntoViewIfNeeded()
  await caption('Keep your answers. Know the limits.', 'Download a restorable answers copy. Offset covers Solana 2026; exchange and complex DeFi records need review. Try the example at offset-cyan.vercel.app. No mainnet signing is demonstrated here.', 18)
  const video = page.video()
  await context.close()
  copyFileSync(await video.path(), 'public/offset-demo.webm')
  console.log('Saved public/offset-demo.webm — captioned illustrative walkthrough, under 3 minutes')
} finally { await browser.close() }
