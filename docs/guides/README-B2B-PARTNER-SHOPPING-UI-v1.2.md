# DalBbang B2B Partner Portal — Partner Shopping UI Patch v1.2

Patch UI lanjutan dari Four-Tier Pricelist v1.1. Tidak ada perubahan database atau SQL. Pricelist empat tier, aturan tier server-side, MOQ, dan alur approval tetap menggunakan instalasi v1.1.

## Perubahan v1.2

- Dashboard partner dibuat lebih lebar pada desktop agar pricelist empat tier tampil utuh tanpa horizontal scrolling.
- Pricelist tetap ditampilkan di bagian atas sebagai referensi harga.
- Pada layar kecil, pricelist berubah menjadi kartu produk dengan label Starter, Plus, Bulk, dan Super Bulk.
- Form order diubah menjadi product cards dengan tombol minus/plus seperti pengalaman retail.
- Setiap klik `+` menambah 5 pcs; setiap klik `−` mengurangi 5 pcs. Jumlah tidak bisa negatif dan dibatasi maksimal 10.000 pcs per varian.
- Tiap kartu menampilkan tier aktif, harga per pcs, dan subtotal varian.
- Estimasi total dan jumlah keseluruhan pcs diperbarui otomatis.
- Tier tetap dihitung per produk: 5–15 Starter, 20–45 Plus, 50–95 Bulk, 100+ Super Bulk.
- Minimum total order 35 pcs dan setiap varian wajib kelipatan 5 pcs. Validasi final dan kalkulasi harga tetap dilakukan oleh Supabase RPC `b2b_place_order`.

## Instalasi

1. Backup repository GitHub terlebih dahulu.
2. Extract ZIP ini.
3. Replace hanya tiga file berikut di root repository:
   - `b2b.html`
   - `b2b.js`
   - `b2b.css`
4. Jangan jalankan SQL migration lagi. Patch ini tidak mengubah database.
5. Commit perubahan dan tunggu GitHub Pages selesai deploy.
6. Hard refresh browser partner (Ctrl+F5 atau clear cache) jika tampilan lama masih muncul.

## Tes setelah deploy

1. Login dengan akun partner berstatus Approved.
2. Desktop: pastikan seluruh kolom Produk, Starter, Plus, Bulk, dan Super Bulk terlihat tanpa horizontal scrolling.
3. Mobile: pastikan setiap produk menampilkan empat tier harga dalam kartu yang mudah dibaca.
4. Klik `+` sekali. Jumlah harus menjadi 5 pcs.
5. Klik `+` tiga kali lagi. Jumlah harus menjadi 20 pcs dan harga otomatis berubah ke Plus.
6. Uji 50 pcs dan 100 pcs untuk memastikan Bulk dan Super Bulk aktif.
7. Klik `−` dan pastikan jumlah turun 5 pcs per klik sampai 0.
8. Pilih beberapa produk dan pastikan tier dihitung sendiri-sendiri per produk, sementara MOQ 35 pcs dihitung dari total semua produk.
9. Kirim satu pesanan uji yang valid. Pastikan total dan tier pada pesanan cocok dengan kalkulasi partner dan stok retail tidak berubah.

## Catatan

Patch ini ditujukan untuk website yang sudah memasang B2B Partner Portal v1.0 dan Four-Tier Pricelist v1.1. Jangan gunakan sebagai pengganti instalasi awal.
