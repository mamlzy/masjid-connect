import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import { serviceWorker } from "./vite/service-worker.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    resolve: { tsconfigPaths: true },
    server: { port: Number(env.WEB_PORT ?? 3000), strictPort: true },
    // The WebP WASM encoder (the Safari fallback) looks up its .wasm file relative to its module.
    optimizeDeps: { exclude: ["@jsquash/webp"] },
    plugins: [tailwindcss(), tanstackStart(), viteReact(), serviceWorker()],
  };
});
