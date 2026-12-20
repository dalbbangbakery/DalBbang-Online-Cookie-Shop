# DalBbang v2.4.2 — Checkout Stability Fix

## Included
- Restores a pickup date + time field in checkout.
- Enforces 45-minute minimum lead time in the browser and Supabase RPC.
- Requires 15-minute time increments.
- Persists the selected pickup time with the rest of checkout state.
- Includes a Supabase SQL migration for `scheduled_time` and updated guest/member checkout RPCs.

## Installation
1. Back up the current GitHub repository before replacing files.
2. Upload the root `index.html` and `script.js` from this ZIP to the repository root (same location as the currently deployed files).
3. In Supabase SQL Editor, create a new query and run `../migrations/dalbbang-v2.4.2-checkout-stability.sql`.
4. Commit the website files to GitHub and wait for GitHub Pages to redeploy.
5. Hard-refresh the website (Ctrl+Shift+R) and test date/time, 45-minute limit, and refresh persistence.

## Important
- The SQL migration replaces the guest and MoonBbies checkout RPC signatures. Run it before deploying the new website files, so checkout requests do not temporarily fail.
- The migration preserves existing orders and member profiles. It adds a nullable `scheduled_time` column; old orders remain valid with no historical pickup time.
- The browser validates the 45-minute limit for usability; the database RPC independently validates it to prevent bypassing browser checks.
- Test in a non-production window first. Do not paste Supabase secret keys into the website or GitHub.
