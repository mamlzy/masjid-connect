# Self-host di satu VPS, layanan luar hanya yang gratis tanpa tagihan per request

Masjid Connect adalah proyek sukarela tanpa pemasukan, jadi biaya harus tetap dan bisa diprediksi. Web (TanStack Start), API (Hono + oRPC, di subdomain `api.`), Postgres, dan penyimpanan Foto Jamaah semuanya berjalan di satu VPS (Hostinger KVM 2) yang di-deploy lewat Coolify. Layanan luar hanya dipakai jika gratis, tanpa API key berbayar, dan tidak ditagih per request: saat ini cuma OpenFreeMap untuk tile peta, supaya beban pan/zoom peta tidak jatuh ke VPS.

## Considered Options

- **Supabase / Neon / Vercel / Cloudflare Workers**: free tier-nya cukup, tapi ada risiko tagihan per pemakaian, proyek di-pause saat sepi, atau klausul non-komersial. Ditolak demi biaya tetap.
- **Self-host tile peta (Protomaps PMTiles)**: tetap jadi rencana cadangan kalau OpenFreeMap tutup. URL style peta disimpan di satu config supaya mudah dialihkan.

## Consequences

Backup berada di luar VPS hanya jika diaktifkan (backup Postgres terjadwal bawaan Coolify ke Cloudflare R2). Saat ADR ini ditulis, backup ini **sengaja ditunda**. Jika VPS atau volume rusak, data kontribusi bisa hilang.
