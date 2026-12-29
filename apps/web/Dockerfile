# syntax=docker/dockerfile:1
# Web image (TanStack Start SSR + static client + service worker). Build from the repo root:
#   docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=https://api.example.id \
#     -t masjid-connect-web .
# VITE_* values are baked into the client bundle at build time: changing them needs a
# rebuild (in Coolify: mark them "Build Variable"). See docs/deploy.md.

ARG NODE_IMAGE=node:26-trixie-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
# Corepack is no longer bundled with Node 25+, so install pnpm with npm.
# Keep this version aligned with packageManager in the root package.json.
ARG PNPM_VERSION=12.31.0
RUN npm install --global pnpm@${PNPM_VERSION}

# Only the manifests, so the install layers are reused until a dependency changes.
FROM base AS manifests
WORKDIR /src
COPY . .
RUN mkdir /out \
  && find . -name node_modules -prune -o -name package.json -print | xargs -I{} cp --parents {} /out \
  && cp pnpm-lock.yaml pnpm-workspace.yaml /out/

FROM base AS build
WORKDIR /app
COPY --from=manifests /out .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter "@workspace/web..."
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
# Public URL of the API (https://api.<domain>). Required.
ARG VITE_API_URL
# Optional: map style URL (defaults to OpenFreeMap Liberty, apps/web/src/lib/map/config.ts).
ARG VITE_MAP_STYLE_URL
# Optional: Photon geocoder URL (defaults to public Photon; empty turns address search off).
ARG VITE_GEOCODER_URL
RUN test -n "$VITE_API_URL" || { echo "Build arg VITE_API_URL is required" >&2; exit 1; }
RUN pnpm --filter @workspace/web build

# The SSR bundle imports its npm dependencies at runtime (react, @tanstack/*, ...).
FROM base AS prod-deps
WORKDIR /app
COPY --from=manifests /out .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --prod --filter "@workspace/web"

FROM base AS runtime
WORKDIR /app
COPY --from=prod-deps /app .
COPY --from=build /app/apps/web/dist apps/web/dist
WORKDIR /app/apps/web
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/manifest.json').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# API_INTERNAL_URL (optional, runtime): URL the SSR server uses to reach the API, e.g. over
# the Coolify network. Defaults to VITE_API_URL.
CMD ["sh", "-c", "exec node_modules/.bin/srvx --prod --port \"$PORT\" -s ../client dist/server/server.js"]
