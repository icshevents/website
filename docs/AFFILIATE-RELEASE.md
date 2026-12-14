# ICSH Affiliate Programme release and rollback

## Development and approval

Work is isolated in `feature/membership-affiliate-hub`. Branch deployment is disabled. The migration seeds the programme disabled, the public page hidden and approval of the terms unset. The programme is time-gated from 1 January 2027 at 00:00 UK time. The public terms and privacy text in this branch are drafts pending ICSH approval. Confirm the commission basis, the use of the 20th cut-off and 14-day validation period, how finance independently verifies nominated UK accounts, and the policy for trustee or Executive Committee participation before launch. The current written brief is used for the commission basis, which is the fee paid after the discount.

## Deployment

1. Review the migration and run the tests in the testing report against a disposable copy of the website schema. Use a test Stripe account, fictional or approved Bigin test records, and a test delivery mailbox. Avoid connecting a preview to the production website settings, Bigin credentials, email provider or database.
2. After approval to deploy, record the production code revision and take the usual Supabase backup. Apply `database/affiliate-programme.sql` after the current membership application, payment, activation and email SQL files. The migration creates new objects, replaces only payment preparation and widens the existing amount constraint under a new trigger that verifies the saved application and matches the authorised referral amount. There is no backfill or mutation to existing membership records.
3. As deployment secrets, provide independent `ICSH_AFFILIATE_TOKEN_KEY` and `ICSH_AFFILIATE_BANK_KEY` values, both 32 random bytes encoded as 64 hexadecimal characters. Use the existing Supabase server credentials, Stripe verification configuration, Bigin membership connection, transactional email provider and `CRON_SECRET`. Check that the verified Zoho sender can send from `events@icsh.org.uk`. Configure the existing membership Stripe webhook to also deliver `charge.dispute.closed`. Retain the existing webhook events and endpoint.
4. Use Supabase Auth accounts set up through the current ICSH account procedure. Add just the authorised user ID and role to `icsh_affiliate_users`. Assign `administrator`, `finance` or `viewer`. Verify finance access after authenticator enrolment and verify that the other roles see masked bank details.
5. Deploy the approved revision. Verify that the unauthenticated Hub redirects to sign-in, browser database roles cannot read affiliate records and the public programme is gated. Run existing membership, event booking and donation smoke checks.
6. After ICSH approves the final terms, privacy wording and commission arrangements, record the approval in **Settings**, then enable the programme and set the page visible. The settings enforce the earliest launch time. Test the public page and the personal-referral flow with designated test records before promoting any real referral codes.

## Recurring processing and sensitive data

The existing daily `/api/cron/membership-activation` job refreshes a bounded set of approved affiliates using Bigin, queues monthly bank details reminders for unpaid affiliates and drains the email queue. Public and admin actions also trigger prompt delivery of queued notifications. Batches are prepared and approved by finance in the Hub. There is no scheduled bank transfer. The private CSV reconciliation report can be used with the existing Xero workflow.

The migration enables RLS and removes all direct affiliate table, view and function access from anonymous and ordinary authenticated database roles. The application checks the individual database-owned role on each request and requires a verified authenticator session for finance actions. Bank details use authenticated AES-256-GCM encryption, with the affiliate ID bound to the encrypted payload. Access to decrypted values is logged on the affected profile. Preserve the bank encryption key in the established secrets recovery mechanism. If rotating it, re-encrypt active records in a controlled maintenance operation and verify decryption before retiring the old key. Rotating the separate token key invalidates outstanding links. Request fresh links after rotation.

Expired application verification tokens older than 90 days are removed as new tokens are issued. Confirm the charity’s retention schedule for rejected applications, superseded bank accounts, audit entries and financial records before enabling the service. Redact retired banking payloads through an authorised data request or finance maintenance process once any active allocation is resolved and ICSH’s retention requirement is met. Preserve the payment allocation, reconciliation and audit records. Review unknown email outcomes in the transactional provider using the stored client reference before resending.

## Rollback

1. Disable the programme and public visibility in **Settings**. This stops new applications and validation of new referral codes immediately. Saved applications preserve their agreed price and attribution.
2. Keep the migration, activation, payment and webhook handling in place while any discounted application can still reach checkout, payment, activation, refund or dispute. Pause finance batch preparation if investigating incorrect liabilities. Reconcile any transfer marked Processing against the bank.
3. For a code rollback, first establish that there are no in-flight affiliate checkouts. Preserve the affiliate attribution and balances. A rollback to the pre-affiliate revision cannot verify discounted Stripe payment amounts or read the new stored referral snapshot. Use a forward fix or a release that hides the programme and retains the referral-aware payment and activation handlers while affiliate records remain in use.
4. Export required reconciliation records. Restore or remove database objects only after explicit approval and after verifying that no affiliate data or payment evidence would be lost. The affiliate amount guard protects the existing payment ledger while discounted records exist.

## Implementation map

| Area | Files and database objects |
| --- | --- |
| Public programme and bank forms | `app/affiliate-programme/`, `app/api/affiliate/route.ts`, `components/affiliates/PublicForms.tsx` |
| Affiliate Hub, access, search, finance and CSV | `app/admin/affiliates/`, `components/affiliates/AdminForms.tsx`, `lib/affiliates/admin.ts`, Organiser Workspace navigation and layout |
| Server validation and communications | `lib/affiliates/core.ts`, `lib/affiliates/server.ts`, `lib/form-emails/core.ts` and the existing membership activation job |
| Membership registration and checkout | `app/membership/`, `components/MembershipForm.tsx`, membership application API and store, membership type and validation, Stripe payment core and server |
| Migration | `icsh_affiliate_settings`, `icsh_affiliate_users`, `icsh_affiliates`, `icsh_affiliate_codes`, `icsh_affiliate_tokens`, `icsh_affiliate_bank_details`, `icsh_affiliate_referrals`, `icsh_affiliate_disputes`, `icsh_affiliate_commissions`, `icsh_affiliate_batches`, `icsh_affiliate_payments`, `icsh_affiliate_payment_items`, `icsh_affiliate_audit`, `icsh_affiliate_mail`, and the directory and referral report views |
| Tests | `tests/affiliate-programme.test.mjs` and `tests/affiliate-programme-database.sql` |
