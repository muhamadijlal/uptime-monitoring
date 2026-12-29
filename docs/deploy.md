# Deploy ke server

Panduan untuk Ubuntu/Debian dengan Nginx, systemd, dan nvm. Semua perintah dijalankan sebagai root.

```
Browser ──> Nginx :4000 ──┬─> frontend/dist           (halaman web)
                          └─> Node 127.0.0.1:4001     (/api) ──> database core & semua SSE
```

| Bagian | Nilai |
| --- | --- |
| Folder proyek | `/var/www/html/uptime-monitoring` |
| Service backend | `travoypark-monitor` (systemd), port 4001, hanya lokal |
| Web | Nginx, port 4000 |
| Node | 24, lewat `.nvmrc`. Default server boleh versi lain |
| Riwayat | `backend/data/monitor.sqlite` |

Kalau folder atau port diganti, sesuaikan juga file service, config Nginx, dan `.env`.

## Tentang service `travoypark-monitor`

Service ini menjalankan **backend monitor** terus-menerus di latar belakang. Tugasnya:

- Mengecek server core dan ping semua SSE tiap 30 detik.
- Membaca database core dan SSE (hanya baca) untuk transaksi dan status sync.
- Mencatat heartbeat dan gangguan ke riwayat.
- Menyediakan data untuk halaman web lewat `/api`.

Kenapa memakai systemd: backend otomatis jalan saat server menyala, dihidupkan lagi 5 detik setelah crash, dan tidak mati saat terminal ditutup. Pengecekan tetap berjalan walaupun tidak ada yang membuka halaman web.

Kalau service mati, halaman web masih terbuka tetapi datanya error, dan tidak ada pengecekan yang tercatat selama itu. Server core dan SSE sendiri tidak terpengaruh.

| Lokasi | Isi |
| --- | --- |
| `/etc/systemd/system/travoypark-monitor.service` | File service: cara menjalankan backend |
| `/var/www/html/uptime-monitoring/backend` | Kode backend yang dijalankan (`src/index.js`) |
| `/var/www/html/uptime-monitoring/backend/.env` | Pengaturan: port, akun database, interval |
| `/var/www/html/uptime-monitoring/backend/data` | Riwayat (SQLite), satu-satunya folder milik user service |
| `/usr/local/bin/node24` | Node 24 yang dipakai service |
| `journalctl -u travoypark-monitor` | Log, disimpan oleh systemd |

Frontend tidak punya service. Hasil build-nya hanya file statis yang disajikan Nginx.

## 1. Syarat

Sudah terpasang: git, Nginx, nvm, dan `ping` (`apt install -y iputils-ping`).

Server monitor harus bisa menjangkau:

| Tujuan | Port |
| --- | --- |
| Core | 3306 |
| Semua SSE | 80 (atau port di IP SSE), 3306, dan ping |

Untuk production, pakai server yang terpisah dari core supaya monitor tidak ikut mati.

Akun database core cukup punya izin baca:

```sql
CREATE USER 'monitor'@'IP_SERVER_MONITOR' IDENTIFIED BY 'PASSWORD_KUAT';
GRANT SELECT ON db_core.tbl_area TO 'monitor'@'IP_SERVER_MONITOR';
GRANT SELECT ON db_core.tbl_transaksi TO 'monitor'@'IP_SERVER_MONITOR';
GRANT SELECT ON db_core.tbl_deteksi TO 'monitor'@'IP_SERVER_MONITOR';
```

## 2. Ambil kode dan build frontend

```bash
git clone https://github.com/muhamadijlal/uptime-monitoring.git /var/www/html/uptime-monitoring
nvm install 24

cd /var/www/html/uptime-monitoring/frontend
nvm use
npm ci && npm run build
```

## 3. Siapkan backend

```bash
cd /var/www/html/uptime-monitoring/backend
nvm use
npm ci --omit=dev
cp .env.example .env
sed -i 's/^PORT=.*/PORT=4001/' .env
nano .env            # isi semua CORE_DB_*, biarkan HOST=127.0.0.1
npm run check:db     # pastikan tidak ada GAGAL atau KURANG
```

Kalau JMParking Sync berjalan di server yang sama, isi `SYNC_SERVICE_NAME=jmparking-sync.service` supaya statusnya langsung "Mati" saat service itu berhenti.

## 4. Buat service

Service memakai user sendiri yang tidak bisa membaca nvm milik root, jadi Node 24 disalin ke `/usr/local/bin/node24`.

```bash
useradd --system --no-create-home --shell /usr/sbin/nologin travoypark-monitor
chgrp travoypark-monitor .env && chmod 640 .env
chown travoypark-monitor:travoypark-monitor data
install -m 755 "$(nvm which 24)" /usr/local/bin/node24

cat > /etc/systemd/system/travoypark-monitor.service <<'UNIT'
[Unit]
Description=TravoyPark Monitor
After=network-online.target
Wants=network-online.target

[Service]
User=travoypark-monitor
WorkingDirectory=/var/www/html/uptime-monitoring/backend
Environment=NODE_ENV=production
ExecStart=/usr/local/bin/node24 src/index.js
Restart=always
RestartSec=5
# Untuk perintah ping.
AmbientCapabilities=CAP_NET_RAW

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now travoypark-monitor
curl http://127.0.0.1:4001/api/health
```

Hasil yang benar: `{"success":true,"data":{"status":"ok"}}`. Ini hanya membuktikan prosesnya hidup; koneksi ke core dan SSE dilihat di dashboard.

Jalankan satu proses saja (jangan PM2 cluster), karena pengecekan dan riwayatnya akan ganda.

## 5. Pasang Nginx

Isi `/etc/nginx/sites-available/travoypark-monitor`:

```nginx
server {
    listen 4000;
    server_name _;

    root /var/www/html/uptime-monitoring/frontend/dist;
    index index.html;

    # API dan live update ke backend Node.
    location /api/ {
        proxy_pass http://127.0.0.1:4001;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_read_timeout 130s;
    }

    # Nama file di sini berubah setiap build, jadi aman disimpan lama.
    location /assets/ {
        try_files $uri =404;
        expires 1y;
    }

    # Halaman React: alamat seperti /incidents tetap membuka index.html.
    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache";
    }
}
```

```bash
ln -s /etc/nginx/sites-available/travoypark-monitor /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
curl http://127.0.0.1:4000/api/health
```

Buka `http://IP_SERVER:4000`. Aplikasi belum punya login, jadi buka port 4000 hanya untuk jaringan internal/VPN.

## Mengelola service

```bash
systemctl status travoypark-monitor --no-pager
systemctl restart travoypark-monitor             # wajib setelah mengubah .env
systemctl stop travoypark-monitor
journalctl -u travoypark-monitor -f              # log langsung
journalctl -u travoypark-monitor -n 50 --no-pager
```

Setelah mengubah file service, jalankan `systemctl daemon-reload` lalu restart.

## Update versi

```bash
cd /var/www/html/uptime-monitoring
git rev-parse --short HEAD                       # catat, untuk rollback
git pull --ff-only

cd frontend
nvm use && npm ci && npm run build

cd ../backend
nvm use && npm ci --omit=dev && systemctl restart travoypark-monitor
```

Cek juga apakah ada variabel baru di `.env.example`. `.env` dan riwayat tidak ikut berubah.

**Rollback:** `git checkout <commit lama>`, lalu ulangi build dan restart. Sebelum update berikutnya, kembali dengan `git checkout main`.

**Memperbarui Node 24:** `nvm install 24`, ulangi perintah `install ... node24` di langkah 4, lalu restart service.

## Kalau bermasalah

| Gejala | Penyebab dan solusi |
| --- | --- |
| `status=200/CHDIR` | `WorkingDirectory` di file service salah |
| `status=203/EXEC` | `/usr/local/bin/node24` belum ada, ulangi perintah `install` |
| `Isi .env belum benar: ...` | Perbaiki variabel yang disebut di pesan itu |
| `EACCES` pada `.env` | Ulangi `chgrp` dan `chmod` di langkah 4 |
| `unable to open database file` | Ulangi `chown` folder `data` di langkah 4 |
| `Port monitor tidak bisa dipakai` | Port 4001 dipakai proses lain: `ss -ltnp \| grep 4001` |
| Web error 500 | `frontend/dist` belum ada, atau `root` di Nginx salah |
| `/api` error 502 | Service mati, atau `proxy_pass` tidak sama dengan `PORT` di `.env` |
| `check:db` `ETIMEDOUT` | Port 3306 core tertutup firewall |
| `check:db` `ER_ACCESS_DENIED_ERROR` | User, password, atau izin IP di MySQL salah |
| `check:db` `ER_HOST_IS_BLOCKED` | MySQL memblokir IP monitor karena terlalu banyak koneksi gagal: jalankan `FLUSH HOSTS;` di core |
| Area tidak muncul | IP SSE belum diisi di web core, atau tunggu cek penuh (10 menit) |
