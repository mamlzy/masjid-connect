import { osmRouter } from "./osm/router.ts";
import { petaRouter } from "./peta/router.ts";
import { profilRouter } from "./profil/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
  osm: osmRouter,
  profil: profilRouter,
};

export type AppRouter = typeof router;
