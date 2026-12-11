# DalBbang Online Cookie Shop — Website v2

Website statis untuk GitHub Pages dengan katalog cookies, keranjang mengambang, promo Supabase, tanggal pemesanan, pilihan penerimaan, QRIS, dan konfirmasi pembayaran melalui WhatsApp.


## B2B Partnership page
- The main shop navigation now includes a **B2B Partnership** tab that opens `b2b.html`.
- The B2B page follows the approved five-part design direction: hero, why choose DalBbang, 16-flavor catalog, partnership CTA, and contact/inquiry.
- It reuses the existing Dal and Bbang mascot artwork and the product photos in `assets/`.
- The inquiry form prepares a WhatsApp message using `whatsappNumber` from `config.js`; customers review and send it in WhatsApp.
- Wholesale prices are intentionally requested through the inquiry flow because no confirmed wholesale price tiers were included in the supplied project files.
- Keep `b2b.html`, `b2b.css`, and `b2b.js` in the repository root when publishing to GitHub Pages.

## Isi upgrade v2
- Keranjang mengambang di layar HP dan kontrol jumlah `− 1 +` langsung di kartu produk.
- Tanggal pemesanan dapat dipilih untuk hari ini atau tanggal mendatang.
- Pilihan delivery lokal gratis, self pickup, atau pengiriman luar kota.
- Pengiriman luar kota menyediakan tautan cek tarif J&T dan tautan checkout ongkir Shopee. Biaya kirim luar kota dikonfirmasi admin dan dibayar terpisah.
- QRIS resmi DalBbang ditampilkan dari `assets/qris-dalbbang.webp`.
- Setelah checkout, detail pesanan otomatis dibuka di WhatsApp DalBbang. Customer melampirkan screenshot bukti pembayaran langsung di chat WhatsApp.
- Pesanan dicatat di Supabase sebagai `pending_verification`; admin memeriksa bukti pembayaran yang dikirim di WhatsApp.
- Order ID otomatis berformat `DBYYYYMMDD-001`, urutan harian tidak dibatasi kapasitas pesanan.
- Promo tetap divalidasi dan dihitung di Supabase; tidak bisa menggabungkan lebih dari satu kode.

## Pengaturan Supabase
Project URL dan publishable key sudah diisi di `config.js` menggunakan nilai yang diberikan pemilik DalBbang. Publishable key aman dipakai di browser. Jangan pernah memasukkan `service_role` key ke website.

1. Buka Supabase → SQL Editor.
2. Jika database promo belum pernah disiapkan, jalankan seluruh isi `supabase-setup.sql` terlebih dahulu.
3. Jalankan seluruh isi `supabase-v2-upgrade.sql` satu kali untuk menambahkan kolom jadwal, metode penerimaan, status pembayaran, dan nomor order harian.
4. Jika sebelumnya sudah menjalankan SQL v2 yang lama, jalankan `supabase-v2-whatsapp-checkout.sql` satu kali agar bukti pembayaran tidak lagi diwajibkan di Supabase Storage.
5. Di Table Editor → `public.promos`, kelola voucher. Tipe diskon `percent` untuk persentase dan `fixed` untuk nominal rupiah. `max_uses` adalah total kuota.


## Contoh tambah voucher di masa depan
Persentase:
```sql
insert into public.promos(code,discount_type,discount_value,max_uses,used_count,min_subtotal,starts_at,expires_at,active)
values ('PROMOBARU30','percent',30,50,0,0,now(),'2027-12-31 23:59:59+07',true);
```

Potongan tetap Rp5.000:
```sql
insert into public.promos(code,discount_type,discount_value,max_uses,used_count,min_subtotal,starts_at,expires_at,active)
values ('HEMAT5000','fixed',5000,100,0,0,now(),'2027-12-31 23:59:59+07',true);
```

Jalankan SQL contoh hanya saat ingin membuat kode voucher baru. Jangan jalankan ulang jika kode yang sama sudah ada.

## Penting tentang QRIS dan verifikasi
QRIS yang dipasang adalah gambar poster yang diberikan pemilik. Nominal pembayaran tetap harus dimasukkan pelanggan sesuai total cookies pada halaman checkout. Website tidak membuat QRIS dinamis dan tidak otomatis mengetahui apakah pembayaran berhasil. Admin memeriksa screenshot bukti pembayaran yang dikirim customer melalui WhatsApp sebelum mengubah status order menjadi verified.

## Upload ke GitHub Pages
1. Ekstrak ZIP ini.
2. Buka repository GitHub `DalBbang-Online-Cookie-Shop`.
3. Upload semua isi folder hasil ekstrak ke root repository, bukan folder ZIP-nya.
4. Commit changes ke branch `main`.
5. Tunggu GitHub Pages selesai deploy lalu refresh website.

Jangan menghapus folder `assets` atau file JavaScript/CSS karena semuanya dipakai oleh website.

Untuk template yang lebih gampang diedit, buka `voucher-template.sql`. Pilih template persen atau nominal tetap, ubah kode/nilai/kuota/tanggal, lalu jalankan satu blok SQL saja.

## Important: upload the complete website
Extract the ZIP and upload **all files and folders inside it** to the repository root. Do not upload only `index.html`, `styles.css`, and `script.js`. The `assets/` folder is required and contains `logo-dalbbang.webp`, `dal.webp`, `bbang.webp`, `qris-dalbbang.webp`, and all product photos. Keep the folder name lowercase exactly as shown.


## Brand asset refresh
- `assets/bbang.webp` and `assets/dal.webp` use the latest supplied character artwork.
- `assets/logo-dalbbang.webp` uses the latest illustrated logo.
- `assets/logo-tulisan.webp` is the latest horizontal wordmark used in the site header.
- Hero greeting is updated to **Hi, MoonBbies!**

## Alur pembayaran WhatsApp (pembaruan)
- QRIS resmi ditampilkan satu kali; tidak ada kotak placeholder kosong.
- Tombol checkout mencatat order dan membuka WhatsApp DalBbang dengan detail pesanan yang sudah terisi.
- Customer perlu melampirkan screenshot bukti pembayaran secara manual di chat WhatsApp, karena tautan WhatsApp biasa tidak bisa otomatis menyertakan file dari perangkat.
- Website tidak lagi mengunggah file ke bucket `payment-proofs`, sehingga error `Bucket not found` tidak muncul lagi.
- Jika sebelumnya sudah menjalankan SQL v2 lama, jalankan `supabase-v2-whatsapp-checkout.sql` di Supabase SQL Editor sebelum menggunakan checkout versi ini.


## Perbaikan error `order_daily_sequences` (jika muncul)
Jika checkout menampilkan `relation "public.order_daily_sequences" does not exist`, buka Supabase → SQL Editor dan jalankan seluruh isi file `supabase-v2-order-sequence-fix.sql`. File ini membuat tabel penghitung nomor order harian dengan aman dan dapat dijalankan ulang. Setelah muncul `Success`, refresh website dan coba checkout lagi. Tidak perlu mengubah bucket Storage atau mengaktifkan upload bukti ke website; bukti pembayaran tetap dilampirkan manual di chat WhatsApp.


## DalBbang v2.1 — Admin, inventory, QRIS/Cash

This ZIP adds `admin.html` (team dashboard), `admin.js`, `admin.css`, and `dalbbang-v2.1-admin-inventory-payment.sql`.

### Before deploying
1. In Supabase SQL Editor, run `dalbbang-v2.1-admin-inventory-payment.sql` after the existing v2 migrations. It is designed to preserve existing orders and products.
2. In Supabase Dashboard → Authentication → Users, create an account for each owner/staff member (email + password). Do not share one password among the whole team.
3. Copy each Auth user's UUID. In SQL Editor, register the owner and staff using this pattern (replace UUID and display name):

```sql
insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-AUTH-USER-UUID-HERE', 'Nama Pemilik', 'owner', true);

insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-STAFF-UUID-HERE', 'Nama Staf', 'staff', true);
```

4. Upload the entire ZIP contents to the repository root, preserving `assets/`.
5. Open `https://YOUR-GITHUB-PAGES-URL/admin.html` and sign in with the created user.
6. In Dashboard → Stok cookies, enter the real stock for each product and save. Blank means stock is not tracked yet; `0` means Sold Out. Existing products start with blank stock intentionally because the real quantities are not known.

### Behavior
- Cash is available for local delivery and self pickup. Cash is blocked for out-of-town shipping.
- QRIS checkout shows the supplied static QRIS image and a download link. It is not dynamic QRIS; customer enters the order amount manually and sends proof in WhatsApp.
- Checkout form/cart/payment selection are saved in the browser while the customer navigates away or refreshes. Browser storage is device/browser-specific.
- Orders are created as `pending_confirmation`. No stock is deducted at checkout.
- The admin dashboard includes Pesanan, Stok cookies, and Voucher tabs. Create percent/fixed vouchers and activate/deactivate them without SQL.
- When an authorized team member clicks **Konfirmasi & kurangi stok**, the database locks the order/products, checks all stock, deducts finite stock atomically, and confirms the order. Stock `NULL` means unlimited/unconfigured and is not deducted.
- QRIS payment status starts `pending_verification`; cash starts `unpaid`. Admin can mark payment verified after checking the actual payment/receipt.
- Team accounts must be registered in Supabase Auth and mapped to `public.admin_users`. Never expose the Supabase `service_role` key in frontend files.

### Notes
- Order ID remains `DBYYYYMMDD-001` and increments by order creation date in Asia/Jakarta.
- The admin page is a static frontend; authorization is enforced by Supabase Auth + RLS + SECURITY DEFINER functions, not by hiding the page URL.
- The SQL migration does not create login credentials. Owner/staff accounts must be created securely in Supabase Auth first.


## DalBbang v2.1 — Admin, inventory, QRIS/Cash

This ZIP adds `admin.html` (team dashboard), `admin.js`, `admin.css`, and `dalbbang-v2.1-admin-inventory-payment.sql`.

### Before deploying
1. In Supabase SQL Editor, run `dalbbang-v2.1-admin-inventory-payment.sql` after the existing v2 migrations. It is designed to preserve existing orders and products.
2. In Supabase Dashboard → Authentication → Users, create an account for each owner/staff member (email + password). Do not share one password among the whole team.
3. Copy each Auth user's UUID. In SQL Editor, register the owner and staff using this pattern (replace UUID and display name):

```sql
insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-AUTH-USER-UUID-HERE', 'Nama Pemilik', 'owner', true);

insert into public.admin_users(user_id, display_name, role, active)
values ('PASTE-STAFF-UUID-HERE', 'Nama Staf', 'staff', true);
```

4. Upload the entire ZIP contents to the repository root, preserving `assets/`.
5. Open `https://YOUR-GITHUB-PAGES-URL/admin.html` and sign in with the created user.
6. In Dashboard → Stok cookies, enter the real stock for each product and save. Blank means stock is not tracked yet; `0` means Sold Out. Existing products start with blank stock intentionally because the real quantities are not known.

### Behavior
- Cash is available for local delivery and self pickup. Cash is blocked for out-of-town shipping.
- QRIS checkout shows the supplied static QRIS image and a download link. It is not dynamic QRIS; customer enters the order amount manually and sends proof in WhatsApp.
- Checkout form/cart/payment selection are saved in the browser while the customer navigates away or refreshes. Browser storage is device/browser-specific.
- Orders are created as `pending_confirmation`. No stock is deducted at checkout.
- The admin dashboard includes Pesanan, Stok cookies, and Voucher tabs. Create percent/fixed vouchers and activate/deactivate them without SQL.
- When an authorized team member clicks **Konfirmasi & kurangi stok**, the database locks the order/products, checks all stock, deducts finite stock atomically, and confirms the order. Stock `NULL` means unlimited/unconfigured and is not deducted.
- QRIS payment status starts `pending_verification`; cash starts `unpaid`. Admin can mark payment verified after checking the actual payment/receipt.
- Team accounts must be registered in Supabase Auth and mapped to `public.admin_users`. Never expose the Supabase `service_role` key in frontend files.

### Notes
- Order ID remains `DBYYYYMMDD-001` and increments by order creation date in Asia/Jakarta.
- The admin page is a static frontend; authorization is enforced by Supabase Auth + RLS + SECURITY DEFINER functions, not by hiding the page URL.
- The SQL migration does not create login credentials. Owner/staff accounts must be created securely in Supabase Auth first.


## DalBbang v2.2 update
- Cart and checkout form are saved locally and restored after refresh/reopen on the same browser.
- Order history can be archived and restored from the admin dashboard; records remain in Supabase.
- Inactive vouchers can be archived from the admin dashboard; voucher usage history remains intact.
- Run `dalbbang-v2.2-persistence-archive.sql` in Supabase SQL Editor after v2.1.
- Buyer membership is intentionally a separate phase: keep guest checkout available and add optional member sign-in, points ledger, and redemption only after the order/admin workflow is stable.


## DalBbang v2.3 — MoonBbies Membership

This version adds optional customer accounts and Moon Points. Guest checkout remains available.

### Supabase setup
1. Keep the existing v2, v2.1, and v2.2 migrations already installed.
2. Run `dalbbang-v2.3-moonbbies-membership.sql` once in Supabase SQL Editor.
3. Do not rerun older setup migrations over a live database unless a migration specifically instructs you to.
4. In Supabase → Authentication → URL Configuration, set the Site URL to the actual GitHub Pages website URL and add that URL to Redirect URLs. This ensures email confirmation links return to the storefront.
5. In Supabase → Authentication → Providers → Email, decide whether email confirmation is required. If enabled, customers must confirm their email before they can log in.

### Customer experience
- The MoonBbies account is optional. Guest checkout remains unchanged.
- Customers can register/login using email and password from the MoonBbies button in the storefront header.
- Logged-in orders are associated with the authenticated customer. Guest orders remain guest orders.
- The member account shows current Moon Points and recent point history.
- Rule: 1 Moon Point for each complete Rp1,000 of the final cookie total after discount. Shipping is excluded.
- Points are credited only when an admin marks payment as `verified` (QRIS after checking proof, or cash after receiving cash).
- A database trigger and unique ledger constraint prevent the same order from awarding points more than once.
- No redemption/reward feature is enabled in this release.

### Admin
- The admin dashboard has a MoonBbies tab showing registered members and current points balances.
- Existing team login and roles remain unchanged.
- Points and ledger rows are read-only from the browser; balances are updated only by the database payment-verification trigger.

### Important
- A customer must be logged in before submitting checkout for the order to earn points. Guest orders are not retroactively assigned.
- Existing orders are not automatically attached to customer accounts.
- The storefront uses Supabase Auth from the browser with the public publishable key. Never put a `service_role` key in `config.js`.


## DalBbang shared login + Google + WhatsApp registration (v2.3 update)

### One login entry point
- Customers and team members use the Account / Login button on the storefront.
- The same email/password login checks `public.admin_users` after authentication. Active team accounts are redirected to `admin.html`; customers see the MoonBbies account.
- Team login from the footer opens the same storefront login dialog.
- Existing admin accounts and role mappings are retained. Admin users must continue to be created in Supabase Auth and mapped to `public.admin_users`.
- Admin dashboard also accepts the authenticated session established by the storefront. Logging out from the admin dashboard clears the shared browser session.

### Customer registration
- Email/password registration requires display name and WhatsApp number.
- Google OAuth is available for customers. Google users must complete a WhatsApp number before the MoonBbies account screen is shown.
- WhatsApp number is stored on `public.moonbbie_profiles.phone_number`; name and phone are updated through the `ensure_moonbbie_profile` RPC.
- Phone number is required at registration, but customers may still use guest checkout without an account.

### Configure Google OAuth (required before Google button works)
1. In Google Cloud Console, create or select a project and configure the OAuth consent screen.
2. Create an OAuth Client ID for a Web application.
3. Add the Supabase Auth callback URL shown in Supabase → Authentication → Providers → Google to the Google OAuth client's Authorized redirect URIs.
4. In Supabase → Authentication → Providers → Google, enable Google and enter the Client ID and Client Secret from Google Cloud.
5. In Supabase → Authentication → URL Configuration, set Site URL to the exact GitHub Pages URL and add that same storefront URL to Redirect URLs.
6. Save settings and test Google sign-in from the published website.

Google OAuth is intended for MoonBbies customers. Admins should use their existing team email/password credentials through the same storefront login dialog unless the team identity is explicitly configured and mapped in Supabase. A Google account is not automatically granted admin access.


## DalBbang v2.3.2 — Storefront entry to team management
- Navbar now includes a **Management** link beside MoonBbies Login and Cart.
- The link opens `admin.html` on the same GitHub Pages website.
- The dashboard remains protected by Supabase Auth and `public.admin_users`; the link itself does not grant access. Only active owner/staff accounts mapped in `admin_users` can enter.
- Direct URL: `https://YOUR-GITHUB-PAGES-URL/admin.html`.
- Customer accounts and guest checkout remain available; no Google OAuth configuration is required for team login.


## DalBbang v2.3.3 — Order sync, checkout persistence, voucher visibility

### Website update
- Replace the root GitHub Pages files with the contents of this release ZIP.
- Storefront checkout now retains cart, customer fields, fulfillment, payment method, and voucher state through refreshes and app switching.
- After an order is successfully recorded, the same order remains visible in checkout and submission is locked to prevent accidental duplicate orders. Use **Mulai pesanan baru** only when starting a separate order.
- Admin order and voucher loaders include a compatibility fallback when archive metadata columns are missing; the recommended database migration below installs those columns and reasserts admin-only RLS policies.

### Supabase migration
1. Open Supabase → SQL Editor.
2. Run `dalbbang-v2.3.3-order-sync-persistence.sql` once. It is safe to re-run and does not delete existing orders or vouchers.
3. Reload the admin dashboard and sign in again.
4. Open Pesanan and Voucher, then press Refresh.

If the dashboard still shows no orders after this migration, check that the order exists in Table Editor → `public.orders` and that the signed-in team user's UUID exists as an active row in `public.admin_users`. The dashboard intentionally uses admin-only RLS; do not expose order data to the anon role or place a service-role key in the website.


## DalBbang v2.3.4 — MoonBbies email confirmation + WhatsApp profile fix

### Why this patch is needed
- Signup now sends Supabase email confirmation back to the current GitHub Pages project path (`./?member=verified`) instead of the domain root, preventing a project-site 404.
- The signup success notice explicitly tells customers to check Inbox and Spam/Promotions, verify email, then log in.
- Fixes a frontend/database mismatch: the v2.3.3 frontend calls `ensure_moonbbie_profile(text,text)` and reads `phone_number`, while the original membership SQL only created a one-argument RPC and did not add the phone column.

### Apply
1. Run `dalbbang-v2.3.4-moonbbies-registration-fix.sql` in Supabase SQL Editor. It is non-destructive and safe to rerun.
2. In Supabase → Authentication → URL Configuration, set **Site URL** to the exact public storefront URL. For a GitHub Pages project site, include the repository path (for example `https://dalbbangbakery.github.io/dalbbang-cookie-quiz/`, if that is the active repository URL).
3. Add that same exact project URL to **Redirect URLs**. The app sends the confirmation redirect to the current project path with `?member=verified`; ensure the wildcard project path is also allowed if Supabase requires it (e.g. `https://dalbbangbakery.github.io/dalbbang-cookie-quiz/**`).
4. Upload/replace the website files from this ZIP in the GitHub Pages publishing root. Preserve the `assets/` directory.
5. Test with a new email address. Existing accounts that already verified can simply log in; no need to register again.

Note: This frontend patch cannot change Supabase Auth URL Configuration automatically; that setting must be saved in the Supabase dashboard.


## Login MoonBbies — HP atau Email
- Form login sekarang hanya meminta **Nomor HP atau Email** dan **Password**.
- Pendaftaran akun tetap meminta nama, nomor WhatsApp, email, dan password.
- Login nomor HP menggunakan Edge Function Supabase `login-by-phone`, yang mencari nomor di `public.moonbbie_profiles` lalu memverifikasi password lewat Supabase Auth.
- Pastikan Edge Function `login-by-phone` sudah berhasil di-deploy di project yang sama.
- Jika pemanggilan dari website mendapat HTTP 401 sebelum kode function berjalan, buka pengaturan function `login-by-phone` dan nonaktifkan **Verify JWT with legacy secret** agar endpoint login (yang dipanggil sebelum pengguna memiliki session) dapat diakses. Function tetap memvalidasi password di Supabase Auth; jangan menaruh service-role key di file website.
- Setelah update, tes login email dan login nomor HP dengan akun yang sudah ada. Akun lama harus memiliki `phone_number` yang tersimpan di `public.moonbbie_profiles`.
