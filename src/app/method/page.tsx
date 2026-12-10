import type { Metadata } from 'next'
import { CBN_PAGE } from '@/engine/fx.ts'
import { NRS, PWC } from '@/lib/links.ts'

export const metadata: Metadata = { title: 'How it works' }

const G = ({ s }: { s: string }) => <a href={NRS}>Guidelines {s}</a>

export default function Method() {
  return (
    <main id="main" className="prose">
      <h1>How Offset works it out</h1>
      <p className="lead">The rules come from the Nigeria Revenue Service’s <a href={NRS}>Guidelines on the Taxation of Virtual Assets</a>, published 31 July 2026. <a href={PWC}>PwC’s summary</a> covers the same ground. Nobody has reviewed Offset’s method yet, and it isn’t tax advice.</p>

      <h2>The sum</h2>
      <ol>
        <li><b>What you sold it for</b>, in dollars, minus <b>what it cost</b>, in dollars. <G s="9.1.2" /></li>
        <li>The result, gain or loss, is converted to naira at the Central Bank’s rate for <b>the day you sold</b>. <G s="9.4(2)" /></li>
        <li>All the naira results are added together. <G s="9.4(3)" /></li>
      </ol>
      <p>The naira falling between buying and selling isn’t counted as a gain. <G s="illustration 2" /></p>

      <h2>Which purchase you sold</h2>
      <p>The oldest first, known as FIFO. <G s="9.3.3(3)" /> The guidelines also accept a weighted average if you’ve always used it. Offset doesn’t support that.</p>

      <h2>Swaps</h2>
      <p>Swapping one token for another counts as selling the first and buying the second. The new token’s cost is what the old one was worth. <G s="9.3.2" /></p>
      <p>Offset calls something a swap when one thing left your wallet, one thing arrived, you signed it, and it went through an exchange it recognises. Wrapping and unwrapping SOL isn’t a sale. <G s="10.1" /></p>

      <h2>Losses</h2>
      <p>A loss on crypto can only reduce gains on crypto. <G s="9.4(5)" /> Losses you don’t use carry forward. <G s="9.4(7)" /> So the end of the year isn’t a deadline for losing them.</p>

      <h2>Prices</h2>
      <p>For each trade, the first of these that exists:</p>
      <ol>
        <li>The dollar stablecoin on one side of the trade, at $1. <G s="9.1.1(2)" /></li>
        <li>CoinGecko’s record of that exact trade.</li>
        <li>CoinGecko’s SOL price, within an hour.</li>
        <li>CoinGecko’s price from the token’s main pool, at most 15 minutes before.</li>
        <li>CoinGecko’s price for a listed token, within an hour.</li>
      </ol>
      <p>If none fits, the trade is left out. The guidelines say prices must come from a source the revenue service has approved. <G s="9.2(2)" /> We found no published list as of 9 December 2026, so CoinGecko’s prices are unconfirmed and your result is an estimate.</p>

      <h2>Exchange rates</h2>
      <p>The <a href={CBN_PAGE}>Central Bank of Nigeria’s</a> weighted average, which it calls the official rate for the day. It publishes none on weekends and holidays, and the guidelines don’t say what to use then. Those sales show their dollar result, say “Awaiting exchange-rate review”, and stay out of the naira total. Offset never borrows another day’s rate.</p>

      <h2>What you type in</h2>
      <p>If you add what you paid for a deposit, it’s dated when you bought it and marked “Entered by you” in the app and both downloads. If it covers only part of a deposit, the rest stays unknown.</p>
      <p>If you don’t remember, Offset can use CoinGecko’s price when the tokens arrived. That isn’t what you paid, so it’s marked “Estimated”, and your result says how much of it rests on estimates. A reward or airdrop is different: its price on arrival <b>is</b> its cost. <G s="9.5(4)" /> That value is also income for the year, which Offset doesn’t work out.</p>

      <h2>Several wallets</h2>
      <p>Add your other wallets on the Result page and they’re worked out together. Moves between them aren’t sales, <G s="7.2.2" /> and the oldest purchase in any of them is used first.</p>

      <h2>When tokens leave your wallet</h2>
      <p>Offset can’t tell why, so it asks. Moving them to your own wallet isn’t a sale. <G s="7.2.2" /> Neither is staking. <G s="7.2.3" /> A gift isn’t taxed on the giver, <G s="7.1, item 15" /> but paying someone counts as a sale. <G s="7.1, item 5" /> Until you answer, the sales it could affect stay out of your total.</p>

      <h2>Very small unknowns</h2>
      <p>If no more than 1 part in 10,000 of a sale has no known cost, such as a few cents of spam, that part is treated as costing nothing and the sale still counts. It can only make a gain look slightly bigger, and the sale says so.</p>

      <h2>What’s left out</h2>
      <ul>
        <li>Lending, staking, liquidity pools, bridges and anything else that isn’t a plain swap or transfer.</li>
        <li>Sales of tokens whose cost isn’t known, or that tokens you haven’t explained yet might have touched.</li>
        <li>Trades on exchanges, and in wallets you haven’t added.</li>
        <li>Income, airdrops, stamp duty, tax already withheld, and the tax you’ll owe.</li>
      </ul>
      <p>Network fees reduce your SOL but aren’t treated as sales or added to costs, because the guidelines don’t say how to treat them. Deposits under 0.00001 SOL are ignored as spam.</p>

      <h2>Checking for gaps</h2>
      <p>Every Solana transaction records your balance before and after it. If the balance jumps between two of them, something is missing. Offset looks for it, and if it can’t be found, marks every sale it could affect.</p>

      <h2>Your privacy</h2>
      <p>Your history and anything you type stay in this browser, and you can remove them from the Result page. To look things up, your address goes through Offset’s server to Solana, CoinGecko and, when you preview a sale, Jupiter. Offset doesn’t keep it.</p>

      <h2>When CoinGecko access ends</h2>
      <p>Offset uses a hackathon key that stops on 31 December 2026. After that, new reviews need CoinGecko’s paid Analyst plan. Without it, Offset can still read Solana and work out trades against dollar stablecoins, and says the rest can’t be priced.</p>
    </main>
  )
}
