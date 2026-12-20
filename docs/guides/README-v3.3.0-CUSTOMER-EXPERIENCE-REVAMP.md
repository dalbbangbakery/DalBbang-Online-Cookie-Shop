# DalBbang v3.3.0 Customer Experience Revamp

## Included
- Moon Shop moved from the Home content flow to a dedicated `#moon-shop` navigation route.
- My Profile is now a full-page route at `#profile`; login/authentication is presented in that route when signed out.
- Removed the standalone My Mailbox navigation link and embedded the existing mailbox experience under My Profile > My Inbox.
- Added a membership progress dashboard showing current tier, verified lifetime spending preview, next tier threshold, remaining spend, multiplier and known tier benefits.
- Preserved the existing MoonBbies tier names and thresholds: New Moon (0), Crescent Moon (300,000), Half Moon (750,000), Full Moon (1,500,000); multipliers 1x, 1.25x, 1.5x, 2x.
- Preserved the v3.3.0 foundation ZIP changes, including 200 MP Moon Shop redemption and birthday profile field.

## Important membership data note
The current production database migration still uses quarterly spending and quarterly membership evaluation. The progress dashboard reads verified member orders as a lifetime-spending preview. It does not itself change the authoritative database membership tier or Moon Points multiplier. Do not treat this frontend patch as the lifetime Membership Engine migration. Refund/chargeback reconciliation and the new annual review must be implemented in the paired database migration before production tier changes are enabled.

## Deploy
1. Back up the currently deployed repository.
2. Replace the matching root files from this ZIP: `index.html`, `script.js`, `styles.css`, `mailbox.html`, `mailbox.css`.
3. Upload the files to the same hosting/repository branch and allow deployment to finish.
4. Test desktop and mobile routes: `/#home`, `/#moon-shop`, `/#profile`.
5. Test member login, My Profile tabs, My Inbox embedded view, Moon Shop reward redemption, and checkout login prompts.
6. Do not run a database migration for this frontend-only patch.

## Rollback
Restore the five root files from the backup/repository commit. No database objects are changed by this patch.
