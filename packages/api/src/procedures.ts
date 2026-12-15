import { ORPCError, os, ValidationError } from "@orpc/server";
import { z } from "zod";

import type { AppContext } from "./context.ts";

// Pesan bawaan zod (yang tidak diberi pesan sendiri) dalam Bahasa Indonesia.
z.config(z.locales.id());

/**
 * Every procedure starts from exactly one of these three builders, which is how
 * its access level (publik / butuh login / khusus Admin) is declared.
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

export const publik = base;

export const butuhLogin = base.use(({ context, next }) => {
  if (!context.pengguna) throw new ORPCError("UNAUTHORIZED");
  return next({ context: { pengguna: context.pengguna } });
});

export const khususAdmin = butuhLogin.use(({ context, next }) => {
  if (context.pengguna.peran !== "admin") throw new ORPCError("FORBIDDEN");
  return next();
});
