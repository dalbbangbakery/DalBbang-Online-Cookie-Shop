# DalBbang v3.2.1 Full Release
Customer Experience & MoonBbie Engagement

## Basis and deployment
- Built from the uploaded v3.2.0 Hotfix 2 repository.
- GitHub Pages source remains `main` / root.
- Root is the deployable site. The legacy `current/` folder is not used by Pages.

## Included
1. Saved Addresses in Profile are selectable during checkout; default address is preselected.
2. Members can save a new checkout address to their profile.
3. Guest checkout reminder appears before order creation / WhatsApp handoff; users may login/register or continue as guest.
4. Reuses v2.8 `moonbbie_mailbox_messages` for order, payment, tracking and points notifications.
5. Mailbox filters: all, orders, points, vouchers/promos, announcements.
6. Admin Mail Center for in-app announcements and existing active voucher codes, all members or selected recipients.
7. Staff permissions: `mail.view`, `mail.send`, `mail.voucher.send`, `mail.manage`.

## Installation
1. Back up Supabase.
2. Supabase SQL Editor: run `../migrations/dalbbang-v3.2.1-full-migration.sql` once.
3. GitHub branch `main`, root: replace `index.html`, `script.js`, `styles.css`, `admin.html`, `admin.js`, `admin.css`, `mailbox.html`, `mailbox.js`, `mailbox.css`.
4. Commit and wait for GitHub Pages deployment.
5. Confirm cache versions show `3.2.1`.

## Important behavior
- Guest transactions do not earn Moon Points and are not attached to a MoonBbie account.
- Guest reminder is informational, not a forced login gate.
- Saved addresses require a signed-in MoonBbie. New address save uses the existing secure `save_moonbbie_address` RPC.
- Guest checkout order path remains `create_order_with_promo`; member checkout remains `create_member_order_with_promo`.
- Automatic order notifications are only sent to orders linked to a MoonBbie account.
- Notifications are idempotent through a unique `(user_id,event_key)` index.
- Voucher Mail sends the existing active global promo code to mailbox recipients; it does not mint a separate per-member voucher entitlement.
- In-app only. No external email provider or paid integration is added.
- Mail campaign sending is server-side and requires `mail.send`; voucher campaigns or campaigns attaching a code also require `mail.voucher.send`.
- Staff needs `mail.view` to see the module. Owner has full access.

## Suggested acceptance tests
- Login member with multiple saved addresses: default selected, switch address, confirm fields populate.
- Checkout new address save to profile; refresh Profile and confirm address appears.
- Guest submit shows reminder; continue guest creates order without Moon Points.
- Login from reminder preserves cart and checkout fields; member checkout links order to member account.
- Member order creation, payment verification, status change and tracking number each create one matching mailbox message.
- Points ledger insert creates one Moon Points mailbox message.
- Mail Center sends announcement to all and selected members.
- Voucher mail rejects inactive/expired/exhausted codes.
- Staff without mail.view cannot open module; with mail.view can view; mail.send and mail.voucher.send are separately enforced.
