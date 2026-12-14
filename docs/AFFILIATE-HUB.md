# ICSH Affiliate Hub administrator guide

## Programme rules

The programme is scheduled for 1 January 2027 at 00:00 UK time, subject to ICSH approval and release. Applicants must be active ICSH members aged 18 or over. The new member receives 10% off the qualifying fee. The affiliate receives 10% of the qualifying fee actually paid after the discount.

| Membership | Annual fee | Referral discount | Amount paid | Commission |
| --- | ---: | ---: | ---: | ---: |
| Standard | £20.00 | £2.00 | £18.00 | £1.80 |
| Pensioner | £15.00 | £1.50 | £13.50 | £1.35 |

Free Student and Minor memberships are excluded. Renewals are excluded by default. A new paid membership must be verified by Stripe and activated in Bigin. The code cannot be used for a self-referral or combined with another membership promotion. Event tickets and donations follow their existing payment flows.

The public programme page is at `/affiliate-programme`. The membership form opens from the personal referral link with the code already entered. The Affiliate Hub is accessible from the Organiser Workspace at `/admin/affiliates`.

## Access

| Role | Access |
| --- | --- |
| Affiliate Administrator | Review applications, manage codes, restrict or archive affiliates, edit affiliate contact details and add notes |
| Finance Administrator | View the Hub, verify bank accounts, manage commissions and batches, record bank transfers and update programme settings |
| Read-only Viewer | View the Hub and download redacted reports |

Sign in with an individual Supabase Auth account. Finance administrators verify a six-digit authenticator code before carrying out finance actions or viewing full bank details. Sign out after using the Hub on a shared device.

## Applications and referral codes

1. Open **Applications** and select an applicant. Review their Bigin membership and any participation restrictions.
2. Approve, decline or request further information. Record the decision and any internal note. Approval checks Bigin again, generates an inactive code and emails the code, the personal referral link and the secure bank details link.
3. Activate the code once the eligibility and participation checks are complete. The affiliate receives an activation email. They must disclose that they may earn commission when promoting the code.
4. Use **Affiliates** to find the affiliate, review referrals and balances, copy the personal link or update the contact name and number held by the Hub. Bigin remains the membership source.
5. Regenerating a code retires the old one and creates an inactive replacement. Deactivation and archiving preserve the financial records. The Hub rechecks Bigin when a code is applied and periodically refreshes affiliate membership statuses. A member who becomes inactive needs a fresh eligibility check and explicit reactivation of their code.

## Bank details and monthly transfers

1. Review the bank details submission on the profile. If needed, ask the affiliate to use the secure replacement link form at `/affiliate-programme/bank-details`. The link expires after 48 hours and can be used once. Use the nominated account details only to verify and pay the affiliate. The form checks the format of the sort code and account number. Follow the ICSH verification process before marking the account verified.
2. Open **Monthly Payments** after 23:59 UK time on the 20th. **Prepare or refresh batch** groups eligible commission by affiliate and includes qualifying balances carried forward. The default validation period is 14 days from the successful payment. A balance becomes eligible after both that period and successful membership activation.
3. Review and approve the batch. The scheduled payment day is the 25th. The Hub flags weekends and England and Wales bank holidays. Record the actual transfer date if it differs.
4. Select **Reserve transfer** immediately before paying. It checks that the bank details and commission lines still match the approved batch. Check the bank account, make the transfer through the ICSH bank, then return to the Hub and record its actual date and bank reference. The included commission is only marked paid after confirmation. The Hub sends an email after the record is saved.
5. If a transfer failed or was cancelled before funds moved, release it for a later batch and record the reason. If the outcome is uncertain, check the bank first and keep the transfer reserved while reconciling it.
6. Download the monthly reconciliation report from **Reports** or the selected batch. It includes the amounts, transfer references, dates and status for reconciling against the bank and Xero.

The minimum payout is £0.00, so positive eligible balances can be transferred. Pending activation, unverified bank details and payments under dispute are excluded. Partial refunds reduce the commission. A full refund or chargeback can reverse it. A reversal made after payment creates a debit against the affiliate’s future commissions. Finance can enter an adjustment in pence with a reason. Enter the desired adjustment from the original commission, as later saves replace the prior adjustment. Review the audit history before recording a manual adjustment.

## Reports and email delivery

The dashboard shows application, code, referral and commission totals, with date filters and monthly performance. Profiles show recruited members with recorded payments, commission and transfer history, previous referral codes and audit entries.

Use **Reports** for registrations, codes, paid referrals, revenue, discounts, earned or outstanding commission, bank reconciliation, adjustments and monthly performance. CSVs exclude full bank information. Restrict downloaded reports to authorised organisers and finance users.

Programme emails use **ICSH Team** at **events@icsh.org.uk**. If someone reports a missing code or bank request, use the profile action to send the current information or issue a replacement. If an email provider response is uncertain, confirm the delivery status before resending it. The expiry and payment checks keep running through the existing membership operations schedule.
