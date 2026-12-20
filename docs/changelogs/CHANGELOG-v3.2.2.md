# DalBbang v3.2.2

- Fixed saved-address checkout integration by parsing the Supabase REST response JSON before treating it as an array.
- Stabilized iOS checkout drawer scrolling and sizing; locked background page scroll and added safe-area/dynamic viewport support.
- Restricted pickup and local-delivery schedule to 10:00–22:00 in 15-minute intervals with a 45-minute minimum lead time.
- Replaced manual Mail Center voucher code entry with a live active-voucher dropdown.
- Added mailbox Inbox/Trash folders, single/bulk delete, restore and empty-trash controls.
- Added 30-day Inbox-to-Trash and 30-day Trash retention functions, with pg_cron scheduling when available.
