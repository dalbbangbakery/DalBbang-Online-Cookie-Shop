# DalBbang Patch v3.3.5 — Gift Backpack + QRIS Recovery

## Fix 1: Admin gifts now behave like Moon Shop rewards
- Admin gift creates one `moonbbie_point_redemptions` row per gifted item.
- Each row has `status='approved'`, `selected_product_id/name`, `reward_key='admin_gift'`, and `points_spent=0`.
- This makes the item appear in the existing My Backpack UI and lets the customer use it through the existing `create_member_order_with_backpack_reward` checkout flow.
- No stock is reserved or deducted when the gift is sent.
- The existing checkout/order confirmation flow remains responsible for inventory deduction when the gift is actually used in an order and the order is confirmed, per the current order/inventory logic.
- Moon Points are not deducted.
- Gift audit history and mailbox notification remain.

## Fix 2: QRIS image recovery
- Adds a cache-busted QRIS asset URL.
- If the image fails to load, JavaScript retries once using a canonical URL derived from the deployed page URL.
- Updates script cache-buster so browsers do not keep stale checkout code.

## Files in this patch
Root repository replacements:
- `index.html`
- `script.js`
- `admin.html`
- `admin.js`
- `admin.css`
- `mailbox.html`
- `mailbox.js`
- `../migrations/dalbbang-moonbbie-gift-center.sql`

Keep all existing folders and assets, especially `assets/qris-dalbbang.webp`. Do not upload the patch ZIP as a nested folder.

## Installation order
1. Back up the latest repository ZIP and take a Supabase database backup.
2. Supabase Dashboard → SQL Editor: run the complete `../migrations/dalbbang-moonbbie-gift-center.sql` once.
   - It updates the points_spent check to allow zero for admin gifts.
   - It replaces the admin gift RPC.
   - It does not deduct stock or Moon Points when a gift is sent.
3. Upload/replace the eight listed files at the repository root.
4. Commit to the branch used by GitHub Pages and wait for deployment.
5. Hard refresh the site (Ctrl+Shift+R).
6. Test with Stephanooo:
   - Send VelviMoon Crush × 1 from Gift Center.
   - Confirm item appears in My Profile → My Backpack.
   - Confirm points unchanged and stock unchanged immediately after gift.
   - Use the backpack item in a test order.
   - Confirm admin order approval causes inventory to be deducted according to the existing order confirmation process.
7. Test checkout QRIS:
   - Open checkout and select QRIS.
   - Confirm QRIS image displays and button text matches QRIS.
   - Test on desktop and mobile, with hard refresh.

## Important
- Existing previously sent gift records from v3.3.4 are not automatically migrated into My Backpack. If Stephanooo's previous gift was already sent, send a new test gift after this patch, or request a separate safe backfill using the old gift row ID.
- The SQL migration must be run before deploying the updated frontend.
- Verify inventory behavior using a test order before using this flow for real customer compensation.
