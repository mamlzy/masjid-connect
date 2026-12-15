import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { router, type AppContext } from "@workspace/api";
import { Hono } from "hono";
import { cors } from "hono/cors";

export type Deps = Omit<AppContext, "pengguna">;

export function createApp(deps: Deps, options: { webOrigin: string }) {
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

  // Nothing before this may read the request body, or oRPC answers 400.
  app.use("/rpc/*", async (c, next) => {
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      // Sessions arrive with better-auth in a later ticket; until then everyone is anonim.
      context: { ...deps, pengguna: null },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}
