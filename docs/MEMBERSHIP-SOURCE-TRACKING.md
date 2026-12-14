# Membership sources

The private Admin Hub membership entries and CSV exports show source evidence separately from application type, payment and activation. The results table counts new applications, renewal applications and completed memberships within the latest 100 saved applications shown. It excludes historical tests. Use the full CSV export for longer reporting periods.

Automated renewal email buttons and plain-text links identify `renewal_reminder`, `email`, campaign `membership_renewal`, and the stage (`before30`, `before15`, `before7`, `expired`, `after7`). Test reminders use campaign `renewal_test`.

Use **Create a tracked membership link** in Admin Hub → Membership applications for WhatsApp, Zoho Campaigns email, leaflet QR codes or event promotions. Copy the result into the relevant message or QR design. Sending or editing campaigns is separate; existing sent emails cannot be retroactively tagged. Labels must not contain personal details.

Sources describe the link that opened the membership form. The form freezes that evidence for the submission; it remains with the application through payment and activation. A later payment retry keeps the original application's source. Source data is browser supplied and is not an eligibility, discount or payment authorisation. Shared/forwarded links retain their original labels.

Without valid link tags, a referring website is recorded when the browser supplies one; otherwise the result is **Direct / unknown**. Historical records remain **Unknown (not recorded)**. No campaign is inferred from a reminder merely being sent. Tags on an earlier page are not retained across navigation to an untagged form; link campaigns directly to the generated membership URL. No tracking cookies, local/session storage or third-party analytics are introduced. Full URLs and personal query parameters are not saved. This does not count email opens or clicks, and attribution may be unavailable across devices, private browsers or separate visits.

Completed means an active membership plus verified paid status (or confirmed eligible free activation). Pending/failed/refunded/disputed payments do not count as completed paid memberships. Existing membership pricing, renewal dates, matching and consent rules are unchanged.

## Release

1. Apply `database/membership-source-tracking.sql` before deploying the code. It updates only the existing unpaid-application retry comparison to ignore source labels, keeping original attribution intact. It checks the existing function definition and fails if it does not match the reviewed version.
2. Release the code and verify the Admin Hub source column/link builder and a tagged fictional application in a non-production environment. Do not submit a live application or send messages as a smoke test.
3. Use generated links in future authorised WhatsApp/campaign messages. No existing campaign is sent or edited by this code change.

Validation: membership policy suite; source capture, API receipt privacy, storage round-trip, retry, CSV and payment reconciliation tests; TypeScript; Next production build. The Next build validates the app; the normal `pnpm build` additionally requires private release photographs, which are absent from a fresh public checkout.
