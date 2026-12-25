import type {
    ClaimedJob,
    ClassificationJobRepository,
    Db,
} from "@job-tracker/db";
import type { Classification } from "./classifier/classification.schema.ts";
import type { ClassifierService } from "./classifier/classifier.service.ts";

// How many jobs one run claims, and how many Claude calls run at once.
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 3;
// A job still "processing" after this long is assumed to belong to a crashed
// worker. Must stay well above the longest a Claude call can take: the SDK
// retries twice, so about 3x CLAUDE_TIMEOUT_MS (in container.ts).
const STALE_AFTER_MS = 10 * 60 * 1000;

interface Dependencies {
    readonly db: Db;
    readonly classificationJobRepository: ClassificationJobRepository;
    readonly classifierService: ClassifierService;
}

export class ClassificationWorker {
    readonly #db: Db;
    readonly #jobs: ClassificationJobRepository;
    readonly #classifier: ClassifierService;

    constructor({
        db,
        classificationJobRepository,
        classifierService,
    }: Dependencies) {
        this.#db = db;
        this.#jobs = classificationJobRepository;
        this.#classifier = classifierService;
    }

    /** Claims one batch of jobs, classifies their emails and saves the outcomes. */
    async run(): Promise<void> {
        const jobs = await this.#claimJobs();
        console.log(`Claimed ${String(jobs.length)} jobs`);
        if (jobs.length === 0) return;

        // allSettled, so one failed call doesn't affect the other jobs.
        const results = await Promise.allSettled(
            jobs.map(({ email }) => this.#classifier.classify(email)),
        );
        await this.#saveResults(jobs, results);
    }

    /** Commits the claim, so no transaction is open while Claude runs. */
    async #claimJobs(): Promise<ClaimedJob[]> {
        return this.#db.transaction((tx) =>
            this.#jobs.claimNext(tx, {
                limit: BATCH_SIZE,
                maxAttempts: MAX_ATTEMPTS,
                staleBefore: new Date(Date.now() - STALE_AFTER_MS),
            }),
        );
    }

    /** Saves each job's outcome. Runs after every Claude call has finished. */
    async #saveResults(
        jobs: ClaimedJob[],
        results: PromiseSettledResult<Classification>[],
    ): Promise<void> {
        await this.#db.transaction(async (tx) => {
            for (const [i, { job }] of jobs.entries()) {
                const result = results[i];
                if (!result) continue;

                if (result.status === "fulfilled") {
                    // TODO: save the result here, in the same transaction as "done".
                    console.log(`Job ${String(job.id)}:`, result.value);
                    await this.#jobs.markDone(tx, job.id);
                } else {
                    console.error(
                        `Job ${String(job.id)} failed:`,
                        result.reason,
                    );
                    await this.#jobs.markFailed(
                        tx,
                        job.id,
                        String(result.reason),
                    );
                }
            }
        });
    }
}
