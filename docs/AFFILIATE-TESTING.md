# ICSH Affiliate Programme testing report

**Development branch** `feature/membership-affiliate-hub`

**Test date** 11 December 2026

| Verification | Result |
| --- | --- |
| TypeScript and Next.js production-mode compilation | Passed locally. The Vercel production asset inventory and production deployment were outside this test. |
| Membership policy regression suite | 145 passed. |
| Full repository suite | 550 passed, three skipped, two failed. Both failures reproduced on the unchanged baseline. The membership export test expects ISO dates where the current export uses UK dates. The membership type readback fixture is date-dependent and now reaches the existing-term check. |
| Affiliate automated tests | Five passed. They cover the UK launch window, case-insensitive codes, rounded Standard and Pensioner amounts, excluded categories, immutable prices, Stripe metadata, signed webhooks, failed or expired checkout, refunds, disputes and the email sender. |
| Isolated PostgreSQL fixture | Passed. It applied the migration over the existing membership tables and invoked the actual database functions. Checks included RLS/role permissions, applications, rejection, bank-link expiry/replay, activation of codes, self-referral, renewal and Student exclusion, spoofed amounts, payment replay, pending Bigin activation, verified bank details, the exact monthly cut-off, payment reservation/confirmation, missing or duplicate payments, partial refunds and chargeback reversals. |
| Test ICSH Stripe sandbox | Completed a £18.00 GBP Checkout using Stripe test card details and a fictional applicant. Stripe returned a paid, complete session and succeeded charge with the referral reference. This isolated processor check was separate from the local database and Bigin fixture. |
| Desktop and mobile browser smoke checks | Passed with a fictional Supabase response. The public examples and forms rendered at desktop and phone sizes, the secure token fragment was removed from the bank URL, and unauthenticated access to the Hub and CSV export was blocked. |
| Live services | No production deployment, Supabase migration, membership write, customer email or live financial transaction was performed. |

## Repeatable checks

- `pnpm typecheck`
- `pnpm build`
- `pnpm test:membership-policy`
- `node --test tests/affiliate-programme.test.mjs`
- `pnpm test`
- Install the existing website membership schema and `database/affiliate-programme.sql` in a disposable PostgreSQL database. Use `psql -X -v ON_ERROR_STOP=1 -f tests/affiliate-programme-database.sql`. The fixture transaction rolls back automatically. The SQL test here was run in isolated PostgreSQL using PGlite.

## Before release

Run a single integrated journey in a staging environment with a separate database, Stripe sandbox credentials, an authorised Bigin test contact and a test mailbox. Verify application, approval, one-time bank link, bank verification, membership checkout, payment webhook, Bigin readback, confirmed commission, referral email and a manually confirmed test payout. Check the full Hub under each assigned role, including CSV totals and finance authenticator access. Exercise declined, abandoned, partially refunded and disputed payments with the staging webhook. The production database and live Zoho/Stripe/email integrations were outside this verification.
