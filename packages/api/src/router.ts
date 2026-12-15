import { petaRouter } from "./peta/router.ts";
import { profilRouter } from "./profil/router.ts";
import { sesiRouter } from "./sesi/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
  profil: profilRouter,
  sesi: sesiRouter,
};

export type AppRouter = typeof router;
