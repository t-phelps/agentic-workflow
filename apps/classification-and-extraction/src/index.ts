import process from "node:process";
import { loadConfig } from "./config.ts";
import { buildContainer } from "./container.ts";

const container = buildContainer(loadConfig());

try {
    await container.cradle.classificationWorker.run();
} catch (error: unknown) {
    console.error(error);
    process.exitCode = 1;
} finally {
    // Closes the database pool, which would otherwise keep Node running.
    await container.dispose();
}
