# Offset

**See what you gained or lost on Solana in 2026, in naira.** Paste a wallet address, review your trades, preview what a sale could change, and hand your accountant a PDF or spreadsheet with a source behind every row. No sign-up.

**[Try it: offset-cyan.vercel.app](https://offset-cyan.vercel.app)**

Built for Nigerian Solana traders, for the Long Tail hackathon (CoinGecko × Superteam), Consumer Apps track.

![Offset's home page](docs/home.png)

## Why

Nigeria's tax guidelines say to work out each crypto gain in dollars, oldest purchase first, then convert it to naira at the Central Bank's rate on the day of sale. Doing it in naira from the start gives a different answer, because the naira moved too. Few people can work that out by hand from a wallet.

A wallet usually can't support every sale. Tokens arrive from an exchange with no cost attached, and the Central Bank publishes no rate on weekends. Offset says "4 of 6 sales counted", lists what it left out, and gives the reason for each.

## What it does

- **Result.** Realised gains and losses for the year, counting only sales with a known cost, price and official rate.
- **Sales.** Every sale, the purchases it used, and links to the transaction, price source and rate.
- **Costs.** Add what you paid for tokens that arrived by transfer. It stays on your device and is labelled "Entered by you" everywhere, including both downloads.
- **Sell.** Pick something you hold, get a live Jupiter quote, and see how selling would change your result. If you go ahead, your own wallet signs it.
- **Export.** A PDF and a CSV whose rows add up to their totals.

## How Coingecko API is used

Data by Coingecko API. Offset needs these, all called from the server:

| Endpoint | What for |
|---|---|
| `/onchain/networks/solana/wallets/{address}/trades` | The dollar value of each past trade, at the moment it happened |
| `/onchain/networks/solana/wallets/{address}/transfers` | Token deposits that never name the wallet, so a plain Solana history misses them |
| `/onchain/wallets/{address}/balances` | What the wallet holds now, and what it's worth |
| `/coins/{id}/market_chart/range` | Hourly prices for SOL and listed tokens |
| `/onchain/networks/solana/tokens/{address}/ohlcv/minute` | Minute prices for long-tail tokens |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Names, decimals and liquidity |

The wallet endpoints accept at most 30 days at a time. Offset walks back in 30-day windows that share an edge, and drops repeats.

## How Solana is used

- **Reading.** Transactions come from RPC (`getSignaturesForAddress`, `getTransaction`, version 1 included). Balances recorded before and after each transaction show whether any are missing.
- **Recognising trades.** Only plain swaps through a known exchange count. Lending, staking, liquidity and bridges are set aside for review.
- **Selling.** `swap/v2/build` from Jupiter. Offset checks every program in the transaction, simulates it, and shows the minimum you'd receive before your wallet is asked to sign. Offset adds no fee and never holds keys or tokens.

## Set up

Needs Node 22 or newer.

```
npm install
cp .env.example .env
npm run dev
```

| Variable | Needed | For |
|---|---|---|
| `COINGECKO_API_KEY` | Yes | A CoinGecko plan that includes the onchain wallet endpoints |
| `SOLANA_RPC_URL` | Strongly advised | The public endpoint reads about one transaction a second |
| `JUPITER_API_KEY` | No | Faster quotes |
| `EXAMPLE_WALLET` | No | The wallet behind `/example`. Only use one whose owner agreed |

```
npm test                             # calculation, import and export tests
npm run typecheck
npm run check:fx                     # live Central Bank rates
npm run check:import -- <address>    # read a whole wallet and compare balances with Solana
```

## Method

1. Cost and proceeds in US dollars, oldest purchase first (FIFO).
2. The result converts to naira at the Central Bank's NFEM weighted average for the day of sale.
3. Anything missing a cost, price or rate is left out of the total, with the reason.

Prices, in order: the stablecoin side of the trade at $1, CoinGecko's record of that trade, CoinGecko's SOL price within an hour, the token's pool within 15 minutes, a listed token's price within an hour.

## Limits

- **Not tax advice, and not a tax return.** No accountant has reviewed the method yet.
- One wallet at a time, for 2026. Exchange trades and other wallets aren't seen.
- The guidelines want prices from a source the Nigeria Revenue Service has approved. We found no published list as of 9 December 2026.
- No official rate on weekends and holidays: those sales show dollars, say "Awaiting exchange-rate review", and stay out of the naira total.
- Reads up to 3,000 transactions, and says so when there are more.
- Network fees aren't added to costs, because the guidelines don't say how to treat them.

## Privacy

Nothing is stored on a server. Wallet data and costs you type in stay in your browser. Your address goes to Solana and CoinGecko, and to Jupiter if you preview a sale. Wallet pages aren't indexed.

## After 31 December 2026

The hackathon's CoinGecko access ends then. After that, set `COINGECKO_API_KEY` to a key on a paid plan. Without one, trades against a dollar stablecoin still work, and the rest say no price was found.

## Sources

- [NRS Information Circular 2026/21, Guidelines on the Taxation of Virtual Assets](https://nrs.gov.ng/uploads/Guidelines_on_taxation_of_Virtual_Assets_31_7_26_7cd2ef8dab.pdf), sections 9.1 to 9.4
- [Central Bank of Nigeria exchange rates](https://www.cbn.gov.ng/rates/ExchRateByCurrency.html)
- [CoinGecko API](https://www.coingecko.com/en/api/) and [Jupiter](https://developers.jup.ag)
