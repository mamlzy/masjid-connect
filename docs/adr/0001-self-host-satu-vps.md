# Self-host di satu VPS, layanan luar hanya yang gratis tanpa tagihan per request

Masjid Connect adalah proyek sukarela tanpa pemasukan, jadi biaya harus tetap dan bisa diprediksi. Web (TanStack Start), API (Hono + oRPC, di subdomain `api.`), Postgres, dan penyimpanan Foto Jamaah semuanya berjalan di satu VPS (Hostinger KVM 2) yang di-deploy lewat Coolify. Layanan luar hanya dipakai jika gratis, tanpa API key berbayar, dan tidak ditagih per request: saat ini OpenFreeMap untuk tile peta, supaya beban pan/zoom peta tidak jatuh ke VPS, dan Photon publik (photon.komoot.io) untuk pencarian alamat di Peta dan Usulkan Tempat.

Photon dipanggil langsung dari browser, bukan lewat API, supaya batas pemakaian wajarnya dihitung per IP Pengguna dan tidak menumpuk di satu IP VPS. Photon publik tidak punya kuota tertulis maupun jaminan uptime, jadi pencarian alamat bersifat opsional: kalau Photon gagal atau di-throttle, pencarian Tempat milik sendiri tetap berjalan. Test tidak pernah memanggil Photon.

## Considered Options

- **Supabase / Neon / Vercel / Cloudflare Workers**: free tier-nya cukup, tapi ada risiko tagihan per pemakaian, proyek di-pause saat sepi, atau klausul non-komersial. Ditolak demi biaya tetap.
- **Self-host tile peta (Protomaps PMTiles)**: tetap jadi rencana cadangan kalau OpenFreeMap tutup. URL style peta disimpan di satu config supaya mudah dialihkan.
- **Geocoder: Nominatim publik**: kebijakan pemakaiannya melarang autocomplete (search-as-you-type) dan membatasi 1 request/detik. Ditolak.
- **Geocoder: Google Places / Mapbox**: berbayar per request, dan konten Places dilarang tampil di peta non-Google (lihat ADR 0002). Ditolak.
- **Geocoder: proxy Photon lewat API sendiri**: semua request jadi datang dari satu IP VPS, sehingga lebih cepat di-throttle. Ditolak.
- **Self-host Photon (dump Indonesia dari GraphHopper, diperbarui mingguan)**: rencana cadangan kalau Photon publik membatasi atau tutup. URL geocoder disimpan di satu config supaya mudah dialihkan. Development tetap memakai Photon publik, tanpa Docker.

## Consequences

Backup berada di luar VPS hanya jika diaktifkan (backup Postgres terjadwal bawaan Coolify ke Cloudflare R2). Saat ADR ini ditulis, backup ini **sengaja ditunda**. Jika VPS atau volume rusak, data kontribusi bisa hilang.
