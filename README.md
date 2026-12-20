# DalBbang Online Cookie Shop

Website DalBbang berbasis GitHub Pages. File di root adalah versi website aktif; arsip pengembangan dan migrasi database disimpan terpisah di `docs/`.

## File website aktif

- `index.html`, `styles.css`, `final-responsive.css`, `script.js`, `products.js`, `config.js`
- `admin.html`, `admin.css`, `admin.js`
- `b2b.html`, `b2b.css`, `b2b.js`
- `b2b-admin.html`, `b2b-admin.css`, `b2b-admin.js`
- `community.html`, `community.css`, `community-responsive.css`, `community.js`
- `mailbox.html`, `mailbox.css`, `mailbox.js`, `responsive-nav.js`

Jangan memindahkan file-file ini dari root tanpa memperbarui referensi di HTML.

## Aset website

- `assets/products/` — foto produk.
- `assets/events/` — gambar Event Spotlight.
- `assets/qris-dalbbang.webp` — gambar QRIS.
- `assets/logo-dalbbang.webp`, `assets/logo-tulisan.webp`, `assets/dal.webp`, `assets/bbang.webp` — aset brand aktif.

Untuk menambahkan gambar event, upload file ke `assets/events/`, commit ke GitHub, lalu masukkan URL publik file tersebut pada Management → Event Spotlight.

## Dokumentasi dan arsip

- `docs/migrations/` — seluruh file SQL yang disimpan sebagai referensi migrasi.
- `docs/guides/` — README instalasi, panduan patch, dan catatan teknis.
- `docs/changelogs/` — catatan perubahan versi.
- `docs/archive/legacy-current-snapshot/` — dua file referensi dari folder `current/` lama. SQL di folder ini adalah arsip historis, **jangan dijalankan** tanpa audit.
- `docs/brand-source-assets/` — file PNG master yang tidak dipanggil langsung oleh website.
- `tools/build_v2.py` — helper build lama, bukan file yang dijalankan GitHub Pages.

## Deploy GitHub Pages

1. Backup repository GitHub sebelum mengganti file.
2. Ekstrak ZIP reorganisasi.
3. Upload **isi folder hasil ekstrak** ke root repository `DalBbang-Online-Cookie-Shop`, bukan membuat folder bersarang.
4. Commit perubahan ke branch yang digunakan GitHub Pages.
5. Tunggu deployment selesai, lalu lakukan hard refresh.

Tidak perlu menjalankan file SQL hanya karena memindahkannya ke `docs/migrations/`. Pemindahan ini hanya merapikan arsip, bukan mengubah database.

## Catatan keamanan dan pemeliharaan

- Jangan menghapus `assets/` atau file HTML/CSS/JS aktif.
- Jangan menjalankan ulang semua SQL secara massal. Jalankan migrasi hanya saat ada kebutuhan dan sesuai panduan versi terkait.
- `config.js` hanya boleh berisi URL Supabase dan publishable/anon key. Jangan pernah menaruh `service_role` key di repository publik.
