# DalBbang Final Responsive UI/UX QA Patch v1.0

Patch ini dibuat dari ZIP source terbaru yang dikirim untuk final cross-device UI pass.
Patch bersifat additive: tidak mengubah alur bisnis, Supabase RPC, skema database,
harga, stok, Moon Points, reward, gift, atau status pesanan.

## Isi patch

Replace 6 file HTML di root repository dan tambahkan 1 file CSS:
- `index.html`
- `admin.html`
- `b2b.html`
- `b2b-admin.html`
- `community.html`
- `mailbox.html`
- `final-responsive.css` (file baru)

File HTML hanya mendapat satu stylesheet tambahan setelah stylesheet halaman yang sudah ada.
Jangan menghapus CSS atau JavaScript lama. Semua file aset tetap memakai folder `assets/`.

## Apa yang diperhalus

- Responsif lintas lebar layar untuk desktop, laptop, tablet portrait/landscape, Android, dan iOS.
- Mencegah overflow horizontal yang tidak disengaja.
- Menjaga flex/grid children agar tidak memaksa layout melebar.
- Form controls menggunakan ukuran teks 16px di mobile untuk menghindari auto-zoom iOS.
- Area interaksi minimum 44px untuk tombol dan kontrol utama.
- Safe-area iOS untuk konten bawah layar dan panel.
- Pembungkus teks panjang untuk kode order, email, nomor rekening, dan pesan.
- Focus-visible untuk navigasi keyboard.
- Reduced-motion preference.
- Penyesuaian layout tablet untuk summary, inventory, gift, dan form.

## Pemeriksaan statis pada source ZIP

- 12 file JavaScript berhasil melewati `node --check`.
- 7 stylesheet berhasil diparse tanpa syntax error CSS.
- 6 halaman utama memiliki viewport meta.
- Tidak ditemukan duplicate HTML IDs pada 6 halaman utama.
- Tidak ditemukan referensi lokal CSS/JS/gambar yang hilang dari 6 halaman utama.
- Tidak ditemukan anchor hash statis yang rusak selain `#profile`, yang merupakan route dinamis My Profile.
- Tidak ada SQL migration pada patch ini.

## Batas pemeriksaan

Ini adalah static QA, bukan bukti bahwa seluruh integrasi live sudah lolos. Browser automation tidak tersedia pada lingkungan build ini, dan ZIP tidak menyertakan kredensial sesi untuk menguji Supabase live. Karena itu:
- Tidak ada klaim bahwa transaksi, QRIS, login, upload, atau RLS sudah diuji live.
- Tidak ada perubahan pada JavaScript atau database.
- Lakukan smoke test setelah deploy menggunakan akun testing.

## Instalasi

1. Backup repository dan catat commit terakhir agar mudah rollback.
2. Extract ZIP.
3. Upload 6 file HTML untuk replace file root yang sama.
4. Upload `final-responsive.css` sebagai file baru di root repository.
5. Commit dan push ke branch GitHub Pages.
6. Tunggu deploy selesai.
7. Hard refresh browser atau buka private/incognito tab untuk menghindari cache.

## Smoke test manual

### Android / iOS
- Home: menu buka/tutup, hero, katalog, pencarian, filter, product card.
- Cart: drawer/panel, ubah quantity, checkout, keyboard tidak menutupi tombol.
- Checkout: QRIS dan Cash, validasi, ringkasan order.
- Login dan profile: login/logout, tab profile, inbox, safe-area bawah.
- Moon Shop: lihat reward dan lakukan redemption akun testing.
- My Backpack: reward tampil dan tombol Use Reward.
- Community: form, upload gambar, feed, tombol.
- B2B: pricelist empat tier, stepper kelipatan 5, MOQ, pembayaran dan WhatsApp.
- Admin: login, navigasi panel, tabel, form harga, order dan status.

### Tablet
- Uji portrait dan landscape.
- Pastikan grid tidak terlalu rapat dan tidak ada elemen terpotong.
- Uji drawer, modal, tabel, dan form.

### PC / laptop
- Uji resolusi 1280x720, 1366x768, 1440x900, dan 1920x1080.
- Pastikan seluruh navigasi dapat diakses, tabel tidak menimpa panel, dan tidak ada horizontal page scroll.

## Rollback

Restore 6 file HTML dari commit/backup sebelumnya dan hapus `final-responsive.css`.
Tidak ada perubahan database yang perlu di-rollback.
