import process from "node:process";
import { defineConfig } from "drizzle-kit";

// Loads DATABASE_URL from .env (built into Node, so no dotenv needed).
process.loadEnvFile();

const url = process.env["DATABASE_URL"];
if (!url) throw new Error("DATABASE_URL is not set");

export default defineConfig({
    dialect: "postgresql",
    schema: "./src/db/schema.ts",
    out: "./drizzle",
    dbCredentials: { url },
});
