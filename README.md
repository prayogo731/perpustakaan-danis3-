# PERPUSTAKAAN DIGITAL

HTML5 + CSS3 + JavaScript Vanilla, backend Supabase (Auth, PostgreSQL, Storage).

## 1. Membuat project Supabase
1. Buka https://supabase.com, daftar/login.
2. Klik **New project**, isi nama, database password, dan region (Singapore paling dekat).
3. Tunggu sampai project selesai dibuat.

## 2. Menjalankan SQL
1. Di dashboard buka **SQL Editor** > **New query**.
2. Salin SELURUH isi `database/supabase.sql`, tempel, klik **Run**.
3. Di **Table Editor** harus muncul: profiles, categories, books, loans, app_settings.
   Di **Storage** harus muncul bucket `covers`.

## 3. Pengaturan Authentication (penting)
Buka **Authentication > Sign In / Providers > Email** dan matikan **Confirm email**, lalu simpan.
Email bawaan Supabase hanya mengirim ke alamat anggota tim project dan sangat dibatasi, sehingga
pendaftar lain tidak akan menerima email konfirmasi. Ini cocok untuk tugas/latihan. Untuk dipakai
umum, pasang SMTP sendiri lalu nyalakan lagi, dan isi **Authentication > URL Configuration > Site URL**.

## 4. Mengambil Project URL dan Publishable Key
- **Project URL**: tombol **Connect** di bagian atas dashboard (bentuknya `https://xxxx.supabase.co`).
- **Publishable key**: **Project Settings > API Keys** (diawali `sb_publishable_`). Anon key lama juga bisa.
- Jangan pernah memakai **secret** atau **service_role** key.

## 5. Memasukkan konfigurasi
Buka `js/supabase.js` dan ganti dua baris ini:

```js
const SUPABASE_URL = 'https://xxxx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_xxxxxxxx';
```

## 6. Membuat admin pertama (aman)
1. Jalankan website (langkah 7), klik **Registrasi**, daftar dengan email Anda sendiri.
2. Di **SQL Editor** jalankan (ganti emailnya):

```sql
update public.profiles set role = 'admin' where email = 'email-anda@contoh.com';
```

3. Muat ulang halaman website. Anda akan masuk ke dashboard admin.

Role tidak dapat diubah dari website, hanya dari dashboard Supabase.

## 7. Menjalankan dengan VS Code Live Server
1. Buka folder `perpustakaan` di VS Code (**File > Open Folder**).
2. Pasang ekstensi **Live Server** (Ritwick Dey).
3. Klik kanan `index.html` > **Open with Live Server**.

Jangan membuka file dengan klik ganda (`file://`). Internet diperlukan (Supabase, library, ikon).
Membuka dari HP: pastikan satu Wi-Fi, lalu buka `http://IP-LAPTOP:5500`. Lewat alamat seperti ini
(bukan https) unggah cover tidak berfungsi karena browser membatasi `crypto.randomUUID`;
lakukan unggah dari laptop atau hosting https.

## Alur peminjaman
| Langkah | Oleh | Status | Stok |
|---|---|---|---|
| Ajukan | Anggota | Menunggu persetujuan | tetap |
| Setujui | Admin | Disetujui | -1 |
| Serahkan buku | Admin | Sedang dipinjam (tanggal pinjam & jatuh tempo dicatat) | tetap |
| Kembalikan | Admin | Dikembalikan (keterlambatan dihitung) | +1 |
| Tolak / Batalkan | Admin | Ditolak | +1 bila sudah disetujui |

- "Stok" adalah eksemplar yang **tersedia**, bukan total yang dimiliki.
- Lama pinjam (awal 7 hari) dan batas pinjaman aktif (awal 3) diatur di **Pengaturan**.
- Satu peminjaman berisi satu buku, sehingga tabel `loan_items` tidak dipakai.
- Buku atau anggota yang punya riwayat peminjaman tidak bisa dihapus. Anggota bisa dinonaktifkan.
- Email anggota tidak dapat diubah dari website (dikelola Supabase Auth).

## Daftar uji sebelum dipakai
- [ ] SQL berjalan tanpa error.
- [ ] Registrasi, login, muat ulang halaman (tetap login), logout.
- [ ] Admin: tambah buku dengan cover, edit, hapus, cari.
- [ ] Anggota: ajukan pinjaman; membuka `pages/members.html` harus dialihkan ke dashboard anggota.
- [ ] Admin: setujui (stok -1), serahkan, kembalikan (stok +1), tolak.
- [ ] Admin: ubah, nonaktifkan, aktifkan, hapus anggota; unduh CSV laporan.
- [ ] Buka di HP atau mode perangkat di DevTools.
