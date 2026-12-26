import type { Transaction } from "../client.ts";
import { emails, type NewEmailRow } from "../schema.ts";

export class EmailRepository {
    /**
     * Saves emails, skipping ones already stored (same Gmail id), so re-running
     * is safe. Returns the ids of the newly inserted emails only.
     */
    async insertNew(tx: Transaction, rows: NewEmailRow[]): Promise<string[]> {
        const inserted = await tx
            .insert(emails)
            .values(rows)
            .onConflictDoNothing()
            .returning({ id: emails.id });
        return inserted.map((row) => row.id);
    }
}
