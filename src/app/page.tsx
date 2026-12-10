import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Decimal } from 'decimal.js'
import { CBN_API, CBN_PAGE, lagosDate, parseCbn } from '@/engine/fx.ts'
import { NRS } from '@/lib/links.ts'
import { day, ngn, REPORT_YEAR } from '@/lib/words.ts'
import { AddressForm } from '@/ui/address-form.tsx'
import { Halftone } from '@/ui/halftone.tsx'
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
    return { last, low: Decimal.min(...all), high: Decimal.max(...all), missing: days - year.length, days, series: all.map((x) => x.toNumber()) }
  } catch {
    return null
  }
}

const FAQ: [string, string][] = [
  ['Is this my tax bill?', 'No. It’s what you gained or lost on the sales Offset can support, in the wallets you add. Your tax also depends on your exchange trades, your income and things only you and your accountant know.'],
  ['Why are some sales left out?', 'Because a number would be a guess. Usually the tokens arrived from an exchange, so the cost isn’t on the blockchain, or the Central Bank published no dollar rate that day. Each one says why.'],
  ['Can I add what I paid on an exchange?', 'Yes. Open Gaps and add the date, amount and total you paid. If you don’t remember, Offset can estimate it from CoinGecko’s price that day. Either way it’s marked as yours or as an estimate, including in your downloads.'],
  ['What if I sent tokens to another wallet?', 'If it’s your own wallet, add it on the Result page and Offset reads both as one. Otherwise Offset asks whether it was your own account, a gift, or a payment. Only a payment is a sale.'],
  ['Do I need to connect my wallet?', 'Only if you choose to sell something. Then your own wallet asks you to approve it. Offset never holds your tokens or keys.'],
  ['Who can see what I enter?', 'Costs you enter stay in this browser. Your public wallet address goes to Solana and CoinGecko to look up trades, and to Jupiter if you preview a sale.'],
  ['Does it cost anything?', 'No. If you sell, Solana charges its usual small network fee.'],
]
const READING = ['Finding your transactions', 'Asking CoinGecko for trades and deposits', 'Reading each transaction on Solana', 'Checking for anything missing', 'Pricing your trades']
export default async function Home() {
  const fx = await rates()
  return (
    <main id="main" className="home">
      <section className="hero">
        <div className="sign"><Halftone plate="naira" ink="#6ba36c" ink2="#3f8a55" cell={8} /></div>
        <div className="in">
          <div className="pitch">
            <p className="who">For Nigerian Solana traders</p>
            <h1>See what you gained or lost on Solana, in naira.</h1>
            <p className="lead">Review your {REPORT_YEAR} trades, preview what a sale could change, and download the records for your accountant.</p>
            <AddressForm />
          </div>
          <div className="trio">
            <div><h3>Only what can be supported</h3><p>A sale counts when its cost, price and exchange rate are all known. The rest are listed, with the reason.</p></div>
            <div><h3>A source behind every row</h3><p>Open any sale to see the transaction, the purchases it used, the price and the rate.</p></div>
            <div><h3>Made for your accountant</h3><p>Download a PDF and a spreadsheet. Both show the same totals as your screen.</p></div>
          </div>
        </div>
      </section>

      {fx && (
        <section className="stats dark">
          <div className="in">
            <div className="say">
              <h2>The naira moved too</h2>
              <p>So the date of every sale matters. Work a trade out in naira from the start and a loss in dollars can look like a gain. These are the <a href={CBN_PAGE}>Central Bank of Nigeria</a>’s own rates.</p>
            </div>
            <dl>
              <div><dt>for a dollar on {day(Date.parse(`${fx.last.d}T11:00:00Z`) / 1000)}</dt><dd className="num">{ngn(fx.last.rate)}</dd></div>
              <div><dt>lowest to highest rate so far in {REPORT_YEAR}</dt><dd className="num">{ngn(fx.low, 0)} – {ngn(fx.high, 0)}</dd></div>
              <div><dt>days this year had no official rate</dt><dd className="num">{fx.missing} of {fx.days}</dd></div>
            </dl>
          </div>
          <div className="chart" role="img" aria-label={`Naira per dollar through ${REPORT_YEAR}, between ${ngn(fx.low, 0)} and ${ngn(fx.high, 0)}`}><Halftone plate="rate" ink="#5c9a68" ink2="#eaf3dc" cell={7} drift={0.6} data={fx.series} /></div>
        </section>
      )}

      <section className="band">
        <div className="in">
          <div className="intro" data-reveal>
            <h2>Your wallet shows what moved. It doesn’t always show what you paid.</h2>
            <p>That’s what makes a year of trades so hard to turn into a naira record.</p>
          </div>
          <div className="prints">
            <article className="print" data-reveal>
              <div className="plate leaf"><Halftone plate="swap" ink="#1d5a34" ink2="#8ab23f" cell={6} drift={0.5} /></div>
              <div><h3>Swaps count as sales</h3><p>Trade one token for another and you’ve sold the first one.</p></div>
            </article>
            <article className="print" data-reveal style={at(1)}>
              <div className="plate mono"><Halftone plate="queue" ink="#131812" ink2="#1d5a34" cell={6} drift={0.7} /></div>
              <div><h3>Oldest sold first</h3><p>So a {REPORT_YEAR} sale can use something you bought years ago.</p></div>
            </article>
            <article className="print" data-reveal style={at(2)}>
              <div className="plate forest"><Halftone plate="tag" ink="#e3efcf" cell={6} drift={0.7} /></div>
              <div><h3>Deposits arrive without a price</h3><p>Tokens from an exchange don’t say what you paid for them. You can add it.</p></div>
            </article>
            <article className="print" data-reveal style={at(3)}>
              <div className="plate night"><Halftone plate="month" ink="#eef2e4" ink2="#5f8f5a" cell={6} drift={0.4} /></div>
              <div><h3>Weekends have no rate</h3><p>The Central Bank publishes none, so Offset shows dollars and waits instead of guessing.</p></div>
            </article>
          </div>
        </div>
      </section>

      <section className="band alt">
        <div className="in">
          <div className="split">
            <div data-reveal>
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

      <section className="band steps">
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

      <section className="band faq" id="faq">
        <div className="in split">
          <div data-reveal><h2>Questions</h2></div>
          <div data-reveal style={{ gap: 0 }}>{FAQ.map(([q, a]) => <details key={q} name="faq"><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <section className="close dark">
        <Halftone plate="ground" ink="#3f7f50" cell={9} />
        <div className="in">
          <h2>Review your {REPORT_YEAR} Solana trades</h2>
          <p>All it needs is a wallet address.</p>
          <Link className="button" href="/#address">Paste an address</Link>
        </div>
      </section>
    </main>
  )
}
