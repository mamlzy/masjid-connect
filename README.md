# Masjid Connect

A volunteer-run map of lecture (kajian) schedules. Design: [docs/design-summary.md](docs/design-summary.md), terms: [GLOSSARY.md](GLOSSARY.md), decisions: [docs/adr/](docs/adr/).

## Requirements

- Node 22.12+ (26 recommended), pnpm 12 (`npm install --global pnpm`)
- Docker with Compose v2

## Quick start

```bash
pnpm install
pnpm dev        # Postgres (Docker) + migrations + seed, then web and API together
```

- Web: http://localhost:3000 (`apps/web`, TanStack Start)
- API: http://localhost:3001 (`apps/api`, Hono + oRPC at `/rpc`)

No `.env` is needed for local dev. Copy `apps/web/.env.example` to `apps/web/.env` and
`apps/api/.env.example` to `apps/api/.env` to change ports or URLs, or to log in.

**Login Google** needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `apps/api/.env`
(an OAuth "Web application" client with redirect URI
`http://localhost:3001/api/auth/callback/google`). Without them everything else works
and every visitor is anonim. `ADMIN_EMAILS` lists the emails that get peran Admin.

**Notifikasi push** needs a VAPID key pair in `apps/api/.env` (`VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; see `.env.example` for the command that generates
them) and the service worker (`VITE_SW_DEV=true` in `apps/web/.env` in dev). The API
process runs the notification scheduler itself, every minute.

**Address search** in the map search box calls public Photon (`photon.komoot.io`) straight
from the browser, so dev needs no geocoder of its own. `VITE_GEOCODER_URL` in
`apps/web/.env` points it at another Photon (self-host, ADR 0001); set it empty to turn
address search off. Tests never call Photon: they read the fixtures in
`apps/web/test/fixtures/photon/`.

## Layout

| Path                | Package                 | What                                                         |
| ------------------- | ----------------------- | ------------------------------------------------------------ |
| `apps/web`          | `@workspace/web`        | TanStack Start + React, mobile-first UI                      |
| `apps/api`          | `@workspace/api-server` | Hono server: oRPC handler, CORS, real adapters               |
| `packages/api`      | `@workspace/api`        | oRPC router (all procedures) and the seam 1 tests            |
| `packages/db`       | `@workspace/db`         | Drizzle schema + migrations, local DB tooling                |
| `packages/schedule` | `@workspace/schedule`   | Pure schedule module: Occurrences, prayer times, time format |
| `packages/poster`   | `@workspace/poster`     | Pure poster-text reader (seam 3) for the proposal form       |
| `packages/ui`       | `@workspace/ui`         | shadcn components on the UI SDK base, project tokens         |

## Commands

| Command                             | Does                                                               |
| ----------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                          | `db:setup`, then `turbo run dev` (web + API)                       |
| `pnpm lint` / `pnpm lint:fix`       | oxlint                                                             |
| `pnpm format` / `pnpm format:check` | oxfmt                                                              |
| `pnpm typecheck`                    | `tsc` in every package                                             |
| `pnpm test`                         | Vitest in every package that has tests (starts Postgres if needed) |
| `pnpm test:watch`                   | Vitest watch mode over all projects, from the root                 |
| `pnpm check`                        | lint + format check + typecheck + test                             |
| `pnpm db:up`                        | start the shared Postgres and print this worktree's database URL   |
| `pnpm db:setup`                     | create this worktree's database if missing, migrate, seed          |
| `pnpm db:reset`                     | drop this worktree's database and set it up again                  |
| `pnpm db:migrate`                   | apply migrations only (no seed) to `DATABASE_URL` or the dev DB    |
| `pnpm db:generate`                  | generate a Drizzle migration from schema changes                   |
| `pnpm db:studio`                    | open Drizzle Studio on this worktree's database                    |
| `pnpm db:down`                      | stop the shared Postgres (data is kept in a volume)                |
| `pnpm osm:import`                   | import mosques and musallas from OpenStreetMap (see below)         |
| `pnpm cities:generate`              | regenerate the kabupaten/kota list from OpenStreetMap (see below)  |
| `pnpm archive-photos:sync`          | fetch Archive Photo attribution from Wikimedia Commons (see below) |

`apps/web/src/routeTree.gen.ts` is committed. Only the TanStack Start Vite plugin writes it,
during `pnpm dev` or `vite build`. After adding or renaming a route, run one of them and
commit the file. `pnpm typecheck` reads the file and does not regenerate it.

## Database and several worktrees

One Docker Postgres (PostGIS + `pg_trgm`) serves every checkout and worktree on the
machine. `docker-compose.yml` pins the Compose project name `masjid-connect`, so
`docker compose up` from any worktree reuses the same container and volume. There is no
fixed `container_name`.

- **Port:** `54329` on localhost. Override with `MC_PG_PORT`.
- **Dev database:** each worktree gets its own, named `mc_dev_<dir>_<hash of path>`.
  Set `DATABASE_URL` (env or `apps/api/.env`) to use another one.
- **Test databases:** every `vitest` run migrates its own template database
  `mc_test_<pid>_<rand>`, and every test file gets a fresh clone of it. They are dropped
  when the run ends. Databases left behind by a crashed run are dropped by the next run.
  Runs in different worktrees never share a database.
- **arm64:** `postgis/postgis` is amd64 only. Set `MC_PG_IMAGE=imresamu/postgis:18-3.6-alpine`.
- **External Postgres:** set `MC_PG_ADMIN_URL` to a superuser URL on its maintenance
  database. Docker is then not started.

To run several worktrees' dev servers at once, give each its own ports: `WEB_PORT` and
`VITE_API_URL` in `apps/web/.env`, `PORT` and `WEB_ORIGIN` in `apps/api/.env`.

## Tests

Test strategy is in spec #1 ("Testing Decisions"). Router tests (seam 1) live in
`packages/api/test/` and call procedures in-process against a real database through
`useSeam1()` from `packages/api/test/support/seam1.ts`. Its fake sessions skip
better-auth entirely.

The better-auth wiring (cookies, CORS, origin checks, session to User) is tested
over HTTP against the real Hono app in `apps/api/test/`, with sessions from
better-auth's `testUtils` plugin (`useServer()` in `apps/api/test/support/server.ts`).

## OpenStreetMap import

`pnpm osm:import` downloads the Geofabrik Indonesia extract (~1.7 GB, cached in
`.cache/osm/`), filters `amenity=place_of_worship` + `religion=muslim` with osmium, and
upserts the result as Verified Places into this worktree's database (or
`DATABASE_URL`). Afterwards it prints counts and samples for Jabodetabek and Bandung Raya.
Places that disappeared from OSM are hidden unless they have a Lecture.

- osmium-tool is used from `PATH` if installed, otherwise through Docker (the image
  `masjid-connect-osmium` is built on first use).
- `--region java` imports one island's extract only and hides nothing.
- `--file <file.osm.pbf>` uses an extract you already have. Add `--partial` if it does
  not cover all of Indonesia.
- Run `pnpm db:setup` first. `pnpm osm:import --help` lists every option.

The data is ODbL: `osm.attribution` returns the attribution the map must show.

### Kabupaten/kota list

`packages/db/src/city-list.ts` holds every kabupaten/kota a visitor can choose. It is
generated and committed: `pnpm cities:generate` reads the same extract (same `--file` and
`--redownload` options), then prints how many of the official 416 kabupaten and 98 kota it
found and where each centre came from. Where OSM marks no capital, or the wrong one, the table
`CAPITALS` in `packages/api/src/osm/cities.ts` names it. Run it only when areas change, and check the diff:
ids are stored in `users.city` and in browsers, so an existing id must not disappear.

This list is ODbL too. The city search shows "© OpenStreetMap contributors" under its results.

## Photos

Community Photos are stored through `PhotoStorage`. The API writes them to `PHOTO_DIR`
(default `apps/api/data/photos`) and serves them at `/photos/*`; `PHOTO_BASE_URL` is the
public URL of that path. Keep `PHOTO_DIR` on a persistent volume in production.

Archive Photos are never downloaded. After the OSM import, `pnpm osm:import` looks up each
Place's `wikimedia_commons` tag on the Commons API and stores only the title, author and
licence. `pnpm archive-photos:sync` runs that step on its own (only new or changed references).

## Deploy

Production runs on one VPS with Coolify (ADR 0001): Docker images `apps/api/Dockerfile`
and `apps/web/Dockerfile`, Postgres with PostGIS, and the API on the `api.` subdomain.
Step-by-step guide, including the Google OAuth client and VAPID keys:
[docs/deploy.md](docs/deploy.md). Every variable is explained in `apps/api/.env.example`
and `apps/web/.env.example`.
