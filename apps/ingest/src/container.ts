import { authenticate } from "@google-cloud/local-auth";
import {
    ClassificationJobRepository,
    createDb,
    EmailRepository,
    type Db,
} from "@job-tracker/db";
import {
    asClass,
    asFunction,
    asValue,
    createContainer,
    type AwilixContainer,
    type Resolver,
} from "awilix";
import { google, type gmail_v1 } from "googleapis";
import type { Config } from "./config.ts";
import { GmailService } from "./gmail/gmail.service.ts";
import { IngestService } from "./ingest.service.ts";

// The scope for reading Gmail.
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];

export interface Cradle {
    readonly db: Db;
    readonly gmail: gmail_v1.Gmail;
    readonly gmailService: GmailService;
    readonly emailRepository: EmailRepository;
    readonly classificationJobRepository: ClassificationJobRepository;
    readonly ingestService: IngestService;
}

/** Async because awilix resolves synchronously, so Gmail must sign in first. */
export async function buildContainer(
    config: Config,
): Promise<AwilixContainer<Cradle>> {
    const auth = await authenticate({
        scopes: SCOPES,
        keyfilePath: config.credentialsPath,
    });

    // register() accepts anything, so `satisfies` is what catches a missing or
    // mistyped registration.
    const registrations = {
        db: asFunction(() => createDb(config.databaseUrl))
            .singleton()
            .disposer((db) => db.$client.end()),
        // The client keeps `auth` and uses it for every call made with it.
        gmail: asValue(google.gmail({ version: "v1", auth })),
        gmailService: asClass(GmailService).singleton(),
        emailRepository: asClass(EmailRepository).singleton(),
        classificationJobRepository: asClass(
            ClassificationJobRepository,
        ).singleton(),
        ingestService: asClass(IngestService).singleton(),
    } satisfies { [K in keyof Cradle]: Resolver<Cradle[K]> };

    return createContainer<Cradle>({ strict: true }).register(registrations);
}
