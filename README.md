# TravoyPark Monitor

Dashboard pemantau untuk server **core** dan semua server **SSE** TravoyPark. Dari satu layar terlihat area mana yang hidup, mana yang mati, apa dugaan penyebabnya, dan apa yang perlu dikerjakan lebih dulu.

![Menu Core](docs/core.png)

## Fitur

- **Status semua area** dalam tampilan kotak atau daftar, lengkap dengan pencarian, filter status, dan pagination.
- **Heartbeat** server core dan tiap SSE (`m=ping`), dengan grafik 1, 3, atau 24 jam.
- **Perlu ditangani**: gangguan yang sedang terbuka, dugaan penyebab, dan langkah penanganannya.
- **Sync ke core**: transaksi di SSE yang belum sampai ke core.
- **Riwayat kejadian** hari ini dari mulai sampai selesai, disimpan 7 hari.
- Tema terang dan gelap.

### Perlu ditangani

![Perlu ditangani](docs/perlu-ditangani.png)

Gangguan baru dinyatakan setelah 3 kali gagal berturut-turut, supaya satu kegagalan sesaat tidak membunyikan alarm. Gangguan ditutup otomatis setelah satu pengecekan berhasil.

> Gambar di atas memakai data contoh.

## Teknologi

| Bagian | Isi |
| --- | --- |
| Backend | Node.js 22.13+, Express, MySQL (hanya baca), SQLite untuk riwayat |
| Frontend | React, Vite, Tailwind CSS, shadcn/ui |

## Menjalankan

```bash
# Backend
cd backend
npm install
cp .env.example .env      # isi CORE_DB_USER dan CORE_DB_PASSWORD
npm run check:db          # tes koneksi dan tabel
npm run dev

# Frontend (terminal kedua)
cd frontend
npm install
npm run dev               # http://localhost:5173
```

Untuk server, jalankan satu proses saja. Backend ikut menyajikan web:

```bash
cd frontend && npm run build
cd ../backend && npm start   # http://localhost:4000
```

Pasang di mesin yang terpisah dari core, supaya monitor tidak ikut mati saat core mati.

## Pengaturan utama

| Variabel | Bawaan | Fungsi |
| --- | --- | --- |
| `HEARTBEAT_INTERVAL_SECONDS` | 30 | Cek core dan ping semua SSE |
| `CHECK_INTERVAL_SECONDS` | 600 | Cek penuh, termasuk membaca database SSE |
| `FAILURE_THRESHOLD` | 3 | Gagal berapa kali sampai dinyatakan mati |

Daftar lengkap ada di `backend/.env.example`.

## Keamanan

- Semua koneksi ke database core dan SSE dibuka sebagai **READ ONLY**.
- Belum ada login. Bawaannya hanya bisa dibuka dari komputer yang sama, jadi batasi akses jaringan sebelum mengubah `HOST`.
- Jangan commit `.env`. Gunakan akun database khusus yang hanya punya izin `SELECT`.

## Dokumentasi

- [Cara kerja](docs/cara-kerja.md): cara status ditentukan, sumber data, dan daftar API.
- [Deploy ke server](docs/deploy.md): pemasangan, mengelola service, update, dan rollback.
