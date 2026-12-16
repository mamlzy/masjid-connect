import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { InferRouterInputs, InferRouterOutputs, RouterClient } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { AppRouter } from "@workspace/api";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

const getLink = createIsomorphicFn()
  .server(
    () =>
      new RPCLink({
        url: `${process.env.API_INTERNAL_URL ?? API_URL}/rpc`,
        // SSR: forward only the cookie. Copying host etc. to another origin breaks routing.
        headers: () => {
          const cookie = getRequestHeader("cookie");
          return cookie ? { cookie } : {};
        },
      }),
  )
  .client(
    () =>
      new RPCLink({
        url: `${API_URL}/rpc`,
        fetch: (request, init) => globalThis.fetch(request, { ...init, credentials: "include" }),
      }),
  );

/** Typed straight from the router in packages/api; no runtime code is imported from it. */
export const client: RouterClient<AppRouter> = createORPCClient(getLink());

/** TanStack Query helpers: `useQuery(orpc.place.detail.queryOptions({ input }))`. */
export const orpc = createTanstackQueryUtils(client);

/** Output types per procedure: `Outputs["map"]["places"]`. */
export type Outputs = InferRouterOutputs<AppRouter>;

/** Input types per procedure: `Inputs["lecture"]["propose"]`. */
export type Inputs = InferRouterInputs<AppRouter>;
