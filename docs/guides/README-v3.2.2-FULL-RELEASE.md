# DalBbang v3.2.2 Full Release

Checkout, Mailbox & Operations Refinement

## Included
- Checkout saved-address loading now parses the Supabase REST response before using rows; default saved address autofills recipient, phone and address when checkout fields are blank.
- iOS Safari cart/checkout drawer stability: body scroll lock with exact scroll restoration, dynamic viewport sizing, safe-area padding, contained nested scrolling, full-screen cart on small device screens and touch-friendly inputs.
- Pickup and local-delivery times restricted to 10:00–22:00, 15-minute increments, minimum 45-minute lead time. The same constraints are validated on submit.
- Mail Center voucher selection is now a dropdown populated from active, started, unexpired vouchers with remaining quota, rather than manually typed codes.
- Mailbox Inbox/Trash folders, single and bulk trash, restore, empty Trash and retention metadata.
- Messages move to Trash 30 days after creation; Trash is permanently purged 30 days after trashing. Supabase pg_cron is scheduled when the extension is already enabled. Otherwise retention runs when a member opens the mailbox.

## Install
1. Back up the Supabase database.
2. Run `../migrations/dalbbang-v3.2.2-full-migration.sql` once in Supabase SQL Editor.
3. In GitHub repository branch `main`, root folder, replace the files from this package. Keep the repository's existing `config.js` and assets.
3. Replace these files in repository root: `index.html`, `script.js`, `styles.css`, `admin.html`, `admin.js`, `mailbox.html`, `mailbox.js`, `mailbox.css`. Do not replace `config.js` or the assets folder.
4. Commit and wait for GitHub Pages deployment.
5. Confirm asset URLs show version `3.2.2`, then test on iPhone Safari, Android Chrome and desktop.

## iOS issue observed in supplied screen recording
The recording shows the cart/checkout drawer occupying only part of the visible iPhone screen while the underlying desktop navigation remains visible. This is consistent with Safari using a wider desktop layout viewport (for example, desktop-site mode), while the drawer remains capped at 420px. v3.2.2 adds a device-width fallback to make the cart drawer cover the full iPhone screen, and locks background page scrolling while the drawer is open. This is a code-level fix; it still requires live iPhone Safari verification.

## Retention behavior
- Inbox messages older than 30 days are moved to Trash.
- Messages remain in Trash for 30 days from `trashed_at`.
- Users may restore a message during that Trash period.
- Empty Trash deletes the signed-in user's trashed messages immediately.
- Permanent mailbox deletion never deletes the underlying order, payment, voucher, points ledger or campaign source records.
- If `pg_cron` is not enabled, the mailbox calls the maintenance function on open. This is a fallback and means cleanup occurs on the next mailbox visit rather than at the exact deadline.

## Validation status
JavaScript syntax checks are included in the build process. Supabase migration execution, live voucher lookup, iOS Safari behavior and regression testing still require deployment-side acceptance tests.
