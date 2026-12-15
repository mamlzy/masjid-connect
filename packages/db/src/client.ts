import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export function createDb(connectionString: string) {
  return drizzle({ client: new Pool({ connectionString }) });
}

export type Db = ReturnType<typeof createDb>;
