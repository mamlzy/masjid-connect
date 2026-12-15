import { profilRouter } from "./profil/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  tempat: tempatRouter,
  profil: profilRouter,
};

export type AppRouter = typeof router;
