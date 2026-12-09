# Offset

See what you gained or lost on Solana in 2026, in naira. For Nigerian traders, built for the Long Tail hackathon, Consumer Apps track.

**Status: in progress.** The calculation engine is built and tested. There are no screens yet.

## Set up

Needs Node 22 or newer.

```
npm install
cp .env.example .env
npm test
npm run typecheck
```

Live checks:

```
npm run check:fx                  # Central Bank of Nigeria official rates
npm run check:rpc                 # classify public mainnet transactions
npm run check:wallet -- <address> # CoinGecko wallet endpoints, needs an Analyst key
```

## How a result is worked out

1. Cost and proceeds are in US dollars, oldest lot first (FIFO).
2. The dollar gain or loss is converted to naira at the Central Bank's official rate for the disposal date.
3. Anything missing a cost, a price or a rate is left out of the totals, with the reason shown.

This follows [NRS circular 2026/21](https://nrs.gov.ng/uploads/Guidelines_on_taxation_of_Virtual_Assets_31_7_26_7cd2ef8dab.pdf), sections 9.1 to 9.4. Not tax advice. NRS has not published its list of approved price sources, so results are estimates for an accountant to review.
