# syntax=docker/dockerfile:1
# API image (Hono + oRPC + better-auth). Build from the repo root:
#   docker build -f apps/api/Dockerfile -t masjid-connect-api .
# The packages ship TypeScript source and run with tsx (no build step), so the image
# keeps the workspace layout. See docs/deploy.md.

ARG NODE_IMAGE=node:26-trixie-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
# Corepack is no longer bundled with Node 25+, so install pnpm with npm.
# Keep this version aligned with packageManager in the root package.json.
ARG PNPM_VERSION=12.31.0
RUN npm install --global pnpm@${PNPM_VERSION}

# Only the manifests, so the install layer is reused until a dependency changes.
FROM base AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
  && find . -name node_modules -prune -o -name package.json -print | xargs -I{} cp --parents {} /out \
  && cp pnpm-lock.yaml pnpm-workspace.yaml /out/

FROM base AS deps
WORKDIR /app
COPY --from=manifests /out .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --prod --filter "@workspace/api-server..."

FROM base AS runtime
# osmium-tool: monthly OSM import (packages/api/src/osm/cli.ts). ca-certificates: Geofabrik,
# Wikimedia Commons and push services over HTTPS.
RUN apt-get update \
  && apt-get install -y --no-install-recommends osmium-tool ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps /app .
COPY pnpm-workspace.yaml package.json ./
COPY packages/db packages/db
COPY packages/schedule packages/schedule
COPY packages/api packages/api
COPY apps/api apps/api
COPY --chmod=755 apps/api/docker/mc /usr/local/bin/mc
# /data is the persistent volume: Foto Jamaah and the share-image cache. .cache holds the
# OSM extract while importing (re-downloaded every month, so not on the volume).
RUN mkdir -p /data/photos /data/og /app/.cache \
  && chown -R node:node /data /app/.cache
ENV NODE_ENV=production \
  PORT=3001 \
  PHOTO_DIR=/data/photos \
  OG_DIR=/data/og
USER node
EXPOSE 3001
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["mc", "start"]
