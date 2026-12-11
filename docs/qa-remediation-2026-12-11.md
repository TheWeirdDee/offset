# Offset QA remediation - 11 December 2026

This records fixes to the local working tree following [the original audit](qa-audit-2026-12-11.md). The original 75/100 assessment describes the earlier tree, not this verification. Hosted deployment parity has not been established. No real transaction was signed or sent.

## Findings addressed

| Finding | Resolution |
|---|---|
| F01 - cross-wallet FIFO | Same-slot, same-token activity across wallets is marked uncertain. Dependent costs are excluded rather than confirmed using arbitrary signature order. Reversing the primary wallet produces the same conservative outcome. Exact block transaction ordering is not reconstructed. |
| F02 - sale authority guard | Compares delegate addresses, delegated allowances, close authorities, token-account owner, program and state. New rights and allowance increases are refused. Token-2022 extensions that are not understood are refused explicitly. |
| F03 - storage recovery | Export now provides structured answers download and restore at the actual #copy target. A storage-write failure still permits downloading current answers. |
| F04 - unit tests | Updated stale labels while retaining numerical reconciliation and missing-value checks. |
| F05 - sale evidence | Valid compiled synthetic messages and receipt-shaped fixtures reach sending. Assertions cover request counts, refusal, lost response, no resend after refresh and confirmation. Desktop and phone checks run in CI. |
| F06 - dates | Calendar round-trip validation rejects impossible dates rather than normalizing them. |
| F07 - backup validation | Rejects impossible times/dates, nonpositive amounts, duplicate IDs, unknown deposits/answers and quantities beyond the deposit. Entire copy is checked before replacing answers. |
| F08 - FX provenance | Cached-rate notice includes snapshot date and retry. API distinguishes stale data, and exports record rate retrieval/snapshot provenance. Missing snapshot coverage is distinguished from confirmed absence of a published rate. |
| F09 - request lifetime | Shared 48-second upstream budget, bounded fetch attempts and deadline-aware backoff/batch processing leave room within 60-second routes. Shared Redis quota environment variables are documented. |

Result screens now surface disputed prices and link to a filtered review. Import explains Solana/year/wallet/history limits. Marked rewards with known arrival value appear in a separate PDF/CSV appendix, outside disposal net results.

## Verification

- TypeScript check and optimized production build passed.
- 171/171 unit tests passed, including 12 adversarial regressions.
- Synthetic sale browser suite passed at 1280px and 390px, including actual mocked send requests and recovery after refresh.
- Synthetic recovery browser suite passed at 1280px and 390px: cached FX/retry, answers round trip, invalid-copy refusal preserving answers, reward CSV/PDF, and no horizontal overflow.
- Simulated IndexedDB write failure still allowed downloading the current answers.
- Three-page reward PDF rendered and visually inspected: summary, sale rows and separate reward appendix are legible. Mobile export screenshot inspected.

Reproduce with Node 22.18 or newer: `npm ci`, `npm test`, `npm run build`, `npm run typecheck`; start `npm start -- -p 3199`, then run `npm run check:sale`, repeat with `SALE_WIDTH=390`, and run `npm run check:recovery`. Browser suites use fabricated data and do not move funds. Install Playwright Chromium first if required. Optional `QA_OUTPUT` saves recovery screenshots and PDFs locally.

## Evidence still requiring a real release or person

- Public-source wallet verification is now available through `npm run check:public`; see the README for its source, bounds and measured results. A complete history and a real acquisition receipt are still needed to validate an actual owner cost correction. No receipt or ownership consent is invented for the public wallet.
- A published three-minute video URL. Use the [recording plan](demo-recording-plan.md); synthetic examples must remain labeled.
- Exact tested commit and deployed release parity. Existing uncommitted work predates these fixes; this report does not claim a deployed release or green remote CI.
- Observed beginner task sessions. Automated layout checks do not establish unaided usability.

These are remaining evidence tasks, not claims that have been fabricated or silently marked complete.

## Follow-up before push

Added `/api/release` build commit/dirty identity and a bounded public-chain smoke command. The latter read 40 real transaction facts, found 40 excluded disposals and reported 12 additional unread transactions; CoinGecko succeeded, CSV reconciliation and PDF generation passed. The sample is deliberately partial and proves no complete gain total. The earlier unbounded run was stopped after hitting the 3,000-transaction cap; it is not reported as a successful full import.

A push may trigger the repository's configured deployment. Hosted parity must be checked using `/api/release`; a successful Git push alone is not production verification. The public video and observed user sessions remain external evidence work.
