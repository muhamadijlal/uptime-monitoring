# Cara kerja TravoyPark Monitor

Memantau server core dan semua server SSE TravoyPark dari satu layar.

- **Core**: status server, database, JMParking Sync, update terakhir `tbl_transaksi`, dan ringkasan semua area.
- **SSE**: heartbeat, database, antrean sync, transaksi, dugaan penyebab, dan langkah penanganan per area.
- **Kejadian**: gangguan hari ini dari mulai sampai selesai.

## Menjalankan

Butuh Node.js 22.13 atau lebih baru, di komputer yang bisa menjangkau core dan semua SSE.

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env      # Windows CMD: copy .env.example .env
# isi CORE_DB_USER dan CORE_DB_PASSWORD di .env
npm run check:db          # tes koneksi, cek tabel, tampilkan IP tiap area
npm run dev

# 2. Frontend (terminal kedua)
cd frontend
npm install
npm run dev               # buka http://localhost:5173
```

Untuk server, cukup satu proses karena backend ikut menyajikan web:

```bash
cd frontend && npm run build
cd ../backend && npm start   # buka http://localhost:4000
```

Pasang di mesin terpisah dari core. Kalau di mesin yang sama, monitor ikut mati saat core mati.

## Cara status ditentukan

Ada dua jenis pengecekan:

- **Heartbeat**, tiap 30 detik (`HEARTBEAT_INTERVAL_SECONDS`): cek server dan database core, lalu `m=ping` ke tiap SSE.
- **Cek penuh**, tiap 10 menit (`CHECK_INTERVAL_SECONDS`): heartbeat ditambah membaca transaksi di core dan database tiap SSE (transaksi terakhir, belum sync, DB mati, sync mati). Tombol Cek ulang selalu menjalankan cek penuh.

Di antara dua cek penuh, heartbeat juga mengerjakan tiga hal kecil:

- **Angka core**, tiap 1 menit (`CORE_STATS_INTERVAL_SECONDS`): satu query untuk semua area. Kalau query gagal atau lebih dari 1 detik, jadwalnya kembali mengikuti cek penuh.
- **Pantauan lanjutan**, tiap 1 menit (`FOLLOW_UP_INTERVAL_SECONDS`): hanya database area yang dicurigai bermasalah, sync-nya tertinggal, atau SSE-nya baru hidup lagi.
- **Ping database area**, dengan jadwal yang sama: login lalu `SELECT 1`, tanpa membaca transaksi. Hanya untuk database yang terakhir kali bisa dibaca.

Paling banyak 30 SSE di-ping (`PROBE_CONCURRENCY`) dan 10 database SSE dibuka (`DB_CONCURRENCY`) bersamaan.

Browser tidak menghubungi SSE. Backend mengirim tanda lewat `/api/stream` setiap ada hasil baru, lalu halaman memuat ulang datanya. Kalau sambungan itu putus, halaman kembali mengecek tiap 10 detik.

Antara dua cek penuh, status DB mati dan Sync mati yang sudah terbuka tetap dipertahankan, dan hanya ditutup setelah database area itu dibaca lagi.

Gangguan baru dinyatakan setelah 3 kali gagal berturut-turut, dan selesai setelah 1 kali berhasil.

| Hasil pengecekan | Status |
| --- | --- |
| `m=ping` membalas `status: 0` | Aktif |
| Koneksi ditolak, atau ping dibalas tapi port diam | Mati (service SSE) |
| Ping dan port sama-sama diam | Tidak terjangkau (server atau jaringan) |
| Port menjawab tapi bukan `status: 0` | Error |
| Database area gagal dibaca, padahal sebelumnya bisa | DB mati |
| Ada transaksi lebih dari 10 menit yang belum masuk core, dan jumlahnya tidak berkurang | Sync mati |
| Sync mati, tapi jumlah yang belum masuk mulai berkurang | Sedang sync, dengan perkiraan selesai |

**Urutan kejadian** di menu SSE diberi kategori: Respons SSE, Koneksi database, atau Sync ke core. "Kembali normal" memakai kategori gangguan yang selesai.

"Belum sync" = transaksi di database area yang `ent_waktu`-nya lebih baru dari transaksi terakhir area itu di core. Baris yang terlewat di tengah tidak ikut terhitung.

**JMParking Sync** di menu Core: kalau `SYNC_SERVICE_NAME` diisi, service itu dicek ke systemd tiap heartbeat dan langsung tampil "Mati" saat berhenti. Lokasi file service-nya ikut ditampilkan. Ini hanya bisa untuk service di mesin yang sama dengan monitor. Selain itu, statusnya disimpulkan dari transaksi yang tertahan: "Sebagian terlambat" kalau ada area yang terlambat, "Mati" kalau semua area terlambat. Status yang sama tampil di menu SSE sebagai "Service JMParking Sync"; itu status satu service untuk semua area, bukan service di server area. Badge "Sync ke core" di sebelahnya khusus area yang dibuka.

Grafik **Koneksi database** menampilkan lama respons database area, dicek tiap 1 menit. Garisnya terputus selama database tidak menjawab, dan kosong kalau database itu tidak bisa dibaca dari server monitor.

"Notran hari ini" = deteksi tanpa transaksi di gate keluar hari ini (WIB) yang belum divalidasi. Aturannya sama dengan view `vValidasi`: `tbl_deteksi` dengan `jenis > 1`, `gate_id` genap, dan `final_pengesahan` 0 atau kosong. Angkanya berkurang setelah notran divalidasi. Query-nya berat karena `tbl_deteksi.waktu` belum punya index, jadi hanya dihitung saat cek penuh.

## Sumber data

| Data | Asal |
| --- | --- |
| Daftar area | `tbl_area` dengan `is_active = 'T'` dan IP SSE yang sudah diisi |
| IP dan akses database SSE | `tbl_area.sseconn` |
| Port SSE | `SSE_DEFAULT_PORT` (80), atau tulis `ip:port` di IP SSE |
| Riwayat heartbeat dan kejadian | file SQLite di `backend/data`, disimpan 7 hari |

Semua koneksi ke database core dan SSE dibuka sebagai `READ ONLY`, jadi perintah tulis ditolak oleh database.

## Keamanan

- Belum ada login. Bawaannya hanya bisa dibuka dari komputer yang sama. Sebelum mengubah `HOST` ke `0.0.0.0`, batasi aksesnya ke jaringan internal.
- Jangan commit `.env`. Lebih aman memakai akun database khusus yang hanya punya izin `SELECT`.
- Setel `SSE_DB_CHECK=false` kalau monitor tidak boleh masuk ke database area. Status database dan sync akan tampil "Tidak terbaca".

## API

| Method | Alamat | Isi |
| --- | --- | --- |
| GET | `/api/overview` | Core, semua area, gangguan terbuka, transaksi terakhir |
| GET | `/api/core/heartbeats?hours=1\|3\|24` | Heartbeat core |
| GET | `/api/areas/:id?hours=1\|3\|24` | Detail satu area |
| GET | `/api/incidents` | Kejadian hari ini |
| GET | `/api/stream` | Tanda perubahan untuk browser (Server-Sent Events) |
| POST | `/api/checks` | Cek ulang sekarang |

## Perintah lain

`npm test`, `npm run lint`, dan `npm run format` tersedia di `backend` dan `frontend`.
