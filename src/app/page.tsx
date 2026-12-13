import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Decimal } from 'decimal.js'
import { CBN_API, CBN_PAGE, lagosDate, parseCbn, type FxTable } from '@/engine/fx.ts'
import { NRS } from '@/lib/links.ts'
import { showcase } from '@/lib/showcase.ts'
import { savedRates, SAVED_AT } from '@/lib/saved.ts'
import { day, ngn, REPORT_YEAR } from '@/lib/words.ts'
import { AddressForm } from '@/ui/address-form.tsx'
import { Halftone } from '@/ui/halftone.tsx'
import { Drift, Questions, Review, Walkthrough } from '@/ui/landing.tsx'
import './home.css'

export const revalidate = 3600
const at = (i: number) => ({ '--i': i }) as CSSProperties
const noon = (d: string) => Date.parse(`${d}T11:00:00Z`) / 1000

/** Real Central Bank figures, or nothing at all. */
async function rates() {
  try {
    const res = await fetch(CBN_API, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) })
    const table: FxTable = parseCbn(await res.json())
    const today = lagosDate(Date.now() / 1000)
    const year = [...table].flatMap(([d, v]) => (d.startsWith(`${REPORT_YEAR}-`) && d < today && 'rate' in v ? [{ d, rate: v.rate }] : [])).sort((a, b) => a.d.localeCompare(b.d))
    const last = year.at(-1)
    if (!last) return null
    const all = year.map((x) => x.rate)
    const until = Math.min(Date.parse(today), Date.parse(`${REPORT_YEAR + 1}-01-01`))
    const days = Math.round((until - Date.parse(`${REPORT_YEAR}-01-01`)) / 86400_000)
    return { table, dates: year.map((x) => x.d), last, low: Decimal.min(...all), high: Decimal.max(...all), missing: days - year.length, days, series: all.map((x) => x.toNumber()) }
  } catch {
    return null
  }
}

const FAQ: [string, string][] = [
  ['Is this my tax bill?', 'No. It’s what you gained or lost on the sales Offset can support, in the wallets you add. Your tax also depends on your exchange trades, your income and things only you and your accountant know.'],
  ['Why are some sales left out?', 'Because a number would be a guess. Usually the tokens arrived from an exchange, so the cost isn’t on the blockchain, or the Central Bank published no dollar rate that day. Each one says why.'],
  ['Can I add what I paid on an exchange?', 'Yes. Open Gaps and add the date, amount and total you paid. If you don’t remember, Offset can use CoinGecko’s price on the day the tokens arrived. That’s marked as an estimate, and what you enter is marked as yours, including in your downloads.'],
  ['What if I sent tokens to another wallet?', 'If it’s your own wallet, add it on the Result page and Offset reads both as one. Otherwise Offset asks whether it was your own account, a gift, or a payment. Only a payment is a sale.'],
  ['Do I need to connect my wallet?', 'Only if you choose to sell something. Then your own wallet asks you to approve it. Offset never holds your tokens or keys.'],
  ['Who can see what I enter?', 'Costs you enter stay in this browser. Your public wallet address goes to Solana and CoinGecko to look up trades, and to Jupiter if you preview a sale.'],
  ['Does it cost anything?', 'No. If you sell, Solana charges its usual small network fee.'],
]

export default async function Home() {
  const fx = await rates()
  const show = showcase(fx?.table ?? savedRates(), Math.floor(Date.now() / 1000))
  const w = show?.worked
  // Where the worked sale falls on the year's rates.
  const spot = fx && w ? fx.dates.indexOf(w.day) : -1
  const pin = fx && spot >= 0 ? { left: `${(spot / (fx.series.length - 1)) * 100}%`, top: `${(0.16 + 0.56 * (1 - (fx.series[spot]! - fx.low.toNumber()) / (fx.high.toNumber() - fx.low.toNumber() || 1))) * 100}%` } : null
  return (
    <main id="main" className="home">
      <section className="hero">
        <div className="in">
          <div className="pitch">
            <p className="who"><span className="eyebrow-dot" /> For Nigerian Solana traders</p>
            <h1>See what you gained or lost on Solana, in naira.</h1>
            <p className="lead">Review your {REPORT_YEAR} Solana sales, see what’s missing, and download a naira worksheet for your accountant.</p>
            <AddressForm />
          </div>
          <div className="stagecard">
            <Drift by={90} className="sign"><Halftone plate="naira" ink="#2f6a3f" ink2="#7fa640" cell={8} /></Drift>
            {show && <Drift by={-50} className="lift"><Review show={show} /></Drift>}
            {!fx && <p className="preview-provenance">Illustrative review uses saved CBN rates from {day(SAVED_AT)}. Live exchange rates are temporarily unavailable.</p>}
          </div>
        </div>
      </section>

      <section className="band problem">
        <div className="in">
          <div className="intro" data-reveal>
            <h2>Your wallet shows what moved. It doesn’t always show what you paid.</h2>
          </div>
          <div className="bento">
            <article className="card wide journey" data-reveal>
              <div className="plate"><Halftone plate="tag" ink="#2c5c38" cell={6} drift={0.7} /></div>
              <div className="words">
                <h3>You bought SOL on an exchange, moved it to your wallet, then swapped it</h3>
                <p>The wallet shows the swap. It may have no record of what you paid.</p>
              </div>
              <ol className="hops">
                <li><span>Exchange</span><b>Bought SOL</b><small>Only the exchange knows the price</small></li>
                <li><span>Your wallet</span><b>SOL arrives</b><small className="chip wait">Purchase cost missing</small></li>
                <li><span>Swap</span><b>SOL for USDC</b><small className="chip wait">Left out, until you add it</small></li>
              </ol>
            </article>
            <article className="card" data-reveal style={at(1)}>
              <div className="plate"><Halftone plate="month" ink="#dfe8cf" ink2="#4c7a50" cell={6} drift={0.4} /></div>
              <div className="words"><span className="chip wait">Awaiting exchange-rate review</span><h3>Weekends have no rate</h3><p>The Central Bank publishes none, so Offset shows dollars and waits instead of guessing.</p></div>
            </article>
            <article className="card" data-reveal>
              <div className="plate"><Halftone plate="swap" ink="#4f8f5b" ink2="#a9cf63" cell={6} drift={0.5} /></div>
              <div className="words"><h3>Swaps count as sales</h3><p>Trade one token for another and you’ve sold the first one.</p></div>
            </article>
            <article className="card wide old" data-reveal style={at(1)}>
              <div className="plate"><Halftone plate="queue" ink="#4f8f5b" ink2="#c9e58f" cell={6} drift={0.25} /></div>
              <div className="words"><h3>Oldest sold first</h3><p>So a {REPORT_YEAR} sale can use something you bought years ago. Each result lists the purchases behind it.</p></div>
            </article>
          </div>
        </div>
      </section>

      {show && <section className="band steps"><Walkthrough show={show} /></section>}

      <section className="band method">
        <div className="in">
          <div className="intro" data-reveal>
            <h2>Dollars first, naira last</h2>
            <p><a href={NRS}>Nigeria’s tax guidelines</a> say to work out the gain in dollars, then convert it at the Central Bank’s rate for the day you sold. <Link href="/method">See the full method</Link></p>
          </div>
          <div className="money">
            {fx && (
              <figure className="card ratecard" data-reveal>
                <figcaption><b>Naira per dollar, {REPORT_YEAR}</b><a href={CBN_PAGE}>Central Bank of Nigeria</a></figcaption>
                <div className="chart">
                  <Halftone plate="rate" ink="#3d7a4c" ink2="#e6f2cf" cell={6} drift={0.5} data={fx.series} />
                  <span className="sr">Between {ngn(fx.low, 0)} and {ngn(fx.high, 0)}.</span>
                  {pin && w && <span className="pin" style={pin}><i /><b className={spot > fx.series.length / 2 ? 'flip' : ''}>{w.rate}<small>{w.date}, the sale</small></b></span>}
                </div>
                <div className="axis"><span>{day(noon(fx.dates[0]!))}</span><span>{day(noon(fx.last.d))}</span></div>
                <dl>
                  <div><dt>Lowest</dt><dd className="num">{ngn(fx.low, 0)}</dd></div>
                  <div><dt>Highest</dt><dd className="num">{ngn(fx.high, 0)}</dd></div>
                  <div><dt>Days without a published rate</dt><dd className="num">{fx.missing} of {fx.days}</dd></div>
                </dl>
              </figure>
            )}
            {w ? (
              <figure className="paper worked" data-reveal style={at(1)}>
                <figcaption>One sale, worked out<small>Illustrative example, {w.date}</small></figcaption>
                <dl className="sum">
                  <div><dt>Sold {w.quantity} {w.token}</dt><dd className="num">{w.proceeds}</dd></div>
                  <div><dt>What it cost</dt><dd className="num">{w.cost}</dd></div>
                  <div className="rule"><dt>Result in dollars</dt><dd className={`num ${w.loss ? 'loss' : 'gain'}`}>{w.usd}</dd></div>
                  <div><dt>Naira per dollar that day</dt><dd className="num">{w.rate}</dd></div>
                  <div className="total"><dt>Result in naira</dt><dd className={`num ${w.loss ? 'loss' : 'gain'}`}>{w.ngn}</dd></div>
                </dl>
              </figure>
            ) : null}
          </div>
          <ol className="chain" aria-label="Where each number comes from">
            <li data-reveal><span>1</span><h3>Solana transaction</h3><p>Solana records the on-chain transactions Offset can inspect. Trades made on an exchange may need records you supply.</p><a href="https://solscan.io">Every row links to Solscan</a></li>
            <li data-reveal style={at(1)}><span>2</span><h3>CoinGecko dollar price</h3><p>What the trade was worth at that moment. When there’s no price, the sale is left out.</p><a href="https://www.coingecko.com/en/api/">CoinGecko API</a></li>
            <li data-reveal style={at(2)}><span>3</span><h3>Central Bank rate</h3><p>Offset uses the CBN’s published rate for the date of the sale, when available.</p><a href={CBN_PAGE}>CBN rates</a></li>
            <li data-reveal style={at(3)}><span>4</span><h3>Your worksheet row</h3><p>The sale, its cost, the price, the rate and the result, with links back to each.</p>{w && <Link href={w.href}>Open this one</Link>}</li>
          </ol>
        </div>
      </section>

      <section className="band faq" id="faq">
        <Questions show={show}>{FAQ.map(([q, a]) => <details key={q} name="faq"><summary>{q}</summary><p>{a}</p></details>)}</Questions>
      </section>

      <section className="close">
        <div className="in closing">
          <Halftone plate="ground" ink="#3f7f50" cell={8} />
          <div>
            <h2>Review your {REPORT_YEAR} Solana trades</h2>
            <p>All it needs is a wallet address.</p>
          </div>
          <Link className="button primary" href="/#address">Paste an address</Link>
        </div>
      </section>
    </main>
  )
}
