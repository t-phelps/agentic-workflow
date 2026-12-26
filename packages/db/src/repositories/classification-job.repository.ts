import { and, eq, lt, or } from "drizzle-orm";
import type { Transaction } from "../client.ts";
import {
    classificationJobs,
    emails,
    type ClassificationJob,
    type EmailRow,
} from "../schema.ts";

export interface ClaimedJob {
    readonly job: ClassificationJob;
    readonly email: EmailRow;
}

export interface ClaimOptions {
    readonly limit: number;
    readonly maxAttempts: number;
    /** "processing" jobs locked before this are assumed abandoned. */
    readonly staleBefore: Date;
}

export class ClassificationJobRepository {
    async enqueue(tx: Transaction, emailIds: string[]): Promise<void> {
        // Drizzle throws on an empty insert, which is what a run with no new mail gives.
        if (emailIds.length === 0) return;
        await tx
            .insert(classificationJobs)
            .values(emailIds.map((emailId) => ({ emailId })));
    }

    /**
     * Marks the next jobs as "processing" and returns them with their emails.
     * Attempts go up here, so a crash counts as an attempt.
     */
    async claimNext(
        tx: Transaction,
        options: ClaimOptions,
    ): Promise<ClaimedJob[]> {
        const rows = await this.#lockNext(tx, options);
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
    }

    async markDone(tx: Transaction, jobId: number): Promise<void> {
        await tx
            .update(classificationJobs)
            .set({ status: "done", completedAt: new Date(), lastError: null })
            .where(eq(classificationJobs.id, jobId));
    }

    async markFailed(
        tx: Transaction,
        jobId: number,
        error: string,
    ): Promise<void> {
        await tx
            .update(classificationJobs)
            .set({ status: "failed", lastError: error })
            .where(eq(classificationJobs.id, jobId));
    }

    /**
     * Selects and locks the next jobs, with their emails. The locks last until
     * `tx` ends; other workers skip locked rows instead of waiting for them.
     */
    async #lockNext(
        tx: Transaction,
        { limit, maxAttempts, staleBefore }: ClaimOptions,
    ): Promise<ClaimedJob[]> {
        return tx
            .select({ job: classificationJobs, email: emails })
            .from(classificationJobs)
            .innerJoin(emails, eq(classificationJobs.emailId, emails.id))
            .where(
                and(
                    lt(classificationJobs.attempts, maxAttempts),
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
            .limit(limit)
            .for("update", { of: classificationJobs, skipLocked: true });
    }
}
