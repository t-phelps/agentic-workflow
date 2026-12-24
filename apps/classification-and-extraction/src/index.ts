import process from "node:process";
import { Anthropic } from "@anthropic-ai/sdk/client.js";
import { and, db, eq, lt, or, type Transaction } from "@job-tracker/db";
import {
    classificationJobs,
    emails,
    type ClassificationJob,
} from "@job-tracker/db/schema";

// How many jobs one run claims, and how many Claude calls run at once.
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 3;
// A job still "processing" after this long is assumed to belong to a crashed
// worker. Must stay well above the longest a Claude call can take: the SDK
// retries twice, so about 3x CLAUDE_TIMEOUT_MS.
const STALE_AFTER_MS = 10 * 60 * 1000;
const CLAUDE_TIMEOUT_MS = 60 * 1000;

const client = new Anthropic({ timeout: CLAUDE_TIMEOUT_MS });

interface ClaimedJob {
    readonly job: ClassificationJob;
    readonly email: typeof emails.$inferSelect;
}

/**
 * Selects and locks the next jobs, with their emails. The locks last until
 * `tx` ends; other workers skip locked rows instead of waiting for them.
 */
async function fetchJobs(tx: Transaction): Promise<ClaimedJob[]> {
    const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
    return tx
        .select({ job: classificationJobs, email: emails })
        .from(classificationJobs)
        .innerJoin(emails, eq(classificationJobs.emailId, emails.id))
        .where(
            and(
                lt(classificationJobs.attempts, MAX_ATTEMPTS),
                or(
                    eq(classificationJobs.status, "pending"),
                    eq(classificationJobs.status, "failed"),
                    and(
                        eq(classificationJobs.status, "processing"),
                        lt(classificationJobs.lockedAt, staleBefore),
                    ),
                ),
            ),
        )
        .orderBy(classificationJobs.createdAt)
        .limit(BATCH_SIZE)
        .for("update", { of: classificationJobs, skipLocked: true });
}

/**
 * Marks the next jobs as "processing" and commits, so no transaction is open
 * while Claude runs. Attempts go up here, so a crash counts as an attempt.
 */
async function claimJobs(): Promise<ClaimedJob[]> {
    return db.transaction(async (tx) => {
        const rows = await fetchJobs(tx);
        for (const { job } of rows) {
            await tx
                .update(classificationJobs)
                .set({
                    status: "processing",
                    lockedAt: new Date(),
                    attempts: job.attempts + 1,
                })
                .where(eq(classificationJobs.id, job.id));
        }
        return rows;
    });
}

async function classifyEmail(email: ClaimedJob["email"]): Promise<string> {
    const message = await client.messages.create({
        model: "claude-haiku-5-5",
        max_tokens: 5000,
        // TODO: write the real prompt.
        system: "This is the system prompt",
        messages: [
            {
                role: "user",
                content: `From: ${email.from ?? ""}\nSubject: ${email.subject ?? ""}\n\n${email.body ?? ""}`,
            },
        ],
    });
    // Anything else (refusal, max_tokens) means the answer isn't usable.
    if (message.stop_reason !== "end_turn") {
        throw new Error(`Claude stopped: ${String(message.stop_reason)}`);
    }
    return message.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("");
}

/** Saves each job's outcome. Runs after every Claude call has finished. */
async function saveResults(
    jobs: ClaimedJob[],
    results: PromiseSettledResult<string>[],
): Promise<void> {
    await db.transaction(async (tx) => {
        for (const [i, { job }] of jobs.entries()) {
            const result = results[i];
            if (!result) continue;

            if (result.status === "fulfilled") {
                // TODO: save the result here, in the same transaction as "done".
                console.log(`Job ${String(job.id)}: ${result.value}`);
                await tx
                    .update(classificationJobs)
                    .set({
                        status: "done",
                        completedAt: new Date(),
                        lastError: null,
                    })
                    .where(eq(classificationJobs.id, job.id));
            } else {
                console.error(`Job ${String(job.id)} failed:`, result.reason);
                await tx
                    .update(classificationJobs)
                    .set({ status: "failed", lastError: String(result.reason) })
                    .where(eq(classificationJobs.id, job.id));
            }
        }
    });
}

async function processJobs(): Promise<void> {
    const jobs = await claimJobs();
    console.log(`Claimed ${String(jobs.length)} jobs`);
    if (jobs.length === 0) return;

    // allSettled, so one failed call doesn't affect the other jobs.
    const results = await Promise.allSettled(
        jobs.map(({ email }) => classifyEmail(email)),
    );
    await saveResults(jobs, results);
}

try {
    await processJobs();
} catch (error: unknown) {
    console.error(error);
    process.exitCode = 1;
} finally {
    // drizzle's pg pool keeps Node running until it's closed.
    await db.$client.end();
}
