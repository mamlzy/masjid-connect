import { petaRouter } from "./peta/router.ts";
import { tempatRouter } from "./tempat/router.ts";

export const router = {
  peta: petaRouter,
  tempat: tempatRouter,
};

export type AppRouter = typeof router;
