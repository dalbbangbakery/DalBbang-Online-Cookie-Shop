# DalBbang Online Cookie Shop — Website v2

Website statis untuk GitHub Pages dengan katalog cookies, keranjang mengambang, promo Supabase, tanggal pemesanan, pilihan penerimaan, QRIS, dan upload bukti pembayaran.

## Isi upgrade v2
- Keranjang mengambang di layar HP dan kontrol jumlah `− 1 +` langsung di kartu produk.
- Tanggal pemesanan dapat dipilih untuk hari ini atau tanggal mendatang.
- Pilihan delivery lokal gratis, self pickup, atau pengiriman luar kota.
- Pengiriman luar kota menyediakan tautan cek tarif J&T dan tautan checkout ongkir Shopee. Biaya kirim luar kota dikonfirmasi admin dan dibayar terpisah.
- QRIS resmi DalBbang ditampilkan dari `assets/qris-dalbbang.webp`.
- Customer wajib upload bukti pembayaran. Pesanan disimpan sebagai `pending_verification` sampai admin memeriksa pembayaran.
- Order ID otomatis berformat `DBYYYYMMDD-001`, urutan harian tidak dibatasi kapasitas pesanan.
- Promo tetap divalidasi dan dihitung di Supabase; tidak bisa menggabungkan lebih dari satu kode.

## Pengaturan Supabase
Project URL dan publishable key sudah diisi di `config.js` menggunakan nilai yang diberikan pemilik DalBbang. Publishable key aman dipakai di browser. Jangan pernah memasukkan `service_role` key ke website.

1. Buka Supabase → SQL Editor.
2. Jika database promo belum pernah disiapkan, jalankan seluruh isi `supabase-setup.sql` terlebih dahulu.
3. Jalankan seluruh isi `supabase-v2-upgrade.sql` satu kali untuk menambahkan kolom jadwal, metode penerimaan, status pembayaran, nomor order harian, dan bucket bukti pembayaran.
4. Di Table Editor → `public.promos`, kelola voucher. Tipe diskon `percent` untuk persentase dan `fixed` untuk nominal rupiah. `max_uses` adalah total kuota.
5. Di Supabase Storage, bucket `payment-proofs` dibuat otomatis oleh migration. Bukti pembayaran bersifat private.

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
QRIS yang dipasang adalah gambar poster yang diberikan pemilik. Nominal pembayaran tetap harus dimasukkan pelanggan sesuai total cookies pada halaman checkout. Website tidak membuat QRIS dinamis dan tidak otomatis mengetahui apakah pembayaran berhasil. Admin wajib memeriksa bukti pembayaran di Supabase Storage sebelum mengubah status order menjadi verified.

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
