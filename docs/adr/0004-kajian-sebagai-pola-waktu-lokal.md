# Kajian disimpan sebagai pola dalam waktu lokal Tempat; Sesi dihitung, bukan disimpan

Kajian Rutin disimpan sebagai pola (hari, mingguan atau "pekan ke-N", jam pasti atau "ba'da sholat X") dalam **waktu lokal Tempat**, bukan sebagai timestamp UTC. Zona waktu (WIB/WITA/WIT) diturunkan dari lokasi Tempat. **Sesi** dihitung dari pola saat dibutuhkan. Yang disimpan sebagai baris di database hanya **Perubahan** (pengecualian per tanggal) dan **Kehadiran**, yang merujuk ke Kajian + tanggal.

Alasannya: jadwal kajian di dunia nyata memang berbentuk pola lokal ("Selasa ba'da Maghrib"), jam "ba'da sholat" bergeser tiap hari, dan poster selalu memakai jam lokal. Menyimpan UTC atau membuat baris Sesi untuk setiap tanggal akan memaksa sinkronisasi ulang setiap kali pola berubah.

## Consequences

Logika penghitungan Sesi (pola + Perubahan + zona waktu + jadwal sholat) adalah inti yang paling wajib dites. Tampilan selalu memakai jam lokal Tempat, dengan konversi ke zona Pengguna sebagai teks kecil jika zonanya berbeda.
