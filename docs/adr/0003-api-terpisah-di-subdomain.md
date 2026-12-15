# API terpisah (Hono + oRPC) di subdomain, bukan server function TanStack Start

TanStack Start punya server function sendiri, tapi semua logika server Masjid Connect sengaja ditaruh di `apps/api` (Hono + oRPC + better-auth). App ini berjalan sebagai proses terpisah di `api.<domain>`, sedangkan router-nya ada di `packages/api` supaya tipe tetap tersambung ke frontend lewat `@orpc/tanstack-query`. Tujuannya: API bisa dipakai klien lain nanti (misalnya app mobile), dan bisa di-deploy atau di-restart terpisah dari web.

## Considered Options

- **Server function TanStack Start**: lebih sedikit bagian yang bergerak, tapi API jadi terikat ke web.
- **Hono di-mount di `/api` pada domain web**: tidak perlu CORS dan cookie lintas subdomain. Ditolak karena subdomain lebih natural di Coolify dan memisahkan API dengan jelas.

## Consequences

Cookie better-auth harus di-set ke `.<domain>` (`crossSubDomainCookies`), CORS hanya mengizinkan origin web, dan SSR di `apps/web` harus meneruskan cookie saat memanggil API.
