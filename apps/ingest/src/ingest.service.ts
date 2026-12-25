import type {
    ClassificationJobRepository,
    Db,
    EmailRepository,
} from "@job-tracker/db";
import { JOB_EMAIL_QUERY } from "./filters.ts";
import type { GmailService } from "./gmail/gmail.service.ts";

interface Dependencies {
    readonly db: Db;
    readonly gmailService: GmailService;
    readonly emailRepository: EmailRepository;
    readonly classificationJobRepository: ClassificationJobRepository;
}

export class IngestService {
    readonly #db: Db;
    readonly #gmail: GmailService;
    readonly #emails: EmailRepository;
    readonly #jobs: ClassificationJobRepository;

    constructor({
        db,
        gmailService,
        emailRepository,
        classificationJobRepository,
    }: Dependencies) {
        this.#db = db;
        this.#gmail = gmailService;
        this.#emails = emailRepository;
        this.#jobs = classificationJobRepository;
    }

    /** Fetches job-related emails and queues the new ones for classification. */
    async run(): Promise<void> {
        const messageIds = await this.#gmail.listMessageIds(JOB_EMAIL_QUERY);
        console.log(`Found ${String(messageIds.length)} messages`);
        if (messageIds.length === 0) return;

        const emails = await this.#gmail.getEmailsById(messageIds);
        console.log(`Fetched ${String(emails.length)} emails`);

        // One transaction, so an email is never saved without its job.
        await this.#db.transaction(async (tx) => {
            const newIds = await this.#emails.insertNew(tx, emails);
            await this.#jobs.enqueue(tx, newIds);
        });
    }
}
