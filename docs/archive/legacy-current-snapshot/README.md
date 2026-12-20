# DalBbang Online Cookie Shop — Website v2

Website statis untuk GitHub Pages dengan katalog cookies, keranjang mengambang, promo Supabase, tanggal pemesanan, pilihan penerimaan, QRIS, dan konfirmasi pembayaran melalui WhatsApp.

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
2. Jika database promo belum pernah disiapkan, jalankan seluruh isi `../migrations/supabase-setup.sql` terlebih dahulu.
3. Jalankan seluruh isi `../migrations/supabase-v2-upgrade.sql` satu kali untuk menambahkan kolom jadwal, metode penerimaan, status pembayaran, dan nomor order harian.
4. Jika sebelumnya sudah menjalankan SQL v2 yang lama, jalankan `../migrations/supabase-v2-whatsapp-checkout.sql` satu kali agar bukti pembayaran tidak lagi diwajibkan di Supabase Storage.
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

Untuk template yang lebih gampang diedit, buka `../migrations/voucher-template.sql`. Pilih template persen atau nominal tetap, ubah kode/nilai/kuota/tanggal, lalu jalankan satu blok SQL saja.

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
- Jika sebelumnya sudah menjalankan SQL v2 lama, jalankan `../migrations/supabase-v2-whatsapp-checkout.sql` di Supabase SQL Editor sebelum menggunakan checkout versi ini.


## Perbaikan error `order_daily_sequences` (jika muncul)
Jika checkout menampilkan `relation "public.order_daily_sequences" does not exist`, buka Supabase → SQL Editor dan jalankan seluruh isi file `../migrations/supabase-v2-order-sequence-fix.sql`. File ini membuat tabel penghitung nomor order harian dengan aman dan dapat dijalankan ulang. Setelah muncul `Success`, refresh website dan coba checkout lagi. Tidak perlu mengubah bucket Storage atau mengaktifkan upload bukti ke website; bukti pembayaran tetap dilampirkan manual di chat WhatsApp.


## DalBbang v2.1 — Admin, inventory, QRIS/Cash

This ZIP adds `admin.html` (team dashboard), `admin.js`, `admin.css`, and `../migrations/dalbbang-v2.1-admin-inventory-payment.sql`.

### Before deploying
1. In Supabase SQL Editor, run `../migrations/dalbbang-v2.1-admin-inventory-payment.sql` after the existing v2 migrations. It is designed to preserve existing orders and products.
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

This ZIP adds `admin.html` (team dashboard), `admin.js`, `admin.css`, and `../migrations/dalbbang-v2.1-admin-inventory-payment.sql`.

### Before deploying
1. In Supabase SQL Editor, run `../migrations/dalbbang-v2.1-admin-inventory-payment.sql` after the existing v2 migrations. It is designed to preserve existing orders and products.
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

## DalBbang Seasonal Collection (Frosty Choco)
- Seasonal products appear in a dedicated Seasonal Collection section, separate from Our Cookies.
- Frosty Choco is available 1–31 December 2026 at Rp20.000 (normal price Rp25.000), with a LIMITED · DECEMBER 2026 label.
- Seasonal products are excluded from voucher discount calculations. Their prices still count toward a voucher's minimum subtotal.
- **Required database update:** run `../migrations/seasonal-collection-migration.sql` in Supabase SQL Editor before deploying this website version. This updates the server-side order RPC so the exclusion is enforced at checkout, not only in the browser.
- Set Frosty Choco stock in the existing Supabase product inventory/admin workflow. The product is active after the migration; set its stock to the available quantity in the admin dashboard.
