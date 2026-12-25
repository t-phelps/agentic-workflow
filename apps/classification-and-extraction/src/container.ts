import { Anthropic } from "@anthropic-ai/sdk/client.js";
import {
    ClassificationJobRepository,
    createDb,
    type Db,
} from "@job-tracker/db";
import {
    asClass,
    asFunction,
    createContainer,
    type AwilixContainer,
    type Resolver,
} from "awilix";
import { ClassificationWorker } from "./classification.worker.ts";
import { ClassifierService } from "./classifier/classifier.service.ts";
import type { Config } from "./config.ts";

const CLAUDE_TIMEOUT_MS = 60 * 1000;

export interface Cradle {
    readonly db: Db;
    readonly anthropic: Anthropic;
    readonly classificationJobRepository: ClassificationJobRepository;
    readonly classifierService: ClassifierService;
    readonly classificationWorker: ClassificationWorker;
}

export function buildContainer(config: Config): AwilixContainer<Cradle> {
    // register() accepts anything, so `satisfies` is what catches a missing or
    // mistyped registration.
    const registrations = {
        db: asFunction(() => createDb(config.databaseUrl))
            .singleton()
            .disposer((db) => db.$client.end()),
        anthropic: asFunction(
            () => new Anthropic({ timeout: CLAUDE_TIMEOUT_MS }),
        ).singleton(),
        classificationJobRepository: asClass(
            ClassificationJobRepository,
        ).singleton(),
        classifierService: asClass(ClassifierService).singleton(),
        classificationWorker: asClass(ClassificationWorker).singleton(),
    } satisfies { [K in keyof Cradle]: Resolver<Cradle[K]> };

    return createContainer<Cradle>({ strict: true }).register(registrations);
}
