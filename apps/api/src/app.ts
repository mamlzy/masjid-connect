import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { router, type AppContext } from "@workspace/api";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { penggunaDariSesi, type AuthServer } from "./auth.ts";

export type Deps = Omit<AppContext, "pengguna">;

export interface AppOptions {
  webOrigin: string;
  auth: AuthServer;
  /** Lower-cased emails that get peran Admin. */
  adminEmails: string[];
}

export function createApp(deps: Deps, options: AppOptions) {
  const rpc = new RPCHandler(router, {
    interceptors: [onError((error) => console.error(error))],
  });
  const app = new Hono();

  app.use(
    "*",
    cors({
      origin: [options.webOrigin],
      credentials: true,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["content-type"],
    }),
  );

  app.get("/health", (c) => c.json({ ok: true }));

  // better-auth: Google sign-in, callback, session, sign-out.
  app.on(["GET", "POST"], "/api/auth/*", (c) => options.auth.handler(c.req.raw));

  // Nothing before this may read the request body, or oRPC answers 400.
  app.use("/rpc/*", async (c, next) => {
    const sesi = await options.auth.api.getSession({ headers: c.req.raw.headers });
    const pengguna = sesi ? penggunaDariSesi(sesi.user, options.adminEmails) : null;
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      context: { ...deps, pengguna },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}
