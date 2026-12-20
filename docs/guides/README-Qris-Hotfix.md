# DalBbang QRIS Checkout Hotfix

This patch replaces only `script.js` in the repository root. It preserves the existing B2B page and other website files.

## Install
1. Back up the current root `script.js` from GitHub (open it, then Download raw file / save a copy).
2. In the repository root, open `script.js` and choose Edit (pencil), or use Add file → Upload files.
3. Replace the existing root `script.js` with this patched file. Do not replace `current/script.js`.
4. Commit to the same branch used by GitHub Pages.
5. After deployment, open the shop and hard-refresh (`Ctrl+Shift+R` on desktop; on mobile, clear/reload the page cache).

## What it changes
- Synchronizes the checkout payment button and detail panels immediately after checkout state is restored.
- Keeps the QRIS action disabled until the QRIS image is confirmed loaded.
- Shows a clear QRIS image loading error instead of leaving a stale Cash button.
- Re-synchronizes after returning to the page from browser back/forward cache.

No Supabase schema, payment credentials, QRIS image, or order-creation logic is changed. QRIS remains the existing manual QR scan + WhatsApp proof workflow.
