import process from "node:process";
import { defineConfig } from "drizzle-kit";

// Loads DATABASE_URL from the repo root .env (built into Node, so no dotenv
// needed). Relative to this package, which is where pnpm runs drizzle-kit.
process.loadEnvFile("../../.env");

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("DATABASE_URL is not set");

export default defineConfig({
    dialect: "postgresql",
    schema: "./src/schema.ts",
    out: "./drizzle",
    dbCredentials: { url },
});
