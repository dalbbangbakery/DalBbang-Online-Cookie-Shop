# DalBbang v3.1.0-A — Inventory Foundation

Paket ini mengembangkan inventaris cookies siap jual di repository DalBbang.
Migration bersifat additive: tidak menghapus produk, pesanan, atau mengosongkan stok lama.

## Isi perubahan
- `products.low_stock_threshold`: batas minimum per produk (default 5).
- `inventory_movements`: riwayat stok masuk, stok keluar, penyesuaian, dan pengurangan dari pesanan.
- RPC `admin_record_inventory_movement`: perubahan stok manual secara atomik.
- RPC `admin_set_product_low_stock_threshold`: pengaturan batas minimum per produk.
- Trigger stok: mencatat setiap perubahan `products.stock`.
- `admin_confirm_order`: tetap mengurangi stok hanya sekali saat pesanan dikonfirmasi, sekaligus mencatat pergerakannya.
- Halaman Inventory admin: ringkasan stok, Stock In, Stock Out, Adjustment, batas minimum, dan riwayat terbaru.
- Permission tetap memakai `inventory.view` dan `inventory.update` yang sudah ada.

## Prasyarat
- DalBbang v3.0.1 sudah berjalan.
- Fondasi Permission v2.9.1 sudah terpasang di Supabase, termasuk RPC `has_dalbbang_permission(text)`, `is_dalbbang_admin()`, dan `is_dalbbang_owner()`.
- Backup database sebelum migration.

## Instalasi

### 1. Backup database
Buka Supabase Dashboard → pilih project DalBbang → Database → Backups. Pastikan ada backup terbaru sebelum melanjutkan.

### 2. Jalankan SQL migration
1. Buka Supabase Dashboard → SQL Editor.
2. Klik New query.
3. Buka `../migrations/dalbbang-v3.1.0-A-inventory-foundation.sql` dari paket ini.
4. Copy seluruh isi file dan paste ke SQL Editor.
5. Klik Run.
6. Pastikan muncul pesan berhasil tanpa error.

Migration aman dijalankan ulang dan tidak mengubah jumlah stok produk yang sudah ada. Produk dengan `stock = NULL` tetap belum dibatasi sampai Owner/Staff melakukan Stock In atau Adjustment.

### 3. Update file website di GitHub
Di repository GitHub DalBbang, replace file root berikut:
- `admin.html`
- `admin.js`
- `admin.css`

Untuk setiap file: buka file di GitHub → Edit (ikon pensil) → ganti seluruh isi dengan file dari paket ini → Commit changes.

Jangan mengunggah folder `current/` sebagai pengganti file root. Website utama menggunakan file root.

### 4. Permission Staff
- `inventory.view`: melihat halaman inventaris dan riwayat.
- `inventory.update`: Stock In, Stock Out, Adjustment, dan mengubah batas minimum.
Owner tetap memiliki akses penuh.
Permission ini diatur satu per satu melalui Staff & Permissions.

### 5. Tes setelah deploy
1. Login sebagai Owner.
2. Buka Management → Stok cookies.
3. Atur batas minimum untuk satu produk, misalnya 5.
4. Tambahkan Stock In dengan alasan `Tes produksi`.
5. Refresh halaman. Pastikan stok dan riwayat tetap muncul.
6. Coba Stock Out dengan jumlah kecil dan alasan `Tes pengurangan`.
7. Coba Adjustment dengan angka negatif yang masih dalam batas stok.
8. Pastikan stok tidak bisa dibuat negatif.
9. Konfirmasi satu pesanan tes dan pastikan riwayat menampilkan jenis `Pesanan`.
10. Login sebagai Staff tanpa `inventory.update`; pastikan kontrol perubahan stok tidak muncul. Beri izin tersebut lalu pastikan kontrol muncul.

## Catatan perilaku
- Stock In dan Stock Out menerima jumlah positif.
- Adjustment menerima angka positif atau negatif sebagai selisih.
- Alasan wajib diisi.
- Stok NULL diperlakukan sebagai 0 saat pergerakan stok pertama dilakukan.
- Sistem tidak mengizinkan stok negatif.
- Riwayat otomatis mencatat perubahan stok dari konfirmasi pesanan.
- Status Sold Out dan alert stok rendah ditampilkan dari nilai stok dan batas minimum.
- Tidak ada aggregator, API eksternal, atau layanan berbayar.

## Rollback
Jangan menghapus tabel/kolom secara manual setelah migration berjalan. Jika ada masalah, hentikan deploy frontend dan pulihkan backup database atau minta pemeriksaan migration terlebih dahulu. Penghapusan objek database secara langsung dapat menghilangkan riwayat inventaris.
