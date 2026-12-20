# DalBbang v3.3.0 — Phase 4 Redemption + UUID Idempotency Patch

This is a targeted patch for the v3.3.0 Membership Build Foundation.

## Included
- `script.js`: sends a stable UUID request ID with each Moon Shop redemption. The ID is retained in `sessionStorage` until the request succeeds, so a retry in the same browser tab reuses the same idempotency key.
- `admin.html`: updates Moon Shop admin copy to 200 MP.
- `../migrations/dalbbang-v3.3.0-phase-4-redemption-final.sql`: adds request idempotency, FIFO lot allocation, 200 MP redemption, and FIFO restoration on permitted rejection.

## Deployment order
1. Back up the Supabase database and current website repository.
2. Apply the SQL migration in Supabase SQL Editor.
3. Check that the final verification queries return both redemption RPC signatures:
   - `redeem_moonbbie_free_cookie(text)`
   - `redeem_moonbbie_free_cookie(text, uuid)`
4. Merge the updated `script.js` and `admin.html` into the existing site repository.
5. Deploy to a staging branch first, then test with a test MoonBbie account.

The one-argument RPC remains as a compatibility wrapper for an older frontend build. The updated frontend uses the two-argument RPC and sends the UUID.

## Important safeguards
- Historical redemption rows and old reward codes are not rewritten.
- Existing `admin_update_moonbbie_redemption(bigint,text)` signature and Owner/Staff permission checks are retained.
- Rejection restores points to the exact FIFO lots originally consumed, preserving each lot's original expiry.
- The legacy refund path remains for historical redemptions that have no allocation rows.
- Approval/rejection behavior remains consistent with the existing admin UI: normal pending redemption can be rejected; an already-approved selected-product reward is not silently rejected through this RPC.
- No automatic stock decrement is introduced.
- This package has not been executed against the user's live Supabase database. Apply to staging and verify before production deployment.


## UI price correction
The patch also includes `index.html`, which displays the Moon Shop price and Redeem CTA as 200 MP. Deploy all three frontend files (`index.html`, `script.js`, `admin.html`) from this patch.
