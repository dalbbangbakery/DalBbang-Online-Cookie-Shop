# DalBbang Seasonal Collection Update

## Files changed (root website files used by GitHub Pages)
- `index.html`: Seasonal Collection section and navigation link.
- `products.js`: Frosty Choco product, seasonal dates, and voucher exclusion flag.
- `script.js`: seasonal rendering, active date check, and voucher discount calculation excluding seasonal items.
- `styles.css`: responsive seasonal presentation.
- `assets/products/frosty-choco.webp`: supplied Frosty Choco product image.
- `../migrations/seasonal-collection-migration.sql`: database product registration and server-side voucher exclusion.

## Deploy
1. Back up the current GitHub repository.
2. Replace the repository files with the contents of this ZIP, preserving the root layout.
3. In Supabase SQL Editor, run `../migrations/seasonal-collection-migration.sql` once.
4. Wait for GitHub Pages deployment, then hard-refresh the site (Ctrl/Cmd+Shift+R).

## Important verification
- Seasonal availability is configured for 1–31 December 2026 (Asia/Jakarta).
- Frosty Choco is priced at Rp20,000; Rp25,000 is shown as the crossed-out reference price.
- Voucher minimum spend uses the full cart subtotal; voucher discount is calculated only on eligible non-seasonal products.
- Test guest and MoonBbies checkout with Cookie Moonster + S'Mores Moon + Frosty Choco, then verify order total and order record.
- This package has JavaScript syntax checks only. Live Supabase transaction testing requires your connected project and credentials.
