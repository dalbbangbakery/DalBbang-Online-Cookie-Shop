# DalBbang v2.6.0 — Admin Archive Cleanup (Phase 1)

## Included
- Adds a safe “Hapus dari arsip” action, visible only when the admin is viewing archived orders.
- The action soft-hides the archived order from the archive list using `archived_deleted_at`.
- The underlying order row is retained. Existing monthly recap logic remains unchanged, so historic financial totals remain available.
- Existing restore action remains available for archived orders that have not been hidden.

## Install
1. Back up the current repository files and Supabase database first.
2. In Supabase SQL Editor, run `../migrations/dalbbang-v2.6.0-archive-cleanup.sql`.
3. In the GitHub repository root, replace `admin.html`, `admin.js`, and `admin.css` with the files in this ZIP.
4. Commit and wait for GitHub Pages deployment.
5. Open Admin → Pesanan → Tampilkan arsip. Confirm that archived orders show “Pulihkan dari arsip” and “Hapus dari arsip”.
6. Test on one known test order first. Confirm it disappears from the archive list and remains included in the monthly recap.

## Important
- This phase does not permanently delete financial/order records.
- This phase does not yet include public testimonial/gallery submission forms or automatic Rp5,000 contribution vouchers. Those require the next community phase, including moderation and secure upload policies; do not promise these are live from this patch alone.
