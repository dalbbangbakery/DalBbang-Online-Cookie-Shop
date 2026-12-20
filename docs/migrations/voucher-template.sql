-- TEMPLATE VOUCHER DALBBANG
-- Pilih SATU template, ubah bagian contoh, lalu jalankan di Supabase SQL Editor.
-- Jangan jalankan kedua contoh sekaligus kalau belum diperlukan.

-- 1) TEMPLATE DISKON PERSEN
-- Contoh: kode MOONLOVE20, diskon 20%, kuota 50 kali, berlaku sampai 31 Desember 2027.
-- Ganti kode, persentase, kuota, dan tanggal sesuai kebutuhan.
insert into public.promos
  (code, discount_type, discount_value, max_uses, used_count, min_subtotal, starts_at, expires_at, active)
values
  ('MOONLOVE20', 'percent', 20, 50, 0, 0, now(), '2027-12-31 23:59:59+07', true);

-- 2) TEMPLATE DISKON NOMINAL TETAP
-- Contoh: kode HEMAT5000, potongan Rp5.000, kuota 100 kali.
-- Untuk menggunakan contoh ini, blok 1 di atas harus dihapus/comment terlebih dahulu,
-- lalu jalankan blok ini setelah mengganti detail voucher.
-- insert into public.promos
--   (code, discount_type, discount_value, max_uses, used_count, min_subtotal, starts_at, expires_at, active)
-- values
--   ('HEMAT5000', 'fixed', 5000, 100, 0, 0, now(), '2027-12-31 23:59:59+07', true);
