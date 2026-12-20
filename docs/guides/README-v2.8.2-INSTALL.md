# DalBbang v2.8.2 — UI & Checkout Refinement

Patch ini dibuat dari repository ZIP yang kamu upload. Tidak ada perubahan SQL, Supabase schema, autentikasi, reward, mailbox, promo, atau Moon Points.

## File yang harus di-replace
Upload keenam file berikut ke ROOT repository GitHub Pages (sejajar dengan index.html), lalu commit:
- index.html
- script.js
- styles.css
- admin.html
- admin.js
- admin.css

Jangan upload folder pembungkus ZIP sebagai subfolder.

## Perubahan
- Tagline hero menjadi `BAKED WITH LOVE FOR BETTER TASTE`.
- Harga cookies dipindahkan dari foto ke baris judul produk.
- Radio QRIS/Cash diperbaiki agar input tidak melebar dan membuat teks terdorong jauh.
- Field jam disembunyikan secara visual saat memilih Pengiriman luar kota (aturan hidden dipaksa di CSS agar tidak tertimpa display label).
- Pesan WhatsApp tidak lagi menyertakan baris jam untuk pengiriman luar kota; label jadwal disesuaikan untuk pengantaran/pengambilan.
- Navigasi bagian dashboard admin diganti menjadi dropdown.

## Tidak perlu SQL
Patch ini hanya mengubah HTML, CSS, dan JavaScript sisi website. Tidak ada migrasi database.

## Pengujian setelah deploy
1. Buka website dan hard refresh (Ctrl+Shift+R).
2. Coba pilih Pengiriman luar kota: field jam harus hilang seluruhnya.
3. Pilih Delivery lokal: label menjadi Jam Pengantaran.
4. Pilih Self pickup: label menjadi Jam Pengambilan.
5. Cek kartu cookies: harga berada di samping nama, bukan menutupi gambar.
6. Cek QRIS dan Cash: radio button berada dekat teks.
7. Buka Management: dropdown Navigasi dashboard harus bisa berpindah Pesanan, Rekapan, Stok, Voucher, MoonBbies, dan Community.
8. Pastikan tagline baru tampil.
