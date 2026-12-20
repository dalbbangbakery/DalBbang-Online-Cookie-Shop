# DalBbang v2.7.2 — Community contributor identity

## What's updated
- Added required contributor name (2–60 characters) to testimonial and gallery submissions.
- Added optional Instagram username (up to 30 characters; letters, numbers, dots and underscores).
- Shows the submitted name and optional Instagram handle on the Community Wall, personal contribution history, and admin moderation list.
- Keeps the existing rating, upload, moderation, and reward workflow.

## Required Supabase upgrade
This is a small database upgrade on top of the already-installed v2.7.0 Community migration.

1. Supabase Dashboard → SQL Editor → New query.
2. Open `../migrations/dalbbang-v2.7.2-community-name-instagram.sql`.
3. Copy the entire SQL and run it once.
4. Confirm `Success`.
5. Then replace the website files listed below in your GitHub Pages repository.

The upgrade adds one nullable `instagram_username` column and replaces the submission RPC signature. It does not delete submissions, rewards, orders, Moon Points, or promo records. The old RPC function signature is dropped so the API does not keep resolving an outdated overload.

## Website files to replace
- `community.html`
- `community.js`
- `community.css`
- `admin.js`

No changes to checkout, orders, login, or payment functions are included.
