import process from "node:process";

export interface Config {
    readonly databaseUrl: string;
}

export function loadConfig(): Config {
    const databaseUrl = process.env["DATABASE_URL"];
    if (!databaseUrl) throw new Error("DATABASE_URL is not set");
    return { databaseUrl };
}
