# Offset QA remediation - 11 December 2026

This records fixes following [the original audit](qa-audit-2026-12-11.md). The original 75/100 assessment describes the earlier tree. The frontend completion section below records the subsequent production deployment and verification. No real transaction was signed or sent.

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
- A captioned illustrative walkthrough is now published at `/demo` (173.8 seconds), with WebM download, captions and transcript. It is not a real mainnet signing demonstration.
- Production now has the dark frontend and completed application wiring. Release parity uses the application fingerprint rather than a Git SHA alone; the working tree is uncommitted. Green remote CI is not claimed.
- Observed beginner task sessions. Automated layout checks do not establish unaided usability.

These are remaining evidence tasks, not claims that have been fabricated or silently marked complete.

## Follow-up before push

Added `/api/release` build commit/dirty identity and a bounded public-chain smoke command. The latter read 40 real transaction facts, found 40 excluded disposals and reported 12 additional unread transactions; CoinGecko succeeded, CSV reconciliation and PDF generation passed. The sample is deliberately partial and proves no complete gain total. The earlier unbounded run was stopped after hitting the 3,000-transaction cap; it is not reported as a successful full import.

A push may trigger the repository's configured deployment. Hosted parity must be checked using `/api/release`; a successful Git push alone is not production verification. Observed user sessions and a complete owner-authorized cost correction remain external evidence work.

## Frontend and implementation completion — 11 December 2026

The production alias was still serving the 10 December cream landing page. The dark visual system is now deployed: split hero with supported-result preview, muted halftone texture, concrete problem cards, address/result/worksheet walkthrough, source-linked calculation, FAQ progression, rounded closing panel and mobile/reduced-motion layouts.

Completed the remaining application wiring:

- Sell excludes ambiguous FIFO, expires planning quotes after 40 seconds, checks quoted amount, and explains planner exact/reached status. Approval also checks expiry inside the click handler.
- Gaps exposes local exchange CSV/TSV review, token-symbol ambiguity refusal, skipped rows, explicit confirmation, deduplication and application to acquisition costs. Optional Lagos purchase time is editable. File processing is bounded at 2 MB and 10,000 rows.
- Corrected additional exchange-parser defects: invalid dates/times, negative amounts, unclosed quoted fields, currency identity collisions, quadratic duplicate counting, and replay of previously matched withdrawals alongside exchange sales.
- Result displays exclusion causes, proceeds-value coverage, unknown proceeds, import caps and CoinGecko contribution/observation evidence. Purchase-order uncertainty is prominently provisional.
- Example landing and sale holdings fall back to explicitly dated saved provider data. Generated arrival costs preserve observation provenance. Reward exports convert naira records correctly. Answers restore accepts the identifiers and provenance generated by exchange imports.
- Added a 173.8-second captioned example recording, video page, transcript and playback checks. No owner receipts or mainnet sales are fabricated.

Verification: 190/190 tests pass using the documented default command; typecheck and production build pass. Browser suites cover sale/recovery at phone and desktop widths, dark UI, FAQ, reduced motion, CSV review/apply/deduplication, corrected acquisition cost in CSV and backup, and video metadata/playback. Production browser checks pass at 390px and 1440px. Live FX returns 508 rates; the production CoinGecko metadata endpoint succeeds.

Release evidence and screenshots are in `docs/frontend-verification/`. Production source files were compared against Vercel's uploaded source manifest: all 81 runtime/dependency files matched. Vercel dependency installation is now `npm ci` for locked dependency installation. `/api/release` identifies application inputs separately from Vercel's expanded `vercel.json`; including that generated hosting configuration in application parity produced a false mismatch and was corrected. Shared Redis quotas still require credentials; no shared quota service was provisioned or claimed. Owner-authorized full-history financial validation, accountant approval and observed beginner sessions remain evidence tasks requiring real people.

Final production deployment: `dpl_FGEA3r3ZzZaF9PuzoovcWyCky9Vj`, aliased to `https://offset-cyan.vercel.app`. All 82 application source, Next configuration and dependency-manifest fingerprints match the tested local build. Application fingerprint: `347045c004152da90ab7935912be9cda16a8ce88677282b4b69553d0a4a55aab`. Hosting configuration has a separate platform-expanded digest. This verifies the uploaded working tree rather than claiming an uncommitted tree is a clean Git commit.
