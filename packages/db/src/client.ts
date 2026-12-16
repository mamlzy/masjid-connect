import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createDb(connectionString: string) {
  return drizzle({ client: new Pool({ connectionString }) });
}

export type Db = ReturnType<typeof createDb>;

/** A `db.transaction` transaction; it holds one connection, so its queries must run in order. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
