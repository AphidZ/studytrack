# StudyTrack — Tugas 11, Nomor 2

StudyTrack adalah aplikasi untuk mengelola tugas kuliah dan jadwal belajar. Frontend mengikuti wireframe StudyTrack pada lembar tugas, dengan latar putih hangat, tombol merah bata, dan navigasi Ringkasan, Tugas, Mata kuliah & kategori, serta Jadwal belajar.

## Menjalankan aplikasi

Butuh Node.js 22 atau lebih baru. Proyek ini tidak memerlukan instalasi dependensi.

```sh
npm start
```

Buka [http://localhost:3000](http://localhost:3000), pilih **Daftar**, lalu buat akun lokal. Tambahkan satu mata kuliah, buat tugas untuk mata kuliah itu, kemudian pilih **Jadwalkan belajar** dari form Edit tugas. Ringkasan menghitung progres tugas dan menampilkan tenggat terdekat serta sesi hari ini.

## Struktur dan komunikasi HTTP

- `frontend/` berisi HTML, CSS, dan JavaScript. Browser mengakses API lewat `fetch`.
- `backend/server.js` menyajikan frontend dan REST API JSON pada origin yang sama.
- `backend/store.js` menyimpan akun, mata kuliah, tugas, dan sesi belajar ke `data/studytrack.json`. Folder data dibuat saat aplikasi dimulai, lalu berkas data ditulis saat perubahan pertama. Jalankan satu proses server per berkas data. Login ulang diperlukan setelah proses server dimulai ulang.

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| POST | `/api/register`, `/api/login`, `/api/logout` | Daftar, masuk, dan keluar |
| GET | `/api/me` | Mengambil profil pengguna yang sedang masuk |
| GET | `/api/dashboard` | Mengambil mata kuliah, tugas, dan jadwal untuk Ringkasan dan halaman pengguna |
| GET, POST | `/api/courses`, `/api/tasks`, `/api/sessions` | Mengambil daftar atau menambahkan data |
| PUT, DELETE | `/api/courses/:id`, `/api/tasks/:id`, `/api/sessions/:id` | Mengubah atau menghapus data |

Contoh alur HTTP saat menyimpan tugas. Frontend mengirim `POST /api/tasks` dengan JSON. Backend memvalidasi data, menyimpan tugas milik akun yang sedang aktif, dan mengembalikan `201 Created`. Frontend memuat ulang data dari `GET /api/dashboard` untuk menampilkan hasilnya.

## Pengumpulan

Repositori GitHub berisi folder `frontend/`, `backend/`, `package.json`, dan berkas ini. Unggah ZIP kode yang sama ke LMS. Berikan akses ke akun pemeriksa jika repositorinya privat.
