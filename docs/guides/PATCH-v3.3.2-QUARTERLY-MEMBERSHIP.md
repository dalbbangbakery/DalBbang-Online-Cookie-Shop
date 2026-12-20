# DalBbang Quarterly Membership UI Patch

## Changes
- Removes the word “PREVIEW” from the customer-facing quarter badge.
- Uses Asia/Jakarta dates to determine the active quarter:
  - Q1: January–March
  - Q2: April–June
  - Q3: July–September
  - Q4: October–December
- Calculates eligible verified spending from orders created inside the current quarter.
- Shows the quarter transition without the word “PREVIEW”. The official tier remains updated by the quarterly Membership Engine after the quarter closes.
- Keeps existing Moon Points balances and transaction history unchanged.

## Files changed
- `index.html`
- `script.js`

## Deployment
1. Back up the currently published site files.
2. Replace the repository-root `index.html` and `script.js` with the files in this patch.
3. Ensure the existing `../migrations/dalbbang-v3.3.0-membership.sql` migration has been reviewed and applied in Supabase. It provides the quarterly spending table and `evaluate_moonbbie_memberships` function.
4. Test Q1–Q4 date boundaries, verified orders, cancelled/refunded orders, and the following-quarter calculation before publishing.

No database migration is included in this UI patch. The existing v3.3.0 SQL foundation already defines quarterly spending and quarterly membership evaluation. Do not re-run historical migrations blindly on production.
