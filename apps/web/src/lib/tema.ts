import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@workspace/api";

export type ProfilSaya = NonNullable<InferRouterOutputs<AppRouter>["profil"]["saya"]>;
export type Tema = ProfilSaya["tema"];

/** Class on <html> that forces a theme; "sistem" leaves it to prefers-color-scheme. */
export function kelasTema(tema: Tema | undefined): string | undefined {
  if (tema === "terang") return "light";
  if (tema === "gelap") return "dark";
  return undefined;
}
