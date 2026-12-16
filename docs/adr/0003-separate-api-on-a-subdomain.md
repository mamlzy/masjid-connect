# Separate API (Hono + oRPC) on a subdomain, not TanStack Start server functions

TanStack Start has its own server functions, but all of Masjid Connect's server logic is deliberately placed in `apps/api` (Hono + oRPC + better-auth). That app runs as a separate process on `api.<domain>`, while its router lives in `packages/api` so the types stay connected to the frontend through `@orpc/tanstack-query`. The goals: the API can be used by other clients later (e.g. a mobile app), and it can be deployed or restarted separately from the web app.

## Considered Options

- **TanStack Start server functions**: fewer moving parts, but the API becomes tied to the web app.
- **Hono mounted at `/api` on the web domain**: no need for CORS or cross-subdomain cookies. Rejected because a subdomain is more natural in Coolify and separates the API clearly.

## Consequences

The better-auth cookie must be set on `.<domain>` (`crossSubDomainCookies`), CORS allows only the web origin, and SSR in `apps/web` must forward the cookie when calling the API.
