# DalBbang v3.2.0 Hotfix 1

Perbaikan berdasarkan bug yang ditemukan saat pengujian:

1. Change Password berhasil mengubah password, tetapi pesan `Cannot read properties of null (reading 'reset')` muncul sesudahnya.
   - Form sekarang disimpan ke variabel sebelum proses async.
   - Setelah password berhasil diubah, form di-reset melalui referensi yang aman.

2. Simpan alamat gagal karena Row Level Security menolak insert tanpa `user_id`.
   - Frontend sekarang mengirim `user_id` dari sesi MoonBbie yang sedang login.
   - Policy database tetap membatasi operasi hanya untuk pemilik akun (`user_id = auth.uid()`).
   - Tidak perlu menjalankan SQL migration ulang.

3. Tombol tampil/sembunyikan password.
   - Ditambahkan ke seluruh field password pada form login, daftar, ubah password, dan reset password.

## Instalasi
1. Extract ZIP ini.
2. Di root repository GitHub, replace:
   - `index.html`
   - `script.js`
   - `styles.css`
3. Commit changes dan tunggu GitHub Pages deploy.
4. Refresh browser dengan Ctrl+Shift+R.

Tidak perlu menjalankan SQL lagi untuk hotfix ini.
