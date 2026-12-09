import Link from 'next/link'
import { NRS } from '@/lib/links.ts'
import { AddressForm } from '@/ui/address-form.tsx'

const FAQ: [string, string][] = [
  ['Is this my tax bill?', 'No. It’s what you gained or lost on the sales Offset can support, in one wallet. Your tax also depends on your other wallets, your income and things only you and your accountant know.'],
  ['What can Offset do with my wallet?', 'With an address, it can only look. If you choose to sell something, your own wallet asks you to approve it first. Offset never holds your tokens or keys.'],
  ['Why are some sales left out?', 'Because a number would be a guess. Usually the tokens arrived from an exchange, so the cost isn’t on the blockchain, or the Central Bank published no dollar rate that day. Each one says why.'],
  ['Who can see what I type in?', 'Nobody. Costs you add stay on your device. Your wallet address is sent to Solana, CoinGecko and, if you preview a sale, Jupiter, to look things up.'],
  ['Does it cost anything?', 'No. If you sell, Solana charges its usual small network fee.'],
]

export default function Home() {
  return (
    <main id="main" className="home">
      <section className="hero">
        <div>
          <h1>See what you gained or lost on Solana, in naira.</h1>
          <p className="lead">Review your 2026 trades, preview what a sale could change, and export the records for your accountant.</p>
          <AddressForm />
          <p><Link href="/example">Explore a real example</Link></p>
        </div>
        <figure className="worked">
          <figcaption>How one trade works out <small>The tax guidelines’ own example</small></figcaption>
          <dl className="sum">
            <div><dt>Sold 2 ETH</dt><dd className="num">$4,000</dd></div>
            <div><dt>What it cost</dt><dd className="num">$3,000</dd></div>
            <div className="rule"><dt>Gain in dollars</dt><dd className="num gain">$1,000</dd></div>
            <div><dt>Naira per dollar that day</dt><dd className="num">₦1,600</dd></div>
            <div className="total"><dt>Gain in naira</dt><dd className="num gain">₦1,600,000</dd></div>
          </dl>
        </figure>
      </section>

      <section className="steps">
        <h2>From a wallet address to something your accountant can check</h2>
        <ol>
          <li><h3>Paste your address</h3><p>Offset reads your trades straight from Solana. CoinGecko fills in what each one was worth at the time, and finds deposits that don’t show up under your address.</p></li>
          <li><h3>See what counts</h3><p>Every sale is matched to what you paid, oldest purchase first. Anything that can’t be supported is left out, with the reason.</p></li>
          <li><h3>Preview a sale</h3><p>Pick something you hold and see what you’d really receive and how it would change your 2026 result. Sell it only if you want to.</p></li>
          <li><h3>Hand it over</h3><p>Download a PDF and a spreadsheet with the price, the exchange rate and the transaction behind every row.</p></li>
        </ol>
      </section>

      <section className="why">
        <h2>Why not just convert everything to naira?</h2>
        <p>Because the naira moved too. If you bought at ₦1,000 to the dollar and sold at ₦1,500, a trade that lost you dollars can look like a gain. <a href={NRS}>The tax guidelines</a> say to work out the gain in dollars first, then convert it at the Central Bank’s rate on the day you sold. Offset does it that way. <Link href="/method">See the full method</Link></p>
      </section>

      <section className="faq">
        <h2>Questions</h2>
        {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>
    </main>
  )
}
