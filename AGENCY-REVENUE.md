# Digital Avalokan AI · Agency revenue

Local integration for the digitalavalokan repository. The original preview stays separate. No live records or keys are packaged.

## Entry and data model

- The owner CRM links to /owner/revenue. The static host must support the 200 rewrite in _redirects. The fallback file is agency-revenue.html. Check that the clean URL, gate and all assets resolve on staging.
- The page uses the same verified Google owner, agency-owner Edge Function and agency database as /owner. A separate page can ask for sign-in again. No user sessions are persisted in browser storage. Creating a team record assigns work only, with no login access.
- Existing enquiries and follow-ups are projected from the owner CRM. Update those in the original CRM. Test/spam records are excluded. A CRM meeting is treated as qualified until its outcome is known. The dashboard uses Founder for existing owner-managed CRM items.
- Add separately sourced prospects, tasks, proposals, clients, team and manual transactions here. An accepted proposal, a won CRM record and a retainer never auto-post cash. Enter each cash receipt once in the new ledger, including any desired historical receipts. Avoid duplicate manual entry across the two reports. No payment gateway or SalesSetu synchronization is included.
- The selected month applies to paid income, expenses, pending income, the weekly graph and renewal dates. Contracted MRR is a current snapshot. Active retainers count once per client record. The ₹1,00,000 monthly target is illustrative. Win rate uses won divided by won plus lost. Use Refresh records to see changes made in other tabs.
- Updates and archives require a matching record version. A failed write can have an uncertain outcome. Refresh before repeating it. Archiving excludes a row from reports. Recovery is a database-admin operation.

## Staging checklist

1. Use an isolated staging database and a staging build with a separate approved Google origin and agency endpoint. Keep the production origin allowlist unchanged. Use synthetic fixtures.
2. Apply only the new migration there. Preserve service-role-only table permissions. Deploy the agency-owner function with its shared modules and current Google verification configuration. The existing browser flow sends a Google ID token to the function.
3. Run Node 24 tests with node --test tests/agency-owner.test.cjs tests/agency-sales.test.cjs tests/agency-revenue.test.cjs. Run tests/agency-revenue.sql only against the isolated migrated PostgreSQL fixture with anon, authenticated and service_role roles. It rolls back its test data.
4. Check owner access, denial for an unrelated account, mobile sidebar, desktop tables, creation and editing, archive, two-tab conflict, CSV download, sign-out, and owner CRM navigation. Verify the clean route and that the static host does not cache sensitive responses. No account settings, customer communications or campaign changes are required.
5. Review before production deployment. If reverting the feature, restore the previous frontend, rewrite and function together, and retain the table for recovery.
