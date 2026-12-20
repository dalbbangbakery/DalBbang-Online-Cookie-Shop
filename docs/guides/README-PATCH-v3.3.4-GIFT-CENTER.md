# DalBbang MoonBbies Gift Center — Patch v3.3.4

## Apa yang ditambahkan
- Modul **MoonBbies Gift Center** pada dashboard admin.
- Pencarian penerima berdasarkan nama, WhatsApp, atau Member ID.
- Pilihan produk aktif dari katalog dan jumlah 1–20.
- Alasan gift: Wrong Order, Late Delivery, Customer Appreciation, Birthday, Special Reward, Other.
- Catatan opsional untuk penerima.
- Konfirmasi sebelum pengiriman dan riwayat gift di dashboard.
- Notifikasi `Gift from DalBbang` di Mailbox MoonBbie.
- Gift bernilai Rp0, tidak memotong Moon Points, dan tidak membuat order/tagihan.
- Stok produk yang dilacak (kolom `products.stock` tidak NULL) dikurangi secara atomik.
- Pengamanan Owner-only di frontend dan database RPC.
- Request UUID untuk mencegah pengurangan stok dua kali ketika request yang sama dicoba ulang.

## File patch
Salin file-file di dalam folder patch ke root repository yang sama:
- `admin.html`
- `admin.js`
- `admin.css`
- `mailbox.html`
- `mailbox.js`
- `../migrations/dalbbang-moonbbie-gift-center.sql`

Jangan menghapus file lain dari repository.

## Urutan pemasangan
1. **Backup dulu** repository dan database Supabase. Simpan ZIP project saat ini.
2. Buka Supabase Dashboard → SQL Editor.
3. Jalankan seluruh isi `../migrations/dalbbang-moonbbie-gift-center.sql` satu kali. SQL ini menambahkan tabel gift dan RPC baru; tidak mengubah tabel orders, Moon Points, atau checkout.
4. Di GitHub repository, upload/replace enam file patch di atas ke root repository. Pertahankan folder `assets` dan semua file lain.
5. Commit perubahan ke branch yang dipakai GitHub Pages dan tunggu deployment selesai.
6. Buka dashboard admin, login sebagai **Owner**, lalu pilih Management → **MoonBbies Gift Center**.
7. Tes dulu dengan akun testing **Stephanooo** dan gift `VelviMoon Crush × 1`, alasan `Apology / Wrong Order`.
8. Pastikan riwayat gift muncul di dashboard, notifikasi masuk ke Mailbox Stephanooo, saldo Moon Points tidak berubah, dan stok berkurang satu jika stok produk dilacak.

## Catatan penting
- Modul pengiriman hanya terlihat dan dapat digunakan oleh akun ber-role `owner`. Staff tidak dapat mengirim gift, termasuk jika mencoba memanggil RPC secara langsung.
- Jika `products.stock` bernilai NULL, sistem menganggap produk tersebut tidak memakai pelacakan stok. Tidak ada pengurangan stok untuk produk tersebut.
- Pengiriman gift tidak otomatis membuat pesanan, pembayaran, atau pengiriman kurir. Ini adalah pencatatan kompensasi/gift internal.
- Gift yang sudah terkirim tidak memiliki tombol hapus atau pembatalan agar jejak kompensasi tetap utuh.
- Patch ini belum dijalankan terhadap database live. Jalankan SQL dan tes di akun testing sebelum dipakai untuk MoonBbies sungguhan.

## Rollback
- Pulihkan lima file frontend (`admin.html`, `admin.js`, `admin.css`, `mailbox.html`, `mailbox.js`) dari backup/commit sebelumnya.
- Tabel `moonbbie_gifts` dan fungsi RPC boleh dibiarkan karena tidak mengubah alur lama. Jangan drop tabel jika sudah ada gift yang tercatat.
