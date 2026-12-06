# DalBbang v2.5.0 — Rekapan Bulanan Admin

## Isi update
- Tab baru **Rekapan** di dashboard admin.
- Filter periode berdasarkan bulan.
- Ringkasan jumlah pesanan, omzet pembayaran terverifikasi, jumlah pembayaran terverifikasi, rata-rata transaksi, pembayaran tertunda, dan pesanan ditolak.
- Produk terlaris berdasarkan kuantitas item dari pesanan dengan pembayaran terverifikasi.
- Breakdown pickup, delivery lokal, dan luar kota.
- Tren omzet harian.
- Export detail pesanan bulanan ke CSV.

## Definisi angka
- Omzet hanya menjumlahkan `orders.total` untuk baris dengan `payment_status = 'verified'`.
- Jumlah pesanan menghitung semua order yang dibuat pada bulan terpilih, termasuk order yang diarsipkan.
- Bulan laporan ditentukan dari `created_at` dalam zona waktu Asia/Jakarta.
- Produk terlaris dan metode penerimaan hanya memakai pesanan dengan pembayaran terverifikasi.

## Cara update GitHub Pages
Upload/replace hanya tiga file di root repository:
1. `admin.html`
2. `admin.js`
3. `admin.css`

Tidak perlu mengubah `index.html`, `script.js`, atau menjalankan SQL baru untuk fitur rekapan ini.
Setelah commit, buka dashboard admin lalu refresh paksa (Ctrl+Shift+R).

## Catatan
ZIP ini menggunakan source DalBbang v2.4.3 Checkout Persistence Fix sebagai basis dan mempertahankan file website lainnya. Patch Supabase v2.4.4 sebelumnya tidak diubah oleh fitur rekapan.
