# Offset

**See what you gained or lost on Solana in 2026, in naira.** Paste a wallet address, review your trades, preview what a sale could change, and hand your accountant a PDF or spreadsheet with a source behind every row. No sign-up.

Built for Nigerian Solana traders, for the Long Tail hackathon (CoinGecko × Superteam), Consumer Apps track.

**[Watch the captioned walkthrough](https://offset-cyan.vercel.app/demo)** — under three minutes, using clearly labeled illustrative trades and saved historical provider rates. It demonstrates cost correction and export; it does not claim a real signed mainnet sale.

## Try it in 60 seconds

1. Open **[the example](https://offset-cyan.vercel.app/example)**. It needs no wallet. Its trades are made up and labelled so; its prices are CoinGecko's and its rates the Central Bank's.
2. Press **See the 3 left out** to see why some sales aren't counted, then **Gaps** to fill one in.
3. Press **Export** and download the PDF.

Then paste a Solana address at **[offset-cyan.vercel.app](https://offset-cyan.vercel.app)**. Reading is free and nothing is signed.

## Reproduce the real wallet review

Test address: `3fpynVD1VB4HeDi1eNXn4SpEyoGuCfhh3UNHemPPeP3i`. It belongs to someone else and was supplied for read-only testing. Do not connect a signing wallet or attempt to trade from it.

On 13 December 2026 it returned 29 transactions, 9 sales, 6 counted and 3 excluded. Expected grouping: **2 — Purchase cost unknown; 1 — Earlier wallet activity needs review**. **Two counted sales are provisional**: missing purchase dates and costs can change FIFO order. Supported gains were NGN 27,616.11, losses NGN -20,953.89 and net **NGN 6,662.22**, matching the CSV and PDF. This is not a complete gain total or tax bill. Live history and provider data can change; about 9 seconds was observed in one hosted run, not a latency guarantee. Sell showed no eligible tokens, so this wallet does not verify quotes or signing.

From a clean clone, using PowerShell and Node 22.18 or newer:

```powershell
git clone https://github.com/TheWeirdDee/offset.git
cd offset
npm ci
Copy-Item .env.example .env
# Set your own CoinGecko Analyst key and Solana RPC URL in .env.
npm test
npm run build
npm run typecheck
npx playwright install chromium
npm start -- -p 3199
```

In another terminal in the repository:

```powershell
npm run check:live -- 3fpynVD1VB4HeDi1eNXn4SpEyoGuCfhh3UNHemPPeP3i
npm run check:proof -- 3fpynVD1VB4HeDi1eNXn4SpEyoGuCfhh3UNHemPPeP3i
```

`check:live` exercises the actual browser import, tabs, holdings, downloads and refresh. `check:proof` independently reconciles the report with CSV/PDF, then repeats with CoinGecko disabled: the verified comparison was **6 counted → 0 counted**, demonstrating that provider outages leave unsupported results unknown. It never signs. Without keys, `/example` remains a clearly labeled illustrative walkthrough.

## Delivery against the original brief

The shipped calculation uses USD FIFO costs and proceeds, followed by disposal-date CBN conversion; exports contain those USD amounts, the official FX rate and the NGN result. This supersedes the original brief's naira-first FIFO and USDC/NGN pricing design. The application previews changes to the supported disposal result; it does not estimate a personal income-band tax bill.

Sales currently require one wallet signature per swap. Multi-swap batches, automatic empty-account closure and rent refunds are **not shipped**. Real mainnet signing remains unverified; browser sale tests use labeled synthetic fixtures. The read-only wallet review is the verified submission flow. Original brief items involving accountant review and observed beginner sessions remain outstanding. Exchange purchase-file import is shipped for wallet acquisition costs, not a complete exchange ledger.

## What the screens do

| Result | Fill the gaps | Preview a sale |
|---|---|---|
| ![A year's gains and losses in naira](docs/result.png) | ![Offset asking where tokens went](docs/gaps.png) | ![What selling would change](docs/sell.png) |

- **Result.** Realised gains and losses for the year, counting only sales with a known cost, price and official rate.
- **Sales.** Every sale, the purchases it used, and links to the transaction, price source and rate.
- **Wallets.** Add your other wallets and they're worked out as one, so a cost follows tokens you moved.
- **Gaps.** Say what you paid for tokens that arrived, or take CoinGecko's price that day as a labelled estimate, and where tokens went when they left. It stays on your device, and costs are labelled "Entered by you" everywhere, including both downloads.
- **Sell.** Pick something you hold and how much of it, get a live Jupiter quote, and see how selling would change your result. If you go ahead, your own wallet signs it.
- **Export.** A PDF and a CSV whose rows add up to their totals.

## Real evidence

`npm run check:proof -- <address>` follows a real wallet from its transactions to the files, reads the totals back out of the CSV and the PDF, and repeats the run with CoinGecko switched off. Earlier local project evidence, reported on 10 December 2026 for two low-activity mainnet wallets (not independently repeated in this QA run):

| | Wallet A | Wallet B |
|---|---|---|
| Transactions read / unread | 219 / 0 | 233 / 0 |
| Time to finish | 56 s | 56 s |
| Sales counted | 28 of 71 | 31 of 76 |
| CSV rows and PDF match the app's total | Yes | Yes |
| **Sales counted without CoinGecko** | **0** | **0** |

They belong to strangers, so their addresses aren't published here.

`npm run check:sale` drives the sale screens with a made-up wallet. It checks that the transaction reviewed is the one handed over for signing, and what happens on cancelling, an old price, a worse price, a refusal, a lost answer, a refresh and a confirmation. No real sale has been signed yet.

## How Coingecko API is used

Data by Coingecko API. Offset needs these, all called from the server:

| Endpoint | What for |
|---|---|
| `/onchain/networks/solana/wallets/{address}/trades` | The dollar value of each past trade, at the moment it happened |
| `/onchain/networks/solana/wallets/{address}/transfers` | Token deposits that never name the wallet, so a plain Solana history misses them |
| `/onchain/wallets/{address}/balances` | What the wallet holds now, and what it's worth |
| `/coins/{id}/market_chart/range` | Hourly prices for SOL and listed tokens |
| `/onchain/networks/solana/tokens/{address}/ohlcv/minute` | Minute prices for long-tail tokens |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Names and decimals, and live prices for the example |

The wallet endpoints accept at most 30 days at a time. Offset walks back in 30-day windows that share an edge, and drops repeats.

Without it, most trades have no dollar value, deposits that never name the wallet go missing, and there's nothing to preview a sale with.

## How Solana is used

- **Reading.** Transactions come from RPC (`getSignaturesForAddress`, `getTransaction`, version 1 included). Balances recorded before and after each transaction show whether any are missing.
- **Recognising trades.** Only plain swaps through a known exchange count. Lending, staking, liquidity and bridges are set aside for review.
- **Selling.** `swap/v2/build` from Jupiter. Before your wallet is asked, Offset checks that the transaction is one swap and nothing else, test-runs it, and compares your balances before and after. If more than you chose would leave, less than the minimum would arrive, or anyone would gain a right over your tokens, it stops. Offset adds no fee and never holds keys or tokens.

## Architecture and hosting

```mermaid
flowchart LR
  A[Wallet address] --> I[Import, in your browser]
  S[Solana RPC] -->|transactions, balances| I
  C[CoinGecko API] -->|trade values, deposits, prices| I
  I --> L[Ledger: oldest first, in dollars]
  U[Your answers: costs, where tokens went] --> L
  L --> R[Report in naira]
  B[Central Bank rates] --> R
  R --> X[PDF and CSV]
  L --> P[Sale preview]
  C -->|holdings| P
  J[Jupiter route] --> P
  P --> G{Test run: only the token you chose leaves?}
  G -->|yes| W[Your wallet signs]
  G -->|no| N[Stopped]
```

Offset's server only passes requests on, and keeps API keys out of the browser. The calculation is in `src/engine`, with no network access.

Vercel hosts the app. The long work happens in the browser, in batches of ten transactions, so no server request has to stay open for a whole import.

| Question | Answer |
|---|---|
| Where is progress kept? | In this browser (IndexedDB), every 100 transactions. Reopening carries on from there. |
| Where do typed-in costs live? | In this browser. They survive a refresh and are gone if site data is cleared. The example's reset on reload. Answers copies can be downloaded and restored on Export. |
| What if a batch fails? | It's asked for again, up to four times. What still can't be read is counted on the Result page. |
| What if a wallet is too big? | Offset reads the newest 3,000 transactions, and the result says it's partial. |
| What if CoinGecko is down? | Trades against a dollar stablecoin still work. The rest say no price was found. |
| What if the Central Bank is down? | A dated saved Central Bank snapshot is labeled visibly. Missing rates stay out of the naira total; Retry exchange rates refreshes them. |
| What limits cost? | Each visitor gets 400 weighted points a minute. Configure the shared Redis store below to enforce this across instances; otherwise limits are per instance. An import runs two Solana batches and four CoinGecko requests at a time. |

`tests/import.test.ts` covers interruption, failed batches, overlap, the cap and a CoinGecko outage.

## Setup and verification

Needs Node 22.18 or newer (the verification scripts use native TypeScript support). To look around without any keys, skip the `.env` step and open `/example`: results, gaps and exports all work. Live sale previews need the CoinGecko key only for what each holding is worth.

```
npm ci
cp .env.example .env
npm run dev
```

| Variable | Needed | For |
|---|---|---|
| `COINGECKO_API_KEY` | Yes | A CoinGecko plan that includes the onchain wallet endpoints |
| `SOLANA_RPC_URL` | Strongly advised | The public endpoint reads about one transaction a second |
| `JUPITER_API_KEY` | No | Faster quotes |
| `OFFSET_SECRET` | Advised | Shared server-only receipt signing secret; a configured provider key is used otherwise |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | For shared quotas | Redis REST endpoint and token; both required for limits across server instances |
| `DAILY_POINTS` | No | Deployment-wide daily weighted allowance when Redis is configured; default 400000 |

```
npm test                             # calculation, import, export and sale safety tests
npm run typecheck
npm run check:fx                     # live Central Bank rates
npm run check:import -- <address>    # read a whole wallet and compare balances with Solana
npm run check:proof -- <address>     # compare one wallet across the app, CSV and PDF
npm run check:live -- <address>      # real read-only browser import/tabs/downloads; app on 3199
npm run check:sale                   # valid mocked transactions; app on port 3199
npm run check:recovery               # backup/restore, invalid files, FX fallback and phone layouts
npm run check:frontend               # dark landing, FAQ, CSV review/apply/dedup and responsive layouts
```

For browser checks, first run `npx playwright install chromium`, `npm run build`, then `npm start -- -p 3199` in a separate terminal. `npm run record:demo` records the labeled example workflow; it does not sign transactions.

Gaps accepts local CSV/TSV purchase histories. Download the template, choose the file timezone, review matched quantities and costs, then confirm before applying. Duplicate imports cannot reapply the same purchase; ambiguous token symbols are refused. The importer fills wallet acquisition costs, not a complete exchange tax ledger.

## Method, privacy and limits

### Why this method

Nigeria's tax guidelines say to work out each crypto gain in dollars, oldest purchase first, then convert it to naira at the Central Bank's rate on the day of sale. Doing it in naira from the start gives a different answer, because the naira moved too. Few people can work that out by hand from a wallet.

A wallet usually can't support every sale. Tokens arrive from an exchange with no cost attached, and the Central Bank publishes no rate on weekends. Offset says "4 of 6 sales counted", lists what it left out, and gives the reason for each.

### In short

1. Cost and proceeds in US dollars, oldest purchase first (FIFO).
2. The result converts to naira at the Central Bank's NFEM weighted average for the day of sale.
3. Anything missing a cost, price or rate is left out of the total, with the reason.

Prices, in order: the stablecoin side of the trade at $1, CoinGecko's record of that trade, CoinGecko's SOL price within an hour, the token's pool within 15 minutes, a listed token's price within an hour.

When tokens leave a wallet, Offset asks why. Your own wallet, staking and gifts aren't sales (sections 7.2.2 and 7.2.3, and table 7.1 item 15). Paying someone is (item 5). Until you answer, sales it could affect stay out.

The [methodology page](https://offset-cyan.vercel.app/method) has the full rules, with the section of the guidelines behind each.

### Limits

- **Not tax advice, and not a tax return.** No accountant has reviewed the method yet.
- Up to five Solana wallets together, for sales in 2026. Trades made on an exchange aren't seen.
- The guidelines want prices from a source the Nigeria Revenue Service has approved. We found no published list as of 9 December 2026.
- No official rate on weekends and holidays: those sales show dollars, say "Awaiting exchange-rate review", and stay out of the naira total.
- Network fees aren't added to costs, because the guidelines don't say how to treat them.

### Privacy

Nothing is stored on a server. Wallet data and costs you type in stay in your browser. Your address goes to Solana and CoinGecko, and to Jupiter if you preview a sale. Wallet pages aren't indexed.

### After 31 December 2026

The hackathon's CoinGecko access ends then. After that, set `COINGECKO_API_KEY` to a key on a paid plan. Without one, trades against a dollar stablecoin still work, and the rest say no price was found.

## Roadmap and sources

- A complete exchange ledger; the shipped CSV/TSV importer currently supplies purchase costs for wallet deposits.
- A year picker, once there's a 2027 to pick. Purchases from earlier years already count.
- An accountant's review of the method.

- [NRS Information Circular 2026/21, Guidelines on the Taxation of Virtual Assets](https://nrs.gov.ng/uploads/Guidelines_on_taxation_of_Virtual_Assets_31_7_26_7cd2ef8dab.pdf), sections 9.1 to 9.4
- [Central Bank of Nigeria exchange rates](https://www.cbn.gov.ng/rates/ExchRateByCurrency.html)
- [CoinGecko API](https://www.coingecko.com/en/api/) and [Jupiter](https://developers.jup.ag)

## Reliability and public demonstration evidence

- Transactions in different wallets sharing a slot can have ambiguous FIFO order. Affected costs are left out and labeled for review until reliable order can be established; changing the primary wallet cannot turn that order into a confirmed gain.
- Sales compare existing delegate addresses, allowances and close authorities, as well as token balances. Token-2022 accounts with extensions are refused until those extensions can be checked safely.
- Export contains a restorable answers JSON file, with deposit and quantity validation before any answers are replaced. Keep this file private. Marked rewards are included in a separate income appendix and are excluded from the disposal net result.
- The server uses a shared 48-second request deadline and shorter bounded upstream retries inside 60-second endpoints. Missing data stays unknown; a failed request is not a zero value.
- Request cost is bounded in weighted points, not guaranteed in dollars. Set the shared Redis quota configuration above for deployments with multiple instances, and align `DAILY_POINTS` with your actual CoinGecko/Jupiter plan. The free hackathon key expiry is not a production funding plan.
- The [QA audit](docs/qa-audit-2026-12-11.md) and [remediation record](docs/qa-remediation-2026-12-11.md) distinguish mocked verification from real execution. A published three-minute video and unaided user observations remain separate evidence tasks; no mainnet sale is implied by the browser tests.

## Release verification

`/api/release` reports the build commit, dirty status, interface version, per-file checksums and SHA-256 of application source, Next config and dependency manifests. Compare `source` between the tested local build and production; a commit alone does not identify uncommitted uploads. Vercel's expanded hosting configuration has a separate `hosting` digest. Dirty status is unknown on hosted builds because a Git SHA cannot prove an uploaded tree was clean. Local mocked browser checks do not prove a production sale.

## Public-chain reproduction

For a read-only smoke test without owning a wallet, use the address published in [Datawallet's public wallet overview](https://www.datawallet.com/crypto/who-is-ansem):

```sh
npm run check:public -- GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52
```

This is a third-party public address, not an Offset customer, endorsement, or a wallet we control. No ownership attribution is needed for the check. It deliberately reads at most 40 transactions, selects recent CoinGecko trade signatures when available, and uses at most four CoinGecko wallet-page requests. Older windows, pagination and repair history are omitted. It is always labeled partial and uses the bundled, dated Central Bank snapshot. Do not use it as a complete financial worksheet.

On 11 December 2026 it read 40 transactions, found 40 disposals, excluded all 40 for unresolved history/costs, and reported 12 additional unread transactions. CoinGecko requests succeeded. CSV reconciliation and PDF creation passed. Zero supported sales is not proof of zero gain. The synthetic example and recovery suite demonstrate legitimate cost-entry effects without inventing receipts for a stranger. Raw public-wallet exports stay outside the repository.

The [captioned example video](https://offset-cyan.vercel.app/demo) uses fictional trades and saved historical CBN data. A complete owner-authorized real-wallet acquisition correction and observed beginner sessions remain separate evidence tasks.
