import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };

export type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Makes a client with its own pg connection pool. The pool keeps Node running
 * until the caller closes it with `db.$client.end()`.
 */
export function createDb(url: string): Db {
    // Passing `schema` enables the relational query API (db.query.<table>).
    return drizzle({ connection: url, schema });
}
