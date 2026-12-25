import type { Email } from "@job-tracker/types";
import type { gmail_v1 } from "googleapis";
import { toEmail } from "./message.mapper.ts";

// Largest page size messages.list allows.
const PAGE_SIZE = 500;
// How many messages.get requests run at once. googleapis retries 429 and 5xx
// responses itself (3 times, exponential backoff), so no manual sleep is needed.
const CONCURRENCY = 5;

export class GmailService {
    readonly #gmail: gmail_v1.Gmail;

    constructor({ gmail }: { gmail: gmail_v1.Gmail }) {
        this.#gmail = gmail;
    }

    async listMessageIds(query: string): Promise<string[]> {
        const messageIds: string[] = [];
        let pageToken: string | undefined;
        do {
            const res = (
                await this.#gmail.users.messages.list({
                    userId: "me",
                    maxResults: PAGE_SIZE,
                    q: query,
                    ...(pageToken === undefined ? {} : { pageToken }),
                })
            ).data;

            for (const { id } of res.messages ?? []) {
                if (id) messageIds.push(id);
            }
            pageToken = res.nextPageToken ?? undefined;
        } while (pageToken);
        return messageIds;
    }

    async getEmailsById(messageIds: string[]): Promise<Email[]> {
        const results: Email[] = [];
        for (let i = 0; i < messageIds.length; i += CONCURRENCY) {
            // Promise.all keeps results in input order, so emails stay in the same
            // order as messageIds.
            const batch = await Promise.all(
                messageIds
                    .slice(i, i + CONCURRENCY)
                    .map((id) => this.#fetchEmail(id)),
            );
            results.push(...batch);
        }
        return results;
    }

    async #fetchEmail(id: string): Promise<Email> {
        const res = await this.#gmail.users.messages.get({
            format: "full",
            userId: "me",
            id,
        });
        return toEmail(id, res.data);
    }
}
