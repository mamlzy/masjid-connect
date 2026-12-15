import { ORPCError, os } from "@orpc/server";

import type { AppContext } from "./context.ts";

/**
 * Every procedure starts from exactly one of these three builders, which is how
 * its access level (publik / butuh login / khusus Admin) is declared.
 */
const base = os.$context<AppContext>();

export const publik = base;

export const butuhLogin = base.use(({ context, next }) => {
  if (!context.pengguna) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { pengguna: context.pengguna } });
});

export const khususAdmin = butuhLogin.use(({ context, next }) => {
  if (context.pengguna.peran !== "admin") throw new ORPCError("FORBIDDEN");
  return next();
});
