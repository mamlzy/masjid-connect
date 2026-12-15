# Rangkuman desain Masjid Connect

Hasil sesi perancangan 15 Desember 2026, sudah dikonfirmasi pemilik proyek. Istilah domain ada di [GLOSSARY.md](../GLOSSARY.md), alasan keputusan besar ada di [docs/adr/](./adr/), dan acuan visual ada di [prototypes/visual-direction.prototype.html](../prototypes/visual-direction.prototype.html).

## Tujuan

Web sukarela berbiaya seminimal mungkin untuk menemukan **Kajian** di masjid dan tempat lain: di mana, kapan, dan siapa **Pemateri**-nya. Target pengguna: usia 17+, mayoritas pakai HP. Peta mencakup seluruh Indonesia. Pengisian data awal difokuskan ke Jabodetabek dan Bandung.

## Model domain

### Tempat

- Titik spesifik berjenis Masjid, Musholla, Gedung, atau Ruang Terbuka.
- Diimpor dari OpenStreetMap atau diusulkan **Pengguna** (drop pin).
- Impor OSM: jenis Musholla ditebak dari nama (Mushola/Surau/Langgar), impor ulang bulanan, dan koreksi dari Pengguna (lewat **Usulan Edit**) menang atas data OSM.
- Tempat hasil impor OSM langsung **Terverifikasi**.

### Kajian, Sesi, Perubahan

- **Kajian** selalu punya Tempat, dan bisa punya 0 sampai banyak Pemateri.
- Jenisnya **Kajian Rutin** (pola mingguan, atau bulanan "pekan ke-N") atau **Kajian Sekali** (tanggal tertentu).
- Waktu diisi sebagai jam pasti (default) atau "ba'da sholat X". Untuk "ba'da sholat X", perkiraan jamnya dihitung dari jadwal sholat di lokasi Tempat.
- Field wajib: Tempat, pola, waktu. Field opsional: Pemateri, tema/kitab, khusus muslimah/ikhwan/umum, link live, catatan, fasilitas Tempat.
- **Sesi** dihitung dari pola Kajian, tidak diisi manual.
- **Perubahan** (libur, ganti Pemateri, ganti jam) berlaku untuk satu Sesi.
- **Usulan Edit** dipakai untuk perubahan permanen.
- **Berhenti** hanya terjadi lewat Usulan Edit yang terverifikasi, atau ditetapkan langsung oleh Admin. Tidak ada kedaluwarsa otomatis.
- Kajian online-only **di luar cakupan**. Link live hanya jadi info tambahan.
- Jam ditampilkan dalam **waktu lokal Tempat** dengan label zonanya (misal "19:30 WITA"). Jika zona waktu Pengguna berbeda, konversinya ditampilkan sebagai teks kecil, misal "(18:30 WIB)".
- Pekan dimulai Senin, dan hari ketujuh ditulis **Ahad**.

### Verifikasi & anti-spam

- Alurnya **Usulan** → ≥3 **Konfirmasi** benar dari akun berbeda dengan skor bersih ≥ +3 (atau disetujui Admin) → **Terverifikasi**. Threshold bisa diatur Admin.
- Usulan dengan skor bersih ≤ −3 menjadi **Ditolak**: disembunyikan dari publik dan dihitung sebagai sinyal spam.
- Jika Pengguna mengisi data yang mirip Usulan yang sudah ada (Tempat sama, hari sama, jam mirip), sistem menawarkan untuk memberi Konfirmasi alih-alih membuat entri baru.
- Usulan tetap tampil ke publik dengan label "Belum terverifikasi". Filter "hanya terverifikasi" tersedia.
- Perubahan langsung tampil sebagai info jamaah, dengan syarat:
  - pengusulnya punya ≥1 Usulan Terverifikasi
  - Sesi-nya berada dalam 30 hari ke depan
- Usulan Edit memakai threshold yang sama. Selama belum terverifikasi, data lama tetap tampil bersama catatan "ada usulan perubahan".
- Pemateri baru menjadi Terverifikasi begitu salah satu Kajian-nya Terverifikasi, atau saat disetujui Admin.
- Batas harian:
  - 20 Usulan per hari per akun
  - akun berumur < 24 jam: 5 Usulan per hari
  - 5 Foto Jamaah per hari
- Akun menjadi **Ditahan** jika ≥3 Usulannya Ditolak atau ≥2 fotonya dihapus Admin.

### Pemateri

- Data: nama, gelar, alias, dan link resmi (opsional).
- Gender diturunkan dari gelar: Ustadz/Syaikh/Kyai/Habib → pria, Ustadzah/Syaikhah/Nyai → wanita. Jika gelarnya netral, form wajib meminta pilihan gender.
- Placeholder foto: siluet berpeci untuk pria, siluet berhijab untuk wanita. Avatar inisial dipakai di tempat sempit.
- Foto Pemateri yang diunggah Pengguna baru tampil setelah disetujui Admin.
- Admin bisa menggabungkan Pemateri yang dobel.

### Foto

- **Foto Arsip** diambil dari Wikimedia Commons, lewat tag OSM.
- **Foto Jamaah** diunggah Pengguna, dikompres ke WebP (~300 KB) di browser, langsung tampil, dan ditinjau Admin jika ada **Laporan**.
- Foto Google Places tidak dipakai (lihat ADR 0002).

### Orang & privasi

- Login hanya dengan Google, lewat better-auth.
- Peran: **Pengguna** dan **Admin**. Peran Pengurus Tempat (DKM) ditunda.
- Profil publik hanya menampilkan nama tampilan (bisa diubah, default nama depan dari Google), avatar inisial, dan **Lencana**. Foto Google tidak ditampilkan.
- **Kehadiran** bersifat privat.

## Fitur (semua dirilis sekaligus)

Navigasi bawah: **Beranda · Peta · Cari · Kajianku · Profil**.

- **Beranda** (varian A): sholat berikutnya, "sebentar lagi di dekatmu", dan daftar kajian hari ini di sekitar.
- **Peta** (varian B):
  - MapLibre + OpenFreeMap (style Liberty, diwarnai ulang ke palet hijau)
  - Tempat digambar sebagai layer sendiri dengan pin dan cluster; POI lain diredupkan
  - kotak pencarian Tempat dan alamat (Photon) di atas chip filter; memilih hasil menerbangkan peta ke sana
  - chip filter dan bottom sheet berisi daftar kajian
- **Cari**: satu kotak pencarian yang toleran typo. Hasil dikelompokkan jadi Pemateri, Tempat, dan Kajian (judul/tema/kitab), dengan yang terdekat diurutkan duluan.
- **Kajianku** (varian C): timeline per hari dan per waktu sholat, berisi Sesi dari Pemateri dan Tempat yang di-**Ikuti**, dengan tombol "Saya hadir".
- **Profil**: riwayat Kehadiran, Kontribusiku dan Lencana, nama tampilan, kota pilihan, tema terang/gelap/sistem, dan pengaturan notifikasi.
- **Detail Tempat**:
  - foto, tombol Ikuti / Rute / Bagikan, jadwal sholat
  - jadwal kajian per hari Senin–Ahad, termasuk Perubahan
  - tombol Konfirmasi untuk Usulan
  - daftar Pemateri, tab Foto Jamaah / Foto Arsip, tombol "Usulkan kajian"
- **Saya hadir**: hanya untuk Sesi yang sedang atau sudah berlangsung.
- **Bagikan ke WhatsApp**, dengan gambar preview yang dibuat otomatis.
- **Tambah ke kalender**: link Google Calendar dan file .ics.
- **Rute**: deep link ke Google Maps atau Waze.
- **Filter**: khusus muslimah, hari, pagi/siang/malam, ada live.
- **Jadwal sholat**: library `adhan`, dihitung di klien.
- **PWA**: bisa di-install, dan Kajianku tetap bisa dibuka saat offline.
- **Lencana** (hanya menghitung kontribusi Terverifikasi):

  | Lencana | Syarat |
  |---|---|
  | Langkah Pertama | 1 Kajian terverifikasi |
  | Penunjuk Jalan | 1 Tempat baru terverifikasi |
  | Mata Jamaah | 10 Konfirmasi yang benar |
  | Pencatat Majelis | 10 Kajian terverifikasi |
  | Juru Foto | 10 Foto Jamaah tanpa Laporan |
  | Penjaga Kabar | 5 Perubahan terverifikasi |

- **Notifikasi push** (Web Push/VAPID):
  - jenisnya: pengingat 1 jam sebelum Sesi yang diikuti, Perubahan pada Sesi yang diikuti, Kajian baru dari Pemateri yang diikuti, dan "Usulanmu terverifikasi"
  - tiap jenis bisa dimatikan sendiri
  - maksimal 3 notifikasi per hari (WIB), prioritas Perubahan > pengingat > "Usulanmu terverifikasi" > Kajian baru. Dari 3 itu, "Usulanmu terverifikasi" dan Kajian baru bersama-sama paling banyak 1, jadi 2 selalu tersisa untuk Perubahan dan pengingat. Yang melewati batas dilewati, tidak ditunda.
  - di iOS hanya jalan setelah PWA di-install
- **Isi dari poster**: OCR di browser (tesseract.js) dicocokkan dengan pola hari/tanggal/jam/"ba'da …" dan alias Pemateri. Hasilnya selalu berupa form terisi yang wajib dicek Pengguna sebelum dikirim.
- **Lokasi**:
  - jika izin lokasi ditolak, Pengguna memilih kota (Jakarta, Bogor, Depok, Tangerang, Bekasi, Bandung) dan pilihannya disimpan
  - tiap 14 hari muncul banner kecil yang bisa ditutup, berisi panduan cara mengaktifkan lokasi di pengaturan browser (browser tidak mengizinkan popup izin muncul lagi setelah ditolak)
- **Panel Admin** di `/admin`: antrean verifikasi, Laporan, review foto Pemateri, penggabungan Pemateri, status Ditahan, dan pengaturan threshold.
- Bahasa: Bahasa Indonesia saja.

## Stack & infrastruktur

- **Monorepo**: pnpm + Turborepo.
  - `apps/web`: TanStack Start + React
  - `apps/api`: Hono + oRPC (lewat `RPCHandler` dari `@orpc/server/fetch`) + better-auth, berjalan di `api.<domain>`
  - `packages/api`: router oRPC
  - `packages/db`: Drizzle + Postgres (`pg_trgm`, PostGIS)
  - `packages/ui`: shadcn dengan base **UI SDK** (beta) dan style custom
- **Data fetching**: `@orpc/tanstack-query`.
- **Auth**: better-auth dengan login Google. Cookie di-set ke `.<domain>` (`crossSubDomainCookies`), dan CORS hanya mengizinkan domain web.
- **Tooling**: Oxc (oxlint + oxfmt) dan Vitest. Prioritas test: penghitungan Sesi dari pola, aturan verifikasi, Lencana, dan zona waktu.
- **Hosting**: Hostinger KVM 2, deploy lewat Coolify.
  - Postgres berjalan di VPS yang sama.
  - Foto disimpan di disk VPS, di balik interface `PhotoStorage` supaya bisa dipindah ke R2 nanti.
  - Tile peta dari OpenFreeMap. URL style-nya ada di satu config; Protomaps self-host jadi cadangan.
  - Pencarian alamat dari Photon publik, dipanggil langsung dari browser. URL-nya ada di satu config; Photon self-host jadi cadangan.
- **Nama**: Masjid Connect. Domain `.com` atau `.id` belum dibeli.

## Desain visual

- Mobile-first.
- Warna: **Hijau Daun** (`#1E9E5A`), latar krem `#F7F3EA`, aksen emas yang hemat (hanya untuk badge Terverifikasi dan Lencana).
- Sudut membulat besar dan bayangan lembut.
- Font: Plus Jakarta Sans.
- Ornamen geometri tipis hanya di header dan layar kosong. Tanpa gradient.
- Dark mode ikut pengaturan sistem, dan bisa dipaksa dari Profil.
- Hindari gaya default shadcn yang terasa kaku dan "techy", serta teks penjelasan yang tidak perlu.

## Ditunda dengan sadar

- Kajian online-only.
- Peran Pengurus Tempat (DKM).
- Backup Postgres ke R2 (fiturnya sudah ada di Coolify, tinggal diaktifkan). Risikonya tercatat di ADR 0001.
