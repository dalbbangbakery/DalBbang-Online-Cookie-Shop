# DalBbang B2B Partner Portal — Patch v1.0

Patch ini menambahkan akun Business Partner, approval oleh Owner, pricelist wholesale mandiri, pemesanan B2B, dan halaman pengelolaan B2B. Desain landing page B2B yang sudah disetujui tetap dipertahankan.

## Isi patch

### File yang diganti di repository
- `b2b.html`
- `b2b.css`
- `b2b.js`
- `admin.html`

### File baru
- `b2b-admin.html`
- `b2b-admin.css`
- `b2b-admin.js`
- `../migrations/dalbbang-b2b-portal.sql`

## Sebelum memasang

1. Backup repository GitHub dan database Supabase terlebih dahulu.
2. Pastikan file website yang sekarang sudah merupakan versi terbaru yang dikirim dalam ZIP sumber.
3. Jangan mengganti `config.js`, `products.js`, `script.js`, file checkout, atau file membership. Patch ini tidak membutuhkan perubahan pada file tersebut.

## Langkah 1 — Pasang database

1. Login ke Supabase project DalBbang.
2. Buka **SQL Editor**.
3. Pilih **New query**.
4. Buka file `../migrations/dalbbang-b2b-portal.sql` dari ZIP patch ini.
5. Copy seluruh isinya, paste ke SQL Editor, lalu klik **Run**.
6. Pastikan query selesai tanpa error. Bagian paling bawah menampilkan jumlah row pada tiga tabel B2B.

Jalankan SQL ini satu kali saja. Jangan menjalankannya berulang-ulang kecuali sedang melakukan pemulihan database. Migration membuat tabel:
- `b2b_partners` untuk pendaftaran dan status partner.
- `b2b_pricelist` untuk harga wholesale dan minimum order.
- `b2b_orders` untuk pesanan partner.

SQL juga membuat trigger pendaftaran dari Supabase Auth dan RPC server-side untuk membuat pesanan. Fungsi pemesanan menghitung harga ulang dari database dan **tidak memotong stok, tidak membuat tagihan retail, serta tidak menggunakan Moon Points**.

## Langkah 2 — Pasang file website

Di repository GitHub `DalBbang-Online-Cookie-Shop`, upload file patch ke root repository dengan susunan berikut:

- Replace file lama: `b2b.html`, `b2b.css`, `b2b.js`, `admin.html`.
- Add file baru: `b2b-admin.html`, `b2b-admin.css`, `b2b-admin.js`.
- Jangan upload file SQL ke folder website jika tidak diperlukan. SQL cukup dijalankan di Supabase.

Commit ke branch yang dipakai GitHub Pages dan tunggu deployment selesai.

## Langkah 3 — Atur email verification

Pendaftaran partner menggunakan Supabase Auth. Jika **Authentication → Providers → Email → Confirm email** aktif, partner perlu membuka email verifikasi sebelum bisa login. Itu normal. Jangan mematikan email verification hanya untuk mengatasi proses pendaftaran.

Saat akun dibuat, aplikasi B2B otomatis tercatat dengan status `pending`, termasuk ketika email masih menunggu verifikasi.

## Langkah 4 — Owner mengatur pricelist

1. Login ke dashboard admin seperti biasa.
2. Klik link **B2B Management** di header dashboard admin, atau buka `/b2b-admin.html`.
3. Login menggunakan akun **Owner** DalBbang. Akun Staff tidak diberi akses ke halaman ini.
4. Buka tab **Pricelist**.
5. Masukkan harga wholesale yang memang sudah disepakati untuk masing-masing produk.
6. Atur minimum jumlah pembelian per flavor.
7. Centang **Aktif** untuk harga yang ingin ditampilkan.
8. Klik **Simpan Pricelist**.

**Penting:** file sumber yang diterima tidak memuat angka harga wholesale yang telah disepakati. Karena itu, harga B2B sengaja dibiarkan kosong dan tidak mengambil harga retail secara otomatis. Partner hanya melihat produk yang harganya sudah diisi, aktif, dan akun partner-nya sudah Approved.

## Langkah 5 — Alur pendaftaran dan approval

1. Calon partner membuka halaman B2B.
2. Isi formulir pendaftaran, termasuk nama bisnis, contact person, email login, password, WhatsApp, jenis bisnis, kota, dan estimasi volume.
3. Akun Supabase dibuat dan pengajuan otomatis berstatus **Pending**.
4. Owner membuka **B2B Management → Pendaftar**.
5. Periksa data bisnis, lalu klik **Approve** atau **Reject**.
6. Setelah Approved, partner login melalui bagian **Partner Login** di halaman B2B.

Akun Pending, Rejected, atau Suspended tidak dapat melihat pricelist dan tidak dapat membuat pesanan.

## Langkah 6 — Alur pemesanan partner

1. Partner login.
2. Partner melihat harga wholesale dan minimum order yang dipublikasikan.
3. Partner memasukkan kuantitas tiap flavor dan catatan jika diperlukan.
4. Klik **Kirim Pesanan B2B**.
5. Pesanan muncul di halaman B2B Management → Pesanan B2B.
6. Owner memperbarui status pesanan setelah memeriksa detail dan kesepakatan pemenuhan.

Status awal adalah `pending_confirmation`. Patch ini tidak mengasumsikan metode pembayaran, biaya pengiriman, jadwal produksi, atau termin pembayaran karena ketentuan tersebut belum tersedia dalam source yang diterima. Konfirmasi komersial dilakukan oleh admin.

## Checklist pengujian

- [ ] Calon partner bisa mendaftar.
- [ ] Pendaftar muncul di B2B Management dengan status Pending.
- [ ] Partner Pending tidak bisa melihat harga wholesale.
- [ ] Owner bisa Approve dan Reject.
- [ ] Partner Approved bisa login dan melihat pricelist aktif.
- [ ] Produk yang belum diatur harganya tidak tampil di pricelist.
- [ ] Kuantitas di bawah minimum ditolak.
- [ ] Pesanan tercatat di B2B Management dan riwayat partner.
- [ ] Status pesanan bisa diperbarui Owner.
- [ ] Stok retail tidak berubah setelah pesanan B2B dibuat.
- [ ] Checkout retail, QRIS, Moon Points, Moon Shop, dan Backpack tetap berjalan.

## Rollback

Jika ada masalah, restore empat file yang diganti dari backup GitHub. Jangan hapus tabel atau trigger B2B dari database sebelum memeriksa apakah sudah ada pengajuan atau pesanan partner yang perlu dipertahankan. Untuk rollback database, lakukan melalui migration terpisah setelah backup dan review data.
