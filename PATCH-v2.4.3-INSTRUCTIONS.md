# DalBbang v2.4.3 — Checkout Restore / Autosave Race Fix

## What changed
- Checkout restoration now runs synchronously before autosave listeners and startup UI updates.
- Autosave is blocked until restoration completes successfully.
- If stored checkout data is malformed or restoration fails, autosave remains disabled so the site cannot overwrite potentially recoverable checkout data with blank fields.
- The `script.js` cache version is bumped to `2.4.3` so GitHub Pages browsers fetch the patched script instead of reusing an older cached copy.

## Deploy
1. Back up the current GitHub repository.
2. Extract this ZIP.
3. Upload/replace the files at the repository root, preserving the `assets/` folder and all other existing files.
4. Commit the changes to branch `main`.
5. Wait for GitHub Pages deployment to finish.
6. Open the website and hard-refresh with `Ctrl + Shift + R`.
7. Test by adding a cookie, entering checkout details, refreshing, and checking that the cart and form fields remain.

## Notes
- No Supabase SQL changes are required for this frontend persistence fix.
- Existing checkout storage keys are retained (`dalbbang_checkout_v24`, with compatibility reads for older v2.2 and v2.1 keys).
- Browser storage remains local to the same browser/device. Private browsing or clearing site data can remove it.
