# DalBbang Event Spotlight + Seasonal / Responsive Fix

## Included fixes
- Seasonal collection now has delegated click handlers, so Frosty Choco Add to Cart and quantity buttons work.
- Seasonal product card displays live inventory stock (or Sold out) instead of a static seasonal note.
- Compact auto-sliding Event Spotlight on homepage.
- Owner-only Event Spotlight manager in Management. Create, edit, activate/deactivate, reorder, and delete monthly event banners.
- QRIS desktop image sizing and cache-busting update.
- Responsive event banner layout for phone, tablet, and desktop.

## Upload to GitHub
Replace these root files: `index.html`, `script.js`, `styles.css`, `admin.html`, `admin.js`, `admin.css`. Keep all other existing files.

## Supabase migration
Run `../migrations/dalbbang-event-spotlight.sql` once in Supabase SQL Editor. It creates `site_events`; public users can read only currently active events, while only Owner can manage them.

## Manage monthly events
Open Management → Event Spotlight (Owner account). Add title, short description, optional image URL and destination URL, start/end dates, and display order. You can edit or deactivate old events without redeploying GitHub Pages.

## QRIS
The existing `assets/qris-dalbbang.webp` is retained. Do not remove or rename it.

## QA notes
JavaScript syntax is checked in this package. Live Supabase permissions, actual QRIS loading on the user's PC/browser, and checkout transaction must be verified after deployment.
