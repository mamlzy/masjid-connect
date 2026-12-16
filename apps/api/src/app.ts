import { mkdirSync } from "node:fs";

import { serveStatic } from "@hono/node-server/serve-static";
import { createRouterClient, onError, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { PHOTO_SIZE_LIMIT, router, type AppContext } from "@workspace/api";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { userFromSession, type AuthServer } from "./auth.ts";
import type { OgImage } from "./og/og-image.ts";

export type Deps = Omit<AppContext, "user">;

export interface AppOptions {
  webOrigin: string;
  auth: AuthServer;
  /** Lower-cased emails that get peran Admin. */
  adminEmails: string[];
  /** Gambar preview share dengan cache di disk. */
  og: OgImage;
  /** Folder DiskPhotoStorage, disajikan sebagai file statis di `/photos/*`. */
  photoDir: string;
}

/** Batas badan permintaan unggah foto: berkas plus sedikit ruang untuk isian lain. */
const PHOTO_REQUEST_LIMIT = PHOTO_SIZE_LIMIT + 64 * 1024;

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

  // Foto Jamaah (DiskPhotoStorage). Nama berkas berisi id acak, jadi isinya tidak berubah.
  mkdirSync(options.photoDir, { recursive: true });
  app.use(
    "/photos/*",
    serveStatic({
      root: options.photoDir,
      rewriteRequestPath: (path) => path.replace(/^\/photos/, ""),
      onFound: (_path, c) => {
        c.header("cache-control", "public, max-age=31536000, immutable");
      },
    }),
  );

  // Gambar preview share (og:image), dibaca sebagai pengunjung anonim.
  const publicClient = createRouterClient(router, { context: () => ({ ...deps, user: null }) });
  app.get("/og/:kind/:file", async (c) => {
    const kind = c.req.param("kind");
    const id = /^(.+)\.png$/.exec(c.req.param("file"))?.[1];
    if ((kind !== "lecture" && kind !== "place") || !id) return c.notFound();
    let og;
    try {
      ({ og } = await (kind === "lecture"
        ? publicClient.share.lecture({ id })
        : publicClient.share.place({ id })));
    } catch (e) {
      if (e instanceof ORPCError && (e.code === "NOT_FOUND" || e.code === "BAD_REQUEST")) {
        return c.notFound();
      }
      throw e;
    }
    const png = await options.og.get(kind, id, og);
    // URL berversi (?v=) tidak pernah berubah isinya; tanpa versi, periksa ulang sesekali.
    const current = c.req.query("v") === og.version;
    return c.body(png, 200, {
      "content-type": "image/png",
      "cache-control": current ? "public, max-age=31536000, immutable" : "public, max-age=600",
    });
  });

  // better-auth: Google sign-in, callback, session, sign-out.
  app.on(["GET", "POST"], "/api/auth/*", (c) => options.auth.handler(c.req.raw));

  // Tolak unggahan raksasa dari header saja, sebelum badannya dibaca. Prosedur tetap
  // memeriksa ukuran berkasnya sendiri.
  for (const path of ["/rpc/photo/upload", "/rpc/photo/proposeSpeaker"]) {
    app.use(path, async (c, next) => {
      if (Number(c.req.header("content-length") ?? 0) > PHOTO_REQUEST_LIMIT) {
        return c.json({ message: "Foto terlalu besar. Ukuran maksimal 1 MB." }, 413);
      }
      await next();
    });
  }

  // Nothing before this may read the request body, or oRPC answers 400.
  app.use("/rpc/*", async (c, next) => {
    const occurrence = await options.auth.api.getSession({ headers: c.req.raw.headers });
    const user = occurrence ? userFromSession(occurrence.user, options.adminEmails) : null;
    const { matched, response } = await rpc.handle(c.req.raw, {
      prefix: "/rpc",
      context: { ...deps, user },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  });

  return app;
}
