import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { serviceWorker } from "./vite/service-worker.ts";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const isStaging = mode === "staging";

  const defaultPort = isStaging ? 3100 : 3000;

  return {
    resolve: {
      tsconfigPaths: true,
    },

    server: {
      host: "0.0.0.0",
      port: Number(env.WEB_PORT ?? defaultPort),
      strictPort: true,
    },

    preview: {
      host: "0.0.0.0",
      port: Number(env.WEB_PORT ?? defaultPort),
      strictPort: true,
    },

    optimizeDeps: {
      exclude: ["@jsquash/webp"],
    },

    plugins: [
      tailwindcss(),
      tanstackStart(),
      viteReact(),
      serviceWorker(),
    ],
  };
});
