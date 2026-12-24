import process from "node:process";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.ts";

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("DATABASE_URL is not set");

// drizzle() makes its own pg connection pool from the URL. Passing `schema`
// enables the relational query API (db.query.<table>).
export const db = drizzle({ connection: url, schema });

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Query operators, re-exported so the apps don't need their own drizzle-orm
// dependency.
export { and, eq, gt, lt, or } from "drizzle-orm";
