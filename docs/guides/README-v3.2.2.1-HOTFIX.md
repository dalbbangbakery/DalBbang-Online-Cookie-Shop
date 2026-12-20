# DalBbang v3.2.2.1 Hotfix

## Fixes
- Product card titles and price badges stack on narrow screens to prevent overlap.
- Empty cart item scroller is hidden when there are no items; basket footer remains anchored below the empty state.
- Checkout time picker changed from native `input[type=time]` to a fixed 15-minute select from 10:00 through 22:00. Options earlier than the 45-minute lead-time are disabled for today's date.
- Existing submit-time schedule validation remains in place.

## Install
1. No SQL migration is required.
2. In GitHub branch `main`, root, replace `index.html`, `script.js`, and `styles.css`.
3. Keep `config.js`, assets, and all other files unchanged.
4. Commit and wait for GitHub Pages.
5. Confirm `index.html` references `script.js?v=3.2.2.1` and `styles.css?v=3.2.2.1`.

## Test
- Product names and prices on Android narrow screens.
- Empty and populated basket layout on Android and desktop.
- Checkout time options: latest 22:00; no later option.
- Existing saved address, mailbox, voucher selection and checkout behavior.
- iOS Safari remains unverified until a physical iPhone test is available.
