import { createAuthClient } from "better-auth/react";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

/**
 * better-auth client for login/logout only. Everything else (profile, session data)
 * goes through oRPC (`orpc.profile.*`). It sends cookies to the API origin.
 */
export const authClient = createAuthClient({ baseURL: API_URL });

/**
 * Go to Google. Callback URLs must be absolute web URLs (the API trusts only this origin).
 * `returnTo` is the path to return to after login (default: Profile).
 */
export function signInWithGoogle(returnTo = "/profil") {
  const origin = window.location.origin;
  return authClient.signIn.social({
    provider: "google",
    callbackURL: `${origin}${returnTo.startsWith("/") ? returnTo : "/profil"}`,
    errorCallbackURL: `${origin}/profil?gagal=1`,
  });
}
