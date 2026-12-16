# Self-host on one VPS, and use only outside services that are free with no per-request billing

Masjid Connect is a volunteer project with no income, so costs must be fixed and predictable. The web app (TanStack Start), the API (Hono + oRPC, on the `api.` subdomain), Postgres and Community Photo storage all run on one VPS (Hostinger KVM 2), deployed with Coolify. Outside services are used only if they are free, need no paid API key, and do not bill per request: currently OpenFreeMap for map tiles, so that map pan/zoom load does not fall on the VPS, and public Photon (photon.komoot.io) for address search in the Map and in "Usulkan Tempat" (propose a Place).

Photon is called straight from the browser, not through the API, so that its fair-use limit is counted per User IP and does not pile up on the single VPS IP. Public Photon has no written quota and no uptime guarantee, so address search is optional: if Photon fails or is throttled, search over our own Places keeps working. Tests never call Photon.

## Considered Options

- **Supabase / Neon / Vercel / Cloudflare Workers**: their free tiers are enough, but they carry a risk of usage-based billing, projects paused when idle, or non-commercial clauses. Rejected in favour of fixed costs.
- **Self-hosted map tiles (Protomaps PMTiles)**: remains the fallback plan if OpenFreeMap shuts down. The map style URL is kept in one config so it is easy to switch.
- **Geocoder: public Nominatim**: its usage policy forbids autocomplete (search-as-you-type) and limits use to 1 request/second. Rejected.
- **Geocoder: Google Places / Mapbox**: paid per request, and Places content may not be shown on a non-Google map (see ADR 0002). Rejected.
- **Geocoder: proxy Photon through our own API**: every request would come from the single VPS IP, so it would be throttled sooner. Rejected.
- **Self-hosted Photon (Indonesia dump from GraphHopper, updated weekly)**: the fallback plan if public Photon limits us or shuts down. The geocoder URL is kept in one config so it is easy to switch. Development keeps using public Photon, without Docker.

## Consequences

Backups live outside the VPS only if they are turned on (Coolify's built-in scheduled Postgres backup to Cloudflare R2). When this ADR was written, this backup was **deliberately deferred**. If the VPS or its volume fails, contribution data can be lost.
