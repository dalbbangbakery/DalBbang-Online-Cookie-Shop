# DalBbang B2B Checkout & Payment Instructions Patch v1.3

Patch ini melanjutkan Partner Shopping UI v1.2. Tujuan utamanya memperbaiki error reset form setelah RPC order berhasil dan menampilkan instruksi transfer resmi kepada partner.

## Perbaikan

- Memperbaiki error `Cannot read properties of null (reading 'reset')`. Form ditangkap sebelum proses asynchronous dan di-reset melalui referensi form yang stabil.
- Setelah RPC `b2b_place_order` berhasil, UI menampilkan detail pembayaran tanpa menganggap order gagal jika refresh riwayat mengalami masalah.
- Partner melihat dua rekening pembayaran resmi DalBbang:
  - SeaBank: `901110494572`
  - blu by BCA Digital: `000124844392`
  - Atas nama: `M. Rafli Alamsyah Ratu`
- Menampilkan jumlah transfer, kode pesanan, instruksi kirim bukti transfer melalui WhatsApp, dan peringatan bahwa pembayaran hanya ke dua rekening tersebut.
- Instruksi pembayaran juga muncul pada riwayat order yang masih berstatus `pending_confirmation`.
- Tombol WhatsApp menggunakan `DALBBANG_CONFIG.whatsappNumber` yang sudah ada. Jika konfigurasi nomor WhatsApp belum tersedia, halaman menampilkan instruksi manual tanpa membuat nomor/link palsu.
- Memperbaiki tampilan rincian item pada dashboard admin agar setiap produk tampil pada baris baru, bukan karakter literal `\\n`.

## Instalasi

1. Backup repository GitHub terlebih dahulu.
2. Extract ZIP ini.
3. Replace file berikut di root repository:
   - `b2b.js`
   - `b2b.css`
   - `b2b-admin.js`
4. Jangan jalankan SQL migration. Patch ini tidak mengubah skema database maupun fungsi RPC.
5. Commit dan push ke GitHub, lalu tunggu GitHub Pages selesai deploy.
6. Hard refresh browser.

`b2b.html`, `b2b-admin.html`, dan `b2b-admin.css` tidak perlu diganti.

## Pengujian setelah deploy

1. Login sebagai partner Approved.
2. Buat pesanan valid minimal 35 pcs.
3. Pastikan pesanan masuk ke dashboard admin.
4. Pastikan tidak ada lagi error `.reset`.
5. Pastikan partner langsung melihat jumlah tagihan, kedua rekening, nama pemilik rekening, dan instruksi WhatsApp.
6. Pastikan order berstatus `pending_confirmation` tetap menampilkan instruksi pembayaran di riwayat.
7. Buka dashboard admin dan pastikan daftar item terpisah per baris.
8. Klik tombol WhatsApp dan pastikan nomor tujuan sesuai konfigurasi `DALBBANG_CONFIG.whatsappNumber`.

## Catatan

- Status database tidak diubah. `pending_confirmation` ditampilkan kepada partner sebagai **Menunggu Pembayaran**.
- Admin tetap memverifikasi pembayaran secara manual dan mengubah status pesanan sesuai proses operasional.
- Patch ini tidak memotong stok dan tidak menambahkan mekanisme upload bukti transfer ke website.
- Sebelum production, pastikan `DALBBANG_CONFIG.whatsappNumber` berisi nomor WhatsApp resmi DalBbang dalam format internasional tanpa tanda `+`, spasi, atau tanda baca.
