import { integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// One row per Gmail message. Columns mirror the Email interface in
// packages/types/src/email.ts; everything except id is nullable, as it is optional there.
export const emails = pgTable("emails", {
    // Gmail's own message id, not auto-incremented. Being the primary key makes
    // it unique, so re-running the fetch can skip emails already stored.
    id: text("id").primaryKey(),
    threadId: text("thread_id"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    // Raw From header, e.g. `Jane <jane@acme.com>`.
    from: text("from"),
    subject: text("subject"),
    body: text("body"),
    attachments: text("attachments"),
});

// Exported so drizzle-kit includes the CREATE TYPE in the migration.
export const jobStatus = pgEnum("job_status", [
    "pending",
    "processing",
    "done",
    "failed",
]);

// Work queue between ingest and the classifier. emailId is not unique, so an
// email can be queued again to reclassify it.
export const classificationJobs = pgTable("classification_jobs", {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    emailId: text("email_id")
        .notNull()
        .references(() => emails.id),
    status: jobStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    // When a worker claimed the job, so a crashed worker's jobs can be reclaimed.
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
});

/**
 *
 * Types
 *
 */
export type ClassificationJob = typeof classificationJobs.$inferSelect;
export type NewClassificationJob = typeof classificationJobs.$inferInsert;
export type EmailRow = typeof emails.$inferSelect;
export type NewEmailRow = typeof emails.$inferInsert;
