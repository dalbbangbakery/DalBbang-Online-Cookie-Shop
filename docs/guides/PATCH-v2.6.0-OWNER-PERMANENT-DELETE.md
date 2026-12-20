# DalBbang v2.6.0 — Owner Permanent Delete

## Scope
- Adds an archive-only **Hapus Permanen** action in the admin dashboard.
- The action is rendered only for an active Owner account.
- The database RPC independently checks `public.is_dalbbang_owner()`, so Staff cannot invoke it directly.
- Only archived orders can be deleted.
- The order row is physically deleted and therefore no longer appears in admin lists or monthly recap queries.
- The MoonBbies profile/account remains. Points awarded by the deleted order are reversed and that order's points-ledger row is deleted.
- No deletion/audit-log row is created.

## Install order
1. Back up the current repository and Supabase database first.
2. In Supabase SQL Editor, run `../migrations/dalbbang-v2.6.0-owner-permanent-delete.sql`.
3. In the GitHub repository root, replace `admin.js` with the file in this ZIP. `admin.html` and `admin.css` do not need replacement for this patch.
4. Commit the change and wait for GitHub Pages to deploy.
5. Hard-refresh the admin page.

## Test
1. Sign in as Owner, open Arsip, and permanently delete a test archived order.
2. Confirm it disappears from Arsip and from the monthly recap for that order's month.
3. Confirm the member profile still exists. If the order had awarded points, the corresponding points are reversed.
4. Sign in as Staff: no permanent-delete button should appear.
5. As Staff, direct RPC invocation must fail with permission denied.

## Important
Permanent deletion cannot be undone. It physically deletes the order row and its order-linked MoonBbies points-ledger entry. Back up before using it. Existing old `archived_deleted_at` fields are not used by this patch.
