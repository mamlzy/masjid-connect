import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import { build, type InlineConfig, type Plugin } from "vite";

const ENTRY = fileURLToPath(new URL("../src/sw/index.ts", import.meta.url));

/**
 * Hand-written service worker (vite-plugin-pwa does not support TanStack Start SSR).
 * `src/sw/index.ts` is bundled on its own into one classic script:
 * - build: written to the client output dir as `sw.js`, after the client bundle;
 * - dev: served at `/sw.js`, rebuilt on each request (registered only with VITE_SW_DEV=true).
 * `MC_SW_VERSION` is a hash of the client bundle's file names, so each deploy installs a
 * new worker that precaches the new shell and drops the old caches.
 */
export function serviceWorker(): Plugin {
  return {
    name: "masjid-connect:service-worker",
    configureServer(server) {
      server.middlewares.use("/sw.js", (_req, res, next) => {
        bundle("dev")
          .then((code) => {
            res.setHeader("content-type", "text/javascript");
            res.setHeader("cache-control", "no-store");
            res.end(code);
          })
          .catch(next);
      });
    },
    async writeBundle(options, output) {
      if (this.environment.name !== "client" || !options.dir) return;
      const version = createHash("sha256")
        .update(Object.keys(output).toSorted().join("\n"))
        .digest("hex")
        .slice(0, 12);
      await bundle(version, options.dir);
    },
  };
}

function config(version: string, outDir?: string): InlineConfig {
  return {
    configFile: false,
    logLevel: "warn",
    publicDir: false,
    define: { MC_SW_VERSION: JSON.stringify(version) },
    build: {
      write: Boolean(outDir),
      outDir,
      emptyOutDir: false,
      copyPublicDir: false,
      minify: true,
      lib: { entry: ENTRY, formats: ["es"], fileName: () => "sw.js" },
    },
  };
}

async function bundle(version: string, outDir?: string): Promise<string> {
  const result = await build(config(version, outDir));
  const outputs = Array.isArray(result) ? result : [result];
  for (const out of outputs) {
    if (!("output" in out)) continue;
    const chunk = out.output.find((o) => o.type === "chunk" && o.isEntry);
    if (chunk && chunk.type === "chunk") return chunk.code;
  }
  throw new Error("service worker: no output chunk");
}
