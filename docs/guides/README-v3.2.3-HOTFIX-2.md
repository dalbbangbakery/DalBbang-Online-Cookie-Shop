# DalBbang v3.2.3 Hotfix 2 — Verified Reviews + Moon Shop

## Included
### Verified Purchase Reviews
- Member-only review form in Account > My Reviews.
- Reviews are available only for orders with `payment_status=verified` and `order_status=completed`.
- One review per member/order/product.
- Rating 1–5, text review, optional photo (max 5 MB).
- Reviews enter pending moderation.
- Owner/Staff with `reviews.moderate` can approve/reject.
- Public product cards show the average rating and review count from approved reviews.

### Moon Shop
- Member tab with Free Cookie redemption at 500 Moon Points.
- Redemption history and status.
- Owner/Staff with `moonshop.manage` can approve, reject/refund, and mark fulfilled.
- Redemption deducts 500 points while creating the pending redemption in one database transaction.
- Rejection refunds points once and sends an in-app Mailbox notification.
- Additional rewards remain Coming Soon.

## Database
Run `../migrations/dalbbang-v3.2.3-hotfix2-reviews-moonshop.sql` once in Supabase SQL Editor.
This is an additive migration. It does not delete or rewrite existing orders, profiles, addresses, inventory, points ledger, or mailbox messages.
The migration creates a private `moonbbie-reviews` Storage bucket and RLS policies.

## GitHub deployment
After the SQL migration succeeds, extract this ZIP and replace the complete repository root contents on branch `main` with the included `DalBbang-Online-Cookie-Shop-main` contents.
This package includes the previous Hotfix 1A Wishlist fix, so Wishlist remains working.
Commit message:
`DalBbang v3.2.3 Hotfix 2 - Reviews and Moon Shop`

## Owner / Staff permissions
New permission keys appear in Admin > Management > Staff & Permissions:
- `reviews.moderate`
- `moonshop.manage`

Owner has access automatically. Staff receive no new access until Owner enables the permission.

## Acceptance tests
1. Login as a member with a completed, verified order.
2. Account > My Reviews: submit a 1–5 star review, optionally attach a photo.
3. Confirm status is pending and cannot submit a duplicate for the same order/product.
4. Login as Owner; Management > Product Reviews; approve or reject.
5. Confirm approved rating summary appears on product cards.
6. Account > Moon Shop; redeem with at least 500 MP.
7. Confirm balance decreases by exactly 500 and redemption appears as pending.
8. Admin > Moon Shop Redemptions; approve, then mark fulfilled.
9. Create another redemption and reject it; confirm 500 MP is refunded exactly once.
10. Verify corresponding notifications in My Mailbox.
11. Test Staff without permissions, then grant each permission individually and retest.

## Important
Do not run this migration more than once unless the first run failed and Supabase confirms the transaction rolled back.
The SQL migration must complete successfully before deploying the frontend.


## Hotfix 2A UI refinement
- Replaced the review rating dropdown with a clickable 5-star picker, matching the MoonBbies Community rating style.
- Moved Moon Shop from the Profile tabs to its own section on the Home page, directly after Community Wall.
- Redemption history and redeem action are available in the Home Moon Shop section.
- No additional SQL migration is required for this UI-only refinement.
