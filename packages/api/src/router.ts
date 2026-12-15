import { kajianRouter } from "./kajian/router.ts";
import { pemateriRouter } from "./pemateri/router.ts";
import { petaRouter } from "./peta/router.ts";
import { profilRouter } from "./profil/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
  profil: profilRouter,
  kajian: kajianRouter,
  pemateri: pemateriRouter,
};

export type AppRouter = typeof router;
