# Deploying to a VPS with Coolify

How to put Masjid Connect on one VPS (Hostinger KVM 2) with Coolify, as decided in
[ADR 0001](adr/0001-self-host-on-one-vps.md) and [ADR 0003](adr/0003-separate-api-on-a-subdomain.md).
Every step here is done by hand in the Coolify dashboard, the Google Cloud console and
your DNS provider. Nothing in the repo talks to the server.

Examples use `masjidconnect.id`. Replace it with your domain everywhere.

## What runs where

| Coolify resource | Source                                        | Domain                         | Port |
| ---------------- | --------------------------------------------- | ------------------------------ | ---- |
| PostgreSQL       | image `postgis/postgis:18-3.7-alpine`         | none (internal only)           | 5432 |
| API application  | this repo, Dockerfile `apps/api/Dockerfile`   | `https://api.masjidconnect.id` | 3001 |
| Web application  | this repo, Dockerfile `apps/web/Dockerfile`   | `https://masjidconnect.id`     | 3000 |

- **API** (`apps/api`): Hono + oRPC + better-auth. On every start it applies the database
  migrations, then serves `/rpc`, `/api/auth`, `/photos` (Community Photos), `/og` (share
  images) and `/health`. It also runs the background jobs (see [Scheduled jobs](#scheduled-jobs)).
  The image includes `osmium-tool` for the OpenStreetMap import.
- **Web** (`apps/web`): TanStack Start. It renders pages on the server (calling the API)
  and serves the client bundle and the service worker `/sw.js`.
- **Run exactly one API container.** The notification scheduler and the monthly import
  run inside the API process. A Postgres advisory lock keeps each job on one process
  while a deploy briefly overlaps the old and the new container, but do not scale the
  API to several replicas.
- Map tiles come from OpenFreeMap, address search in the map search box from public
  Photon (`photon.komoot.io`), poster OCR files (tesseract.js) from the jsDelivr CDN, and
  Archive Photos from Wikimedia Commons, all straight to the visitor's browser.

> **Backup is not active.** ADR 0001 deliberately defers it. If the VPS or its disk is
> lost, every contribution (Lectures, Proposed entries, Community Photos, accounts) is lost
> with it. See [Backup (later)](#backup-later) for how to turn it on.

## 1. Before you start

- A VPS with Coolify v4 installed, and the server added in Coolify (Servers > localhost).
  KVM 2 (2 vCPU, 8 GB RAM, 100 GB disk) is enough.
- The repo connected to Coolify: Sources > GitHub App (needed for a private repo; it also
  gives automatic deploys on push).
- DNS at your domain provider. Add two **A records** pointing to the VPS IP:

  | Name  | Type | Value      |
  | ----- | ---- | ---------- |
  | `@`   | A    | VPS IPv4   |
  | `api` | A    | VPS IPv4   |

  Add a `www` record too if you want `www.masjidconnect.id` to redirect. If you use
  Cloudflare, start with the proxy off (grey cloud) until Coolify has issued the
  certificates, and set SSL to "Full (strict)" if you turn it on later.

- On your own computer: this repo checked out with `pnpm install` done (only to generate
  the VAPID keys), and `openssl`.

## 2. Create the secrets

Keep these in a password manager. Never commit them.

### Session secret

```bash
openssl rand -base64 32
```

This is `BETTER_AUTH_SECRET`. Changing it later logs everyone out.

### VAPID keys (push notifications)

Run in the repo, once:

```bash
pnpm --filter @workspace/api-server exec web-push generate-vapid-keys --json
```

It prints `{"publicKey": "...", "privateKey": "..."}`. These are `VAPID_PUBLIC_KEY` and
`VAPID_PRIVATE_KEY`. Keep them for good: new keys cut off every device that already
turned notifications on, and those people must turn them on again.

`VAPID_SUBJECT` is a contact the push services can reach: `mailto:you@masjidconnect.id`
(a real address; Apple rejects `localhost`).

### Google OAuth client (login)

1. Open <https://console.cloud.google.com/>, create a project (e.g. "Masjid Connect") and
   select it.
2. Go to **Google Auth Platform** (APIs & Services > OAuth consent screen). Click
   **Get started** and fill in:
   - App name `Masjid Connect`, a user support email.
   - Audience: **External**.
   - Contact email, accept the policy, **Create**.
3. **Branding**: add `masjidconnect.id` under **Authorized domains**. Add the home page
   and privacy policy links if you have them.
4. **Audience**: click **Publish app** so anyone can log in (not only test users). The app
   asks only for name, email and profile picture, so Google does not need to review it.
5. **Clients** > **Create client**:
   - Application type: **Web application**, name `Masjid Connect web`.
   - Authorized JavaScript origins: `https://masjidconnect.id`
   - Authorized redirect URIs: `https://api.masjidconnect.id/api/auth/callback/google`
     (exactly this: `https`, the `api.` host, no trailing slash).
   - **Create**, then copy the **Client ID** and **Client secret**. These are
     `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

For local login, add `http://localhost:3001/api/auth/callback/google` as a second
redirect URI on the same client (or make a separate dev client).

## 3. PostgreSQL

1. In your Coolify project: **+ New** > **Database** > **PostgreSQL**.
2. In its **General** settings:
   - **Image**: `postgis/postgis:18-3.7-alpine` (PostGIS is required; the default
     `postgres` image does not have it). KVM 2 is x86_64, so the amd64-only image is fine.
   - Database name `masjid_connect`, a user and a strong password. Coolify's initial user
     owns the server, which the migrations need to create the `postgis` and `pg_trgm`
     extensions.
   - Leave **Make it publicly available** off.
3. **Start** it, then copy **Postgres URL (internal)**. That is `DATABASE_URL` for the API.

## 4. API application

1. **+ New** > **Application** > your repository, branch `main`.
2. **Build Pack**: **Dockerfile**.
   - Base Directory: `/`
   - Dockerfile Location: `/apps/api/Dockerfile`
   - Ports Exposes: `3001`
3. **Domains**: `https://api.masjidconnect.id`. Coolify's proxy gets the certificate.
4. **Environment Variables** (runtime; none of them is a build variable):

   | Variable               | Value                                                   |
   | ---------------------- | ------------------------------------------------------- |
   | `DATABASE_URL`         | the internal Postgres URL from step 3                   |
   | `WEB_ORIGIN`           | `https://masjidconnect.id`                              |
   | `BETTER_AUTH_URL`      | `https://api.masjidconnect.id`                          |
   | `COOKIE_DOMAIN`        | `masjidconnect.id`                                      |
   | `PHOTO_BASE_URL`       | `https://api.masjidconnect.id/photos`                   |
   | `BETTER_AUTH_SECRET`   | from step 2                                             |
   | `GOOGLE_CLIENT_ID`     | from step 2                                             |
   | `GOOGLE_CLIENT_SECRET` | from step 2                                             |
   | `VAPID_PUBLIC_KEY`     | from step 2                                             |
   | `VAPID_PRIVATE_KEY`    | from step 2                                             |
   | `VAPID_SUBJECT`        | `mailto:you@masjidconnect.id`                           |
   | `ADMIN_EMAILS`         | your Google email(s), comma-separated                   |

   Optional: `OSM_MONTHLY_IMPORT=false` turns the monthly OSM import off,
   `SCHEDULER_INTERVAL_MS` changes the notification tick. `PORT`, `PHOTO_DIR=/data/photos`,
   `OG_DIR=/data/og` and `NODE_ENV=production` are already set by the image. Every
   variable is explained in
   [`apps/api/.env.example`](../apps/api/.env.example).

   If anything is missing or wrong, the container stops at start and its log lists every
   problem, e.g. `COOKIE_DOMAIN (masjidconnect.id) must be a parent domain of
   BETTER_AUTH_URL (api.example.id)`.

5. **Persistent Storage** > **+ Add** > **Volume**: name `masjid-connect-data`,
   destination path **`/data`**. It holds:
   - `/data/photos`: Community Photos. Losing it loses every uploaded photo.
   - `/data/og`: share preview images. Safe to delete; they are drawn again on demand.

6. **Healthcheck**: the image has one (`GET /health` on port 3001). Keep Coolify's
   healthcheck on, path `/health`, port `3001`.
7. Optional, **Watch Paths** (only rebuild the API when it can have changed):
   ```
   apps/api/**
   packages/api/**
   packages/db/**
   packages/schedule/**
   pnpm-lock.yaml
   ```
8. **Deploy**. The log should show:
   ```
   [db] migrations applied in ... ms
   [api] listening on http://localhost:3001
   [osm-import] starting monthly OSM import
   [osm] downloading https://download.geofabrik.de/asia/indonesia/indonesia-latest.osm.pbf
   ```
   The first OSM import starts by itself because the database is empty. It downloads
   about 1.7 GB and takes a few minutes; the map fills in when it logs
   `[osm] import finished`. Check <https://api.masjidconnect.id/health> answers
   `{"ok":true}`.

## 5. Web application

1. **+ New** > **Application** > the same repository, branch `main`.
2. **Build Pack**: **Dockerfile**.
   - Base Directory: `/`
   - Dockerfile Location: `/apps/web/Dockerfile`
   - Ports Exposes: `3000`
3. **Domains**: `https://masjidconnect.id` (add `https://www.masjidconnect.id` too and
   enable the redirect to the non-www domain if you want it).
4. **Environment Variables**:

   | Variable             | Value                          | Build variable?   |
   | -------------------- | ------------------------------ | ----------------- |
   | `VITE_API_URL`       | `https://api.masjidconnect.id` | **yes** (required) |
   | `VITE_MAP_STYLE_URL` | only to replace OpenFreeMap    | yes (optional)    |
   | `VITE_GEOCODER_URL`  | only to replace public Photon  | yes (optional)    |
   | `API_INTERNAL_URL`   | see below                      | no (optional)     |

   `VITE_*` values are compiled into the JavaScript at build time, so tick
   **Build Variable** (in newer Coolify: "Available at Buildtime") and redeploy after
   changing them. The build stops with `Build arg VITE_API_URL is required` if it is
   missing.

   `API_INTERNAL_URL` lets server rendering reach the API without going through the
   public proxy. Leave it unset at first (server rendering then calls
   `https://api.masjidconnect.id`, which works). See [`apps/web/.env.example`](../apps/web/.env.example).

5. Optional **Watch Paths**: `apps/web/**`, `packages/**`, `pnpm-lock.yaml`.
6. **Deploy**, then open <https://masjidconnect.id>.

## 6. First check

1. The home page and the map load; pins appear once the OSM import has finished.
2. **Profile** (Profil) > **Masuk dengan Google** brings you back logged in. If Google
   shows `redirect_uri_mismatch`, the redirect URI in the Google client does not exactly match
   `BETTER_AUTH_URL` + `/api/auth/callback/google`.
3. Log in with an `ADMIN_EMAILS` address: Profile shows **Buka Panel Admin**.
4. Profile > notifications > **Aktifkan** on an Android phone or desktop Chrome. On an
   iPhone, push only works after "Add to Home Screen".
5. Upload a Community Photo on a Place, redeploy the API, and check the photo is still there
   (the `/data` volume works).
6. Share a Lecture on WhatsApp: the preview image comes from
   `https://api.masjidconnect.id/og/...`.

## Scheduled jobs

All jobs run inside the API container. There is no cron to configure.

| Job                      | When                                                                        | By hand (API > Terminal) |
| ------------------------ | --------------------------------------------------------------------------- | ------------------------ |
| Database migrations      | every API start, before the server                                          | `mc migrate`             |
| Notifications            | every minute (`SCHEDULER_INTERVAL_MS`): Occurrence reminders, then sending queued pushes | none        |
| OpenStreetMap import     | the 1st of every month, 02:00 WIB; right away if the database has never had a full import; retried 6 h after a failure | `mc osm-import`          |
| Archive Photos (Commons) | after every OSM import                                                      | `mc archive-photos-sync` |

- `mc osm-import` always downloads a fresh extract. `mc osm-import --help` lists the
  options (e.g. `--region java` for one island). A full import needs about 4 GB of free
  disk (the extract stays in the container until the next import or redeploy) and about
  400 MB of RAM for a minute.
- A missed slot (the API was down on the 1st) is caught up at the next check, within
  15 minutes of the API running again.
- To run the import from Coolify's **Scheduled Tasks** instead, set
  `OSM_MONTHLY_IMPORT=false` and add a task on the API with command `mc osm-import` and
  frequency `0 19 1 * *` (19:00 UTC = 02:00 WIB on the 2nd).
- Don't run `mc osm-import` by hand while the automatic one is running (watch the log for
  `[osm-import] starting`); two imports at once conflict.

## Outbound network

The VPS must reach, over HTTPS:

- `download.geofabrik.de` (OSM extract), `commons.wikimedia.org` (Archive Photos),
- `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` (login),
- `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com` and
  `*.notify.windows.com` (push).

## Updating

Push to `main` (with the GitHub App, Coolify deploys automatically), or press
**Redeploy**. Coolify builds the new image, starts it, waits for the healthcheck and then
stops the old container. Migrations run as the new API container starts, while the old
one still serves for a few seconds, so write migrations the old code can live with
(add columns and tables first, drop them in a later release).

To try a migration before deploying, run `pnpm db:migrate` against a copy of the data.

## Backup (later)

Not active (ADR 0001). To turn it on:

1. Create a Cloudflare R2 bucket and an API token with read/write on it.
2. Coolify > **Storages** > add an S3-compatible storage with the R2 endpoint
   (`https://<account id>.r2.cloudflarestorage.com`), the bucket and the token.
3. PostgreSQL resource > **Backups**: schedule (e.g. `0 20 * * *`, 03:00 WIB), pick the R2
   storage, and test a restore once.

Community Photos in the `/data` volume are not covered by the database backup. Copy
`/data/photos` separately (e.g. `rclone sync` to the same bucket) if you need it.

## Try the production images locally

Both images build and run on a laptop with Docker, against the shared dev Postgres
(`pnpm db:up`):

```bash
docker build -f apps/api/Dockerfile -t masjid-connect-api .
docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=http://localhost:3341 \
  -t masjid-connect-web .

docker exec masjid-connect-postgres-1 psql -U mc -d postgres -c "create database mc_smoke"

# api.env: every [prod] variable from apps/api/.env.example, with
#   DATABASE_URL=postgres://mc:mc@postgres:5432/mc_smoke
#   OSM_MONTHLY_IMPORT=false   (or it downloads 1.7 GB)
# The production checks need https origins; fake ones such as https://masjidconnect.test
# are fine for a smoke test (login and CORS from a browser won't work with them).
docker run -d --name mc-smoke-api --network masjid-connect_default --env-file api.env \
  -p 3341:3001 -v mc-smoke-data:/data masjid-connect-api
docker run -d --name mc-smoke-web --network masjid-connect_default \
  -e API_INTERNAL_URL=http://mc-smoke-api:3001 -p 3340:3000 masjid-connect-web

curl localhost:3341/health        # {"ok":true}
open http://localhost:3340        # server-rendered pages

docker rm -f mc-smoke-api mc-smoke-web && docker volume rm mc-smoke-data
```

## Troubleshooting

| Symptom                                                  | Check                                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| API container restarts right after deploy                | Its log lists the missing or invalid variables.                                                          |
| `redirect_uri_mismatch` from Google                      | Google client redirect URI = `BETTER_AUTH_URL/api/auth/callback/google`, exactly.                        |
| Login returns to the site but you are not logged in      | `COOKIE_DOMAIN` is the parent domain of both hosts; both sites are on https.                             |
| Browser console: CORS error on `/rpc`                    | `WEB_ORIGIN` equals the address bar origin exactly (no `www` mismatch, no trailing slash).               |
| Map is empty                                             | API log for `[osm] import finished`; run `mc osm-import` if the automatic import failed.                 |
| Photos disappear after a redeploy                        | The `/data` volume is attached to the API (Persistent Storage).                                          |
| Push toggle disabled in Profile                          | `VAPID_*` set on the API; the site is on https; on iPhone, the app is added to the Home Screen.          |
| Share previews show an old image                         | WhatsApp caches per URL; the image URL changes when the data does. Deleting `/data/og` is always safe.   |
