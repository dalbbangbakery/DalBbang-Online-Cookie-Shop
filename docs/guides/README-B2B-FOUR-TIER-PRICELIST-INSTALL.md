# DalBbang B2B Partner Portal — Four-Tier Pricelist Patch v1.1

Patch ini memperbarui B2B Partner Portal v1.0 menjadi pricelist wholesale empat tier sesuai file master DalBbang. Landing page dan alur registrasi/approval tetap dipertahankan.

## Perubahan

- Admin mengelola empat harga per produk: Starter, Plus, Bulk, Super Bulk.
- Produk diurutkan internal berdasarkan SKU CK001–CK016. SKU hanya tampil di halaman admin; tidak ditampilkan kepada partner.
- Partner melihat tabel empat kolom harga tanpa SKU.
- Harga pesanan dipilih otomatis berdasarkan kuantitas per varian:
  - Starter: 5–15 pcs
  - Plus: 20–45 pcs
  - Bulk: 50–95 pcs
  - Super Bulk: 100+ pcs
- Kuantitas per varian wajib kelipatan 5 pcs.
- Minimum total pesanan adalah 35 pcs.
- Server menghitung ulang harga tier melalui RPC Supabase. Harga dari browser tidak dipercaya.
- Pesanan B2B tidak memotong stok retail.

## Harga master yang dimuat

Harga di-seed dari `DalBbang_Master_HPP_Wholesale_Pricelist_v1.xlsx`, sesuai urutan SKU. Admin dapat mengubah harga setelah migration dijalankan.

| SKU internal | Produk | Starter | Plus | Bulk | Super Bulk |
|---|---|---:|---:|---:|---:|
| CK001 | Original Cookie | Rp15.000 | Rp14.000 | Rp13.000 | Rp12.000 |
| CK002 | KleponMoon | Rp13.000 | Rp12.000 | Rp11.000 | Rp10.000 |
| CK003 | LeMoonie Puff | Rp13.000 | Rp12.000 | Rp11.000 | Rp10.000 |
| CK004 | VelviMoon Crush | Rp19.000 | Rp18.000 | Rp17.000 | Rp16.000 |
| CK005 | Matchijeuu | Rp18.000 | Rp17.000 | Rp16.000 | Rp15.000 |
| CK006 | Cookie Moonster | Rp15.000 | Rp14.000 | Rp13.000 | Rp12.000 |
| CK007 | Milky Moon | Rp16.000 | Rp15.000 | Rp14.000 | Rp13.000 |
| CK008 | S'Mores Moon | Rp15.000 | Rp14.000 | Rp13.000 | Rp12.000 |
| CK009 | Moonlight Noir | Rp18.000 | Rp17.000 | Rp16.000 | Rp15.000 |
| CK010 | Midnight Berry | Rp16.000 | Rp15.000 | Rp14.000 | Rp13.000 |
| CK011 | Moonlit Earl | Rp15.000 | Rp14.000 | Rp13.000 | Rp12.000 |
| CK012 | Cavana Krakana | Rp16.000 | Rp15.000 | Rp14.000 | Rp13.000 |
| CK013 | Nutterly Crunch | Rp17.000 | Rp16.000 | Rp15.000 | Rp14.000 |
| CK014 | Berry Harvest | Rp18.000 | Rp17.000 | Rp16.000 | Rp15.000 |
| CK015 | Tiramicoo's | Rp17.000 | Rp16.000 | Rp15.000 | Rp14.000 |
| CK016 | Lilac Halaya | Rp15.000 | Rp14.000 | Rp13.000 | Rp12.000 |

## Instalasi untuk website yang sudah memakai B2B Portal v1.0

1. Backup repository GitHub dan database Supabase terlebih dahulu.
2. Buka Supabase Dashboard → SQL Editor.
3. Jalankan file `../migrations/dalbbang-b2b-tier-pricelist-migration.sql` satu kali.
4. Pastikan query verifikasi paling bawah menampilkan 16 produk CK001 sampai CK016.
5. Upload dan replace file berikut di root repository GitHub:
   - `b2b.js`
   - `b2b.css`
   - `b2b-admin.js`
   - `b2b-admin.css`
   - `b2b.html`
   - `b2b-admin.html`
6. Jangan mengganti `config.js`, `products.js`, `script.js`, `admin.html`, `b2b.html`, atau file checkout untuk patch ini.
7. Commit perubahan dan tunggu GitHub Pages selesai deploy.

## Tes setelah deploy

1. Login ke `/b2b-admin.html` sebagai Owner.
2. Buka tab Kelola Pricelist. Pastikan 16 produk urut CK001–CK016 dan empat input harga terisi.
3. Simpan pricelist, lalu login menggunakan akun partner berstatus Approved.
4. Pastikan tabel partner menampilkan empat tier dan tidak menampilkan SKU.
5. Uji jumlah satu varian 5, 20, 50, dan 100 pcs. Harga per pcs harus berubah ke Starter, Plus, Bulk, dan Super Bulk.
6. Uji jumlah bukan kelipatan 5 dan total pesanan di bawah 35 pcs. Sistem harus menolak pesanan.
7. Buat pesanan valid dan pastikan tier serta harga per item tersimpan di pesanan admin.
8. Pastikan stok retail tidak berubah.

## Catatan

Patch ini mengasumsikan B2B Partner Portal v1.0 dan tabel `b2b_pricelist` sudah terpasang. Jangan menjalankan ulang SQL instalasi awal v1.0 untuk website yang sudah live; gunakan migration v1.1 di atas. Harga dan validasi tier dijalankan server-side oleh Supabase RPC.
