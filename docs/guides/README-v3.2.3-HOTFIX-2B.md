# DalBbang v3.2.3 Hotfix 2B — My Backpack & Persistent Rewards

## Fitur
- Free Cookie redemption sekarang 150 Moon Points.
- MoonBbie memilih cookie saat redemption melalui dropdown katalog aktif.
- Admin menerima redemption dan dapat Approve atau Reject.
- Setelah Approve, reward berstatus `approved` (ditampilkan sebagai **Ready to Use**) dan tersimpan di Account → My Backpack.
- Reward tetap tersimpan setelah refresh, logout, dan login kembali karena entitlement berada di Supabase.
- Tombol Use Reward menambahkan satu cookie pilihan ke cart dan menandai reward untuk checkout.
- Saat checkout, satu unit cookie pilihan menjadi gratis. Jika jumlah cookie lebih dari satu, unit lainnya tetap berbayar.
- Penggunaan reward, update total order, dan perubahan status reward menjadi `used` berlangsung dalam satu transaksi database.
- Reward tidak dapat digabung dengan promo code.
- Reject mengembalikan jumlah Moon Points yang benar-benar dipotong, satu kali saja.
- My Backpack menampilkan reward Ready to Use dan Used; riwayat redemption tetap ditampilkan di Home → Moon Shop.

## Instalasi (urutan wajib)
1. Pastikan Hotfix 2 SQL sudah berhasil dijalankan sebelumnya.
2. Buka Supabase → SQL Editor → New Query.
3. Buka `../migrations/dalbbang-v3.2.3-hotfix2b-backpack-rewards.sql`, copy seluruh isi, lalu Run satu kali.
4. Setelah SQL sukses, extract ZIP dan replace isi repository GitHub branch `main` dengan isi folder `DalBbang-Online-Cookie-Shop-main`.
5. Commit dan push. Tunggu GitHub Pages selesai deploy.
6. Buka website dan lakukan hard refresh (`Ctrl + Shift + R`).

## Penting
- Jangan menjalankan ulang SQL Hotfix 2B jika sudah sukses.
- Jangan menjalankan ulang SQL Hotfix 2. Hotfix 2B adalah migration tambahan.
- ZIP ini membawa Wishlist, Reviews, dan Moon Shop UI dari Hotfix 2A beserta perubahan Backpack.
- Redemption lama yang dibuat sebelum Hotfix 2B tetap tersimpan sebagai riwayat. Hanya redemption baru yang memiliki selected product dapat dipakai sebagai Backpack item.
- Reward digunakan saat order berhasil tercatat di database, bukan saat WhatsApp dibuka. Jika database menolak checkout, reward tetap Ready to Use.
- Reward tidak dapat digabung dengan promo code. Hapus promo terlebih dahulu sebelum menggunakan reward.

## Acceptance test
1. Login MoonBbie dengan saldo minimal 150 MP.
2. Home → Moon Shop: pilih cookie yang aktif dan tersedia.
3. Redeem; pastikan saldo berkurang tepat 150 MP dan status Pending.
4. Admin → Moon Shop Redemptions: periksa nama cookie pilihan.
5. Approve; periksa My Mailbox dan Account → My Backpack.
6. Refresh halaman dan logout/login kembali; reward harus tetap Ready to Use.
7. Klik Use Reward; cookie pilihan masuk ke cart dan reward note terlihat di checkout.
8. Checkout: satu unit cookie pilihan gratis; total dikurangi harga satu cookie.
9. Pastikan order tersimpan, reward berubah menjadi Used, dan order code tercatat pada riwayat.
10. Coba gunakan reward yang sama lagi; sistem harus menolak.
11. Buat redemption kedua lalu Reject; saldo harus kembali tepat 150 MP dan tidak bisa direfund dua kali.
12. Uji dengan promo code aktif; reward dan promo tidak boleh dipakai bersamaan.
13. Uji Android dan PC.

## Pemeriksaan build
- `node --check script.js`
- `node --check admin.js`
- Live Supabase checkout and RLS testing masih perlu dilakukan setelah deployment.
