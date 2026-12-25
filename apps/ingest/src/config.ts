import path from "node:path";
import process from "node:process";

export interface Config {
    readonly databaseUrl: string;
    readonly credentialsPath: string;
}

export function loadConfig(): Config {
    const databaseUrl = process.env["DATABASE_URL"];
    if (!databaseUrl) throw new Error("DATABASE_URL is not set");
    return {
        databaseUrl,
        // The credentials file lives in the repo root, whatever directory this runs from.
        credentialsPath: path.join(
            import.meta.dirname,
            "../../../credentials.json",
        ),
    };
}
