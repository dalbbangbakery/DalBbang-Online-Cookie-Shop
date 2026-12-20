# DalBbang v3.2.0 Full Release
Customer Experience & Account Management

## Included
- My Orders (member-linked orders only)
- Order details, payment/shipping information and status timeline
- Copy tracking number
- My Profile: display name, WhatsApp, email change request (email verification is handled by Supabase Auth)
- Profile photo upload (JPG/PNG/WebP, max 2 MB) and built-in avatar choices
- Change Password (re-authenticates current password before update)
- Forgot Password / recovery email / set new password
- Multiple saved addresses with a single default address
- RLS policies for own addresses and own member-linked orders
- Supabase Storage bucket and owner-folder policies for profile photos

## Requirements
- DalBbang v3.1.0 deployed.
- Existing MoonBbies Auth and membership migration v2.3.x installed.
- Supabase Auth email confirmation and recovery redirects configured.
- Supabase Storage available within the current project plan.

## Installation
1. Backup Supabase database.
2. Supabase Dashboard → SQL Editor → New query.
3. Run `../migrations/dalbbang-v3.2.0-full-migration.sql` in one go.
4. In GitHub repository root, replace:
   - `index.html`
   - `script.js`
   - `styles.css`
5. Commit changes and wait for GitHub Pages deployment.
6. Hard refresh browser (Ctrl+Shift+R).

## Supabase Auth configuration
In Authentication → URL Configuration:
- Add the production GitHub Pages URL to Site URL / Redirect URLs.
- Allow the same URL with `?member=recovery`.
- Confirm email templates for password recovery point to the configured redirect.
- Email change requests use Supabase Auth's confirmation flow. The user must verify the new email.

## Storage
Migration creates the public `moonbbie-avatars` bucket with a 2 MB limit and JPG/PNG/WebP MIME allowlist. Upload policies restrict object paths to the authenticated user's UUID folder. Public read is intentional because profile images are public-facing assets; do not upload private documents.

## Functional notes
- Existing `moonbbie_profiles` and Moon Points balances are preserved.
- Orders are visible only when associated with the signed-in user through `orders.member_user_id`.
- Historical orders not linked to a MoonBbie account cannot be attributed automatically.
- Password reset email delivery depends on Supabase email quota/configuration. No paid SMTP is enabled by this package.
- Addresses are private to their owner under RLS.
- The single default address trigger clears any previous default for that same user.
- Customer order timeline uses persisted order status; it does not invent tracking events.
- No paid tracking aggregator is included.

## Validation before release
- Test signup/login and email verification.
- Test forgot-password email, recovery link and password reset.
- Test change-password with correct and incorrect current password.
- Test profile edit, avatar selection and photo upload.
- Test email change confirmation.
- Test create/edit/delete multiple addresses and default address switching.
- Test order history only displays current member's linked orders.
- Test order status, payment info and manual tracking number.
- Test existing checkout, Moon Points, Inventory, Shipping, Admin/Staff permissions and voucher flows.
