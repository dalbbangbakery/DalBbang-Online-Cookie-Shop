# DalBbang v3.2.0 Hotfix 2
1. Run `../migrations/dalbbang-v3.2.0-hotfix2-address-rpc.sql` in Supabase SQL Editor.
2. Replace root `index.html`, `script.js`, `styles.css` in branch `main`.
3. Commit and wait for Pages deployment.
4. Confirm assets now use `3.2.0-hotfix2`.

Changes:
- Change Password uses the fresh access token from password reauthentication and clears inputs individually; no form.reset().
- Save/Edit Address uses a SECURITY DEFINER RPC that derives owner from auth.uid(), never trusting a user_id supplied by browser.
- Eye control uses visible eye glyph and explicit high-contrast CSS positioning.
