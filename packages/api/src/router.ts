import { osmRouter } from "./osm/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  tempat: tempatRouter,
  osm: osmRouter,
};

export type AppRouter = typeof router;
