import { ORPCError, os, ValidationError } from "@orpc/server";
import { z } from "zod";

import { isAdmin, type AppContext } from "./context.ts";

// Zod's built-in messages (for checks without a custom message) in Indonesian.
z.config(z.locales.id());

/**
 * Every procedure starts from exactly one of these three builders, which is how
 * its access level (public / login required / Admin only) is declared.
 *
 * Input validation runs inside this middleware, so a failed validation is rethrown
 * with the first issue's (Indonesian) message as the error message; `data.issues`
 * stays for per-field display.
 */
const base = os.$context<AppContext>().use(async ({ next }) => {
  try {
    return await next();
  } catch (e) {
    if (e instanceof ORPCError && e.code === "BAD_REQUEST" && e.cause instanceof ValidationError) {
      throw new ORPCError("BAD_REQUEST", {
        message: e.cause.issues[0]?.message ?? "Isian tidak valid",
        data: e.data,
        cause: e.cause,
      });
    }
    throw e;
  }
});

export const publicProcedure = base;

export const requireLogin = base.use(({ context, next }) => {
  if (!context.user) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { user: context.user } });
});

export const adminOnly = requireLogin.use(({ context, next }) => {
  if (!isAdmin(context.user)) throw new ORPCError("FORBIDDEN");
  return next();
});
