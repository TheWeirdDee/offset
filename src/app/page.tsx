import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Decimal } from 'decimal.js'
import { CBN_API, CBN_PAGE, lagosDate, parseCbn } from '@/engine/fx.ts'
import { NRS } from '@/lib/links.ts'
import { day, ngn, REPORT_YEAR } from '@/lib/words.ts'
import { AddressForm } from '@/ui/address-form.tsx'
import { Tick } from '@/ui/motion.tsx'

export const revalidate = 3600
const at = (i: number) => ({ '--i': i }) as CSSProperties

/** Real Central Bank figures, or nothing at all. */
async function rates() {
  try {
    const res = await fetch(CBN_API, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) })
    const today = lagosDate(Date.now() / 1000)
    const year = [...parseCbn(await res.json())].flatMap(([d, v]) => (d.startsWith(`${REPORT_YEAR}-`) && d < today && 'rate' in v ? [{ d, rate: v.rate }] : [])).sort((a, b) => a.d.localeCompare(b.d))
    const last = year.at(-1)
    if (!last) return null
    const all = year.map((x) => x.rate)
    const days = Math.round((Date.parse(today) - Date.parse(`${REPORT_YEAR}-01-01`)) / 86400_000)
    return { last, low: Decimal.min(...all), high: Decimal.max(...all), missing: days - year.length, days }
  } catch {
    return null
  }
}

const FAQ: [string, string][] = [
  ['Is this my tax bill?', 'No. It’s what you gained or lost on the sales Offset can support, in one wallet. Your tax also depends on your other wallets, your income and things only you and your accountant know.'],
  ['Why are some sales left out?', 'Because a number would be a guess. Usually the tokens arrived from an exchange, so the cost isn’t on the blockchain, or the Central Bank published no dollar rate that day. Each one says why.'],
  ['Can I add what I paid on an exchange?', 'Yes. Open Gaps and add the date, amount and total you paid. It’s marked “Entered by you” wherever it’s used, including in your downloads.'],
  ['What if I sent tokens to another wallet?', 'Offset asks whether it was your own wallet or exchange, a gift, or a payment. The first two aren’t sales. A payment is.'],
  ['Do I need to connect my wallet?', 'Only if you choose to sell something. Then your own wallet asks you to approve it. Offset never holds your tokens or keys.'],
  ['Who can see what I enter?', 'Costs you enter stay in this browser. Your public wallet address goes to Solana and CoinGecko to look up trades, and to Jupiter if you preview a sale.'],
  ['Does it cost anything?', 'No. If you sell, Solana charges its usual small network fee.'],
]
const READING = ['Finding your transactions', 'Asking CoinGecko for trades and deposits', 'Reading each transaction on Solana', 'Checking for anything missing', 'Pricing your trades']
// Four weeks with the weekends marked.
const MONTH = Array.from({ length: 28 }, (_, i) => i % 7 > 4)

const Art = ({ still }: { still?: boolean }) => (
  <div className="art" aria-hidden="true">
    {!still && <video src="/art/naira.mp4" poster="/art/naira.webp" autoPlay muted loop playsInline preload="metadata" />}
    <img src="/art/naira.webp" alt="" loading="lazy" />
  </div>
)

export default async function Home() {
  const fx = await rates()
  return (
    <main id="main" className="home">
      <section className="hero">
        <i className="glow blue" /><i className="glow warm" />
        <Art />
        <div className="in pitch">
          <span className="pill dot">For Nigerian Solana traders</span>
          <h1>See what you gained or lost on Solana, in naira.</h1>
          <p className="lead">Review your {REPORT_YEAR} trades, preview what a sale could change, and download the records for your accountant.</p>
          <AddressForm />
        </div>
        <div className="in glass trio" data-reveal>
          <div><h3>Only what can be supported</h3><p>A sale counts when its cost, price and exchange rate are all known. The rest are listed, with the reason.</p></div>
          <div><h3>A source behind every row</h3><p>Open any sale to see the transaction, the purchases it used, the price and the rate.</p></div>
          <div><h3>Made for your accountant</h3><p>Download a PDF and a spreadsheet. Both show the same totals as your screen.</p></div>
        </div>
      </section>

      {fx && (
        <section className="stats">
          <div className="in" data-reveal>
            <header><span className="dot">Why the date of every sale matters</span><a href={CBN_PAGE}>Central Bank of Nigeria</a></header>
            <dl>
              <div><dt>for a dollar on {day(Date.parse(`${fx.last.d}T11:00:00Z`) / 1000)}</dt><dd className="num">{ngn(fx.last.rate)}</dd></div>
              <div><dt>lowest to highest rate so far in {REPORT_YEAR}</dt><dd className="num">{ngn(fx.low, 0)} – {ngn(fx.high, 0)}</dd></div>
              <div><dt>days this year had no official rate</dt><dd className="num">{fx.missing} of {fx.days}</dd></div>
            </dl>
          </div>
        </section>
      )}

      <section className="band light">
        <div className="in">
          <div className="centre" data-reveal>
            <h2>Your wallet shows what moved. It doesn’t always show what you paid.</h2>
            <p>That’s what makes a year of trades so hard to turn into a naira record.</p>
          </div>
          <div className="bento">
            <article className="card dark tall" data-reveal>
              <img src="/art/sheets.webp" alt="" loading="lazy" />
              <div><h3>The naira moved too</h3><p>Buy at ₦1,000 to the dollar and sell at ₦1,500, and a trade that lost you dollars can look like a gain.</p></div>
            </article>
            <article className="card" data-reveal style={at(1)}>
              <img src="/art/coins.webp" alt="" loading="lazy" style={{ objectPosition: '50% 0', height: '78%' }} />
              <div><h3>Swaps count as sales</h3><p>Trade one token for another and you’ve sold the first one.</p></div>
            </article>
            <article className="card dark navy" data-reveal style={at(2)}>
              <div className="pic queue" aria-hidden="true">{['2024', '2025', '2025', '2026', '2026'].map((y, i) => <span key={i} style={at(i)}>bought {y}<b>{i === 0 ? 'sold first' : ''}</b></span>)}</div>
              <div><h3>Old purchases still count</h3><p>The oldest is sold first, so a {REPORT_YEAR} sale can use something you bought years ago.</p></div>
            </article>
            <article className="card dark" data-reveal style={at(1)}>
              <img src="/art/gap.webp" alt="" loading="lazy" style={{ height: '72%' }} />
              <div><h3>Deposits arrive without a price</h3><p>Tokens from an exchange don’t say what you paid for them. You can add it.</p></div>
            </article>
            <article className="card" data-reveal style={at(2)}>
              <div className="pic month" aria-hidden="true">{MONTH.map((off, i) => <i key={i} className={off ? 'off' : ''} />)}</div>
              <div><h3>Weekends have no rate</h3><p>The Central Bank publishes none, so Offset shows dollars and waits instead of guessing.</p></div>
            </article>
          </div>
        </div>
      </section>

      <section className="band light grey">
        <div className="in">
          <div className="split">
            <div data-reveal>
              <span className="eyebrow">How the numbers work</span>
              <h2>Dollars first, naira last</h2>
              <p><a href={NRS}>Nigeria’s tax guidelines</a> say to work out the gain in dollars, then convert it at the Central Bank’s rate on the day you sold. Offset does it that way, oldest purchase first.</p>
              <Link className="button edge" href="/method">See the full method</Link>
            </div>
            <figure className="worked dark" data-reveal style={at(1)}>
              <figcaption>One trade, worked out<small>The tax guidelines’ own example</small></figcaption>
              <dl className="sum">
                <div><dt>Sold 2 ETH</dt><dd className="num">$4,000</dd></div>
                <div><dt>What it cost</dt><dd className="num">$3,000</dd></div>
                <div className="rule"><dt>Gain in dollars</dt><dd className="num gain">$1,000</dd></div>
                <div><dt>Naira per dollar that day</dt><dd className="num">₦1,600</dd></div>
                <div className="total"><dt>Gain in naira</dt><dd className="num gain">₦1,600,000</dd></div>
              </dl>
            </figure>
          </div>
          <div className="roles">
            <div data-reveal><h3>Solana</h3><p>has the record of every trade.</p></div>
            <div data-reveal style={at(1)}><h3>CoinGecko</h3><p>helps price trades with historical market data. When a price is missing, the sale is left out.</p></div>
            <div data-reveal style={at(2)}><h3>Central Bank of Nigeria</h3><p>sets the dollar rate for each day.</p></div>
          </div>
        </div>
      </section>

      <section className="band light steps">
        <div className="in split">
          <div data-reveal>
            <h2>From a wallet address to a worksheet</h2>
            <ol className="flow">
              <li><h3>Paste a wallet address</h3><p>Offset reads its trades and works out each result. It only looks.</p></li>
              <li><h3>Check your results</h3><p>See what counted, fill any gaps, and preview a sale if you want to.</p></li>
              <li><h3>Download your worksheet</h3><p>A PDF and a spreadsheet your accountant can check line by line.</p></li>
            </ol>
          </div>
          <div className="screen dark" data-reveal style={at(1)} aria-hidden="true">
            <h2 style={{ fontSize: '1.5rem' }}>Reading your wallet</h2>
            <ol>{READING.map((x, i) => <li key={x} style={at(i)}><Tick />{x}</li>)}</ol>
          </div>
        </div>
      </section>

      <section className="band light grey faq" id="faq">
        <div className="in split">
          <div data-reveal><h2>Questions</h2></div>
          <div data-reveal style={{ gap: 0 }}>{FAQ.map(([q, a]) => <details key={q} name="faq"><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <section className="close">
        <i className="glow blue" /><Art still />
        <div className="in glass" data-reveal>
          <h2>Review your {REPORT_YEAR} Solana trades</h2>
          <p>All it needs is a wallet address.</p>
          <Link className="button edge" href="/#address">Paste an address</Link>
        </div>
      </section>
    </main>
  )
}
