/**
 * Service worker entry, bundled to `/sw.js` by `vite/service-worker.ts` (one classic
 * script, no imports at runtime). Each feature adds its listeners from its own module.
 */
import { installCaching } from "./caching.ts";

declare const self: ServiceWorkerGlobalScope;
/** Build hash of the client bundle ("dev" in the dev server); names this version's caches. */
declare const MC_SW_VERSION: string;

installCaching(self, MC_SW_VERSION);
// Ticket #22: `installPush(self)` from ./push.ts (push + notificationclick listeners).
