# DalBbang v3.3.0 — MoonBbie Membership Build Foundation

Base: DalBbang v3.2.3 Hotfix 2B (My Backpack + Persistent Rewards)

## Included in this build foundation
- Adds the MoonBbie membership settings, quarterly spending, membership history, point-lot, and birthday-voucher database structures.
- Adds one-time birth-date registration RPC (`set_moonbbie_birth_date`). Existing birth dates cannot be changed by members after first save.
- Adds quarterly spend capture when an order payment first becomes `verified`.
- Adds quarterly membership evaluation RPC (`evaluate_moonbbie_memberships`). It is admin-only and should be run after the quarter closes, passing the quarter start date.
- Adds multiplier-aware points award with fractional carry and 12-month expiry metadata for newly earned points.
- Adds daily processing RPCs for birthday issuance and individual point-lot expiry.
- Updates Moon Shop Free Cookie price in the bundled 2B SQL and UI from 150 MP to 200 MP.
- Adds Date of Birth to the existing Profile form and displays the member's current membership level.

## Important: this is a foundation build, not a deploy-ready full release
The following work must be completed and tested before production deployment:
1. Owner/Staff Management UI for editing thresholds, multipliers, benefits, and manual member level overrides is not included yet. The settings table currently has defaults matching the approved blueprint.
2. Birthday vouchers are created in `moonbbie_birthday_vouchers` and a Mailbox notification is generated, but the full My Backpack display + checkout consumption path for birthday vouchers still needs implementation.
3. Schedule `issue_moonbbie_birthday_rewards()` daily at 00:01 Asia/Jakarta and `expire_moonbbie_points()` daily using Supabase Cron only after the point-lot migration/backfill has been reviewed.
4. Existing Moon Points balances are preserved, but existing balances do not yet have expiry lots. Do not run expiry processing until a reviewed legacy-lot backfill has been applied. This prevents accidental expiration of old balances.
5. The bundled award function applies membership multipliers to new verified orders. Test with a staging database first. Refund/reversal reconciliation for previously awarded points must be completed before production.
6. Quarterly evaluation is an explicit admin RPC call; automated quarter-end scheduling and Admin UI are not included in this foundation.
7. The current 2B SQL file is updated to 200 MP. If Hotfix 2B was already run in production, re-run only the v3.3.0 migration and apply the 200 MP redemption RPC update separately; do not blindly rerun the entire historical migration.

## Deployment order
1. Back up Supabase database and current GitHub Pages repository.
2. Deploy the matching frontend files from this package to a staging branch.
3. Review and run `../migrations/dalbbang-v3.3.0-membership.sql` in Supabase SQL Editor after v3.2.3 Hotfix 2B.
4. Run staging tests for verified order points, fractional carry, quarter evaluation, DOB save/lock, birthday issuance, and expiry.
5. Do not enable expiry cron until legacy point lots are reconciled.

## Approved business rules represented
- Levels: New Moon, Crescent Moon, Half Moon, Full Moon.
- Quarterly thresholds: Rp0, Rp300,000, Rp750,000, Rp1,500,000.
- Multipliers: 1x, 1.25x, 1.5x, 2x.
- Moon Shop Free Cookie: 200 MP.
- New member: full-quarter qualification, no prorating.
- Moon Points expiry: 12 months from earning, individual expiry, FIFO lot structure.
- Birthday reward target: Half Moon and Full Moon; birthday date is private profile data; expiry at 23:59 WIB on birthday.
