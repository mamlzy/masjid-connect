import { mkdirSync } from "node:fs";

import { serveStatic } from "@hono/node-server/serve-static";
import { createRouterClient, onError, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { BATAS_UKURAN_FOTO, router, type AppContext } from "@workspace/api";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { penggunaDariSesi, type AuthServer } from "./auth.ts";
import type { GambarOg } from "./og/gambar-og.ts";

export type Deps = Omit<AppContext, "pengguna">;

export interface AppOptions {
  webOrigin: string;
  auth: AuthServer;
  /** Lower-cased emails that get peran Admin. */
  adminEmails: string[];
  /** Gambar preview share dengan cache di disk. */
  og: GambarOg;
  /** Folder DiskPhotoStorage, disajikan sebagai file statis di `/foto/*`. */
  fotoDir: string;
}

/** Batas badan permintaan unggah foto: berkas plus sedikit ruang untuk isian lain. */
const BATAS_PERMINTAAN_FOTO = BATAS_UKURAN_FOTO + 64 * 1024;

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
  mkdirSync(options.fotoDir, { recursive: true });
  app.use(
    "/foto/*",
    serveStatic({
      root: options.fotoDir,
      rewriteRequestPath: (path) => path.replace(/^\/foto/, ""),
      onFound: (_path, c) => {
        c.header("cache-control", "public, max-age=31536000, immutable");
      },
    }),
  );

  // Gambar preview share (og:image), dibaca sebagai pengunjung anonim.
  const publik = createRouterClient(router, { context: () => ({ ...deps, pengguna: null }) });
  app.get("/og/:jenis/:berkas", async (c) => {
    const jenis = c.req.param("jenis");
    const id = /^(.+)\.png$/.exec(c.req.param("berkas"))?.[1];
    if ((jenis !== "kajian" && jenis !== "tempat") || !id) return c.notFound();
    let og;
    try {
      ({ og } = await (jenis === "kajian"
        ? publik.bagikan.kajian({ id })
        : publik.bagikan.tempat({ id })));
    } catch (e) {
      if (e instanceof ORPCError && (e.code === "NOT_FOUND" || e.code === "BAD_REQUEST")) {
        return c.notFound();
      }
      throw e;
    }
    const png = await options.og.ambil(jenis, id, og);
    // URL berversi (?v=) tidak pernah berubah isinya; tanpa versi, periksa ulang sesekali.
    const terkini = c.req.query("v") === og.versi;
    return c.body(png, 200, {
      "content-type": "image/png",
      "cache-control": terkini ? "public, max-age=31536000, immutable" : "public, max-age=600",
    });
  });

  // better-auth: Google sign-in, callback, session, sign-out.
  app.on(["GET", "POST"], "/api/auth/*", (c) => options.auth.handler(c.req.raw));

  // Tolak unggahan raksasa dari header saja, sebelum badannya dibaca. Prosedur tetap
  // memeriksa ukuran berkasnya sendiri.
  for (const jalur of ["/rpc/foto/unggah", "/rpc/foto/usulkanPemateri"]) {
    app.use(jalur, async (c, next) => {
      if (Number(c.req.header("content-length") ?? 0) > BATAS_PERMINTAAN_FOTO) {
        return c.json({ message: "Foto terlalu besar. Ukuran maksimal 1 MB." }, 413);
      }
      await next();
    });
  }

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
