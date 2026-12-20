# DalBbang v3.2.3 Hotfix 1 — Wishlist Cookies

## Included
- Wishlist heart button on product cards.
- My Wishlist tab in the logged-in MoonBbie account.
- Add/remove wishlist items.
- Add a saved wishlist product directly to cart.
- Wishlist data is tied to the authenticated Supabase user.
- RLS policies restrict each MoonBbie to their own wishlist.

## Database
Run `../migrations/dalbbang-v3.2.3-hotfix1-wishlist.sql` once in Supabase SQL Editor.
This is an additive migration and does not alter existing orders, profiles, addresses, or Moon Points.

## GitHub deployment
On branch `main`, repository root, replace only:
- `index.html`
- `script.js`
- `styles.css`

Do not replace `config.js`, `assets/`, or other files.

Commit message:
`DalBbang v3.2.3 Hotfix 1 - Wishlist Cookies`

## Test
1. Log in as MoonBbie A.
2. Tap a product heart; it should become filled.
3. Open Account → My Wishlist; the saved product should appear.
4. Add it to cart from Wishlist.
5. Remove it from Wishlist.
6. Log out and log in as MoonBbie B; A's wishlist must not be visible.
7. Refresh while logged in; wishlist must remain.
8. Test on Android and desktop.

Guest users are prompted to log in before saving a persistent wishlist.
