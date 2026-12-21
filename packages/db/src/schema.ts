import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// One row per Gmail message. Columns mirror the Email interface in
// apps/ingest/src/index.ts; everything except id is nullable, as it is optional there.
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
