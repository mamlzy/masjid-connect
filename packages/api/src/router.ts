import { tempatRouter } from "./tempat/router.ts";

export const router = {
  tempat: tempatRouter,
};

export type AppRouter = typeof router;
