# DalBbang v2.7.0 — MoonBbies Community (Database Foundation)

## Included
- Customer testimonial and gallery submission records.
- Pending/approved/rejected moderation states.
- Private Supabase Storage bucket for MoonBbies gallery uploads (5 MB; JPEG/PNG/WebP).
- Admin moderation RPC.
- One Rp5.000 fixed promo reward per member across either testimonial OR gallery approval.
- Reward promo expires 30 days after approval and can be used once.

## Prerequisites
- DalBbang v2.3 MoonBbies membership migration already installed.
- Existing `public.promos` table (from the DalBbang setup).
- Existing `public.is_dalbbang_admin()` helper.

## Install
1. Back up Supabase first.
2. Supabase Dashboard → SQL Editor → New query.
3. Open `../migrations/dalbbang-v2.7.0-moonbbies-community.sql`, copy all, paste and Run.
4. Confirm `Success`.
5. Do not upload any frontend files yet; this package establishes the database and secure RPC/storage foundation only.

## Important
This migration does not alter checkout functions, existing order data, Moon Points balances, or existing promo records.
It does not yet add the customer-facing Community forms or admin moderation screens. Those are the next frontend patch after the database foundation is confirmed.
