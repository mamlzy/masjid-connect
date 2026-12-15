import { ikutiRouter } from "./ikuti/router.ts";
import { petaRouter } from "./peta/router.ts";
import { profilRouter } from "./profil/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
  profil: profilRouter,
  ikuti: ikutiRouter,
};

export type AppRouter = typeof router;
