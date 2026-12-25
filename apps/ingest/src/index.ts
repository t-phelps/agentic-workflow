import path from "node:path";
import process from "node:process";
import { authenticate } from "@google-cloud/local-auth";
import { db, type Transaction } from "@job-tracker/db";
import {
    classificationJobs,
    emails,
    type NewClassificationJob,
} from "@job-tracker/db/schema";
import type { Email } from "@job-tracker/types";
import { google } from "googleapis";
import type { Auth, gmail_v1 } from "googleapis";
import { convert } from "html-to-text";
import { queryBySender, queryBySubject } from "./filters.ts";

// The scope for reading Gmail.
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];
// The credentials file lives in the repo root, whatever directory this runs from.
const CREDENTIALS_PATH = path.join(
    import.meta.dirname,
    "../../../credentials.json",
);
// Gmail search query. An email matches if its subject has a keyword OR it comes
// from one of the sender domains, so recruiters writing from their own company
// domain are still caught.
const QUERY = `subject:(${queryBySubject()}) OR from:(${queryBySender()})`;
// Largest page size messages.list allows.
const PAGE_SIZE = 500;
// How many messages.get requests run at once. googleapis retries 429 and 5xx
// responses itself (3 times, exponential backoff), so no manual sleep is needed.
const CONCURRENCY = 5;
// Extracted headers we care about storing
const HEADERS = ["from", "subject"] as const;

/**
 * Recursive functions for finding parts nested within a google message response `full`
 */
function findPart(
    part: gmail_v1.Schema$MessagePart | undefined,
    mime: string,
): gmail_v1.Schema$MessagePart | undefined {
    if (!part) return undefined;
    // Skip parts with a filename: those are attachments (e.g. an attached .txt),
    // not the message body.
    if (part.mimeType === mime && part.body?.data && !part.filename)
        return part;
    for (const child of part.parts ?? []) {
        const hit = findPart(child, mime);
        if (hit) return hit;
    }
    return undefined;
}

async function listMessageIds(
    gmail: gmail_v1.Gmail,
    query: string,
): Promise<string[]> {
    const messageIds: string[] = [];
    let pageToken: string | undefined;
    do {
        const res = (
            await gmail.users.messages.list({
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

type HeaderName = (typeof HEADERS)[number];

function isHeaderName(name: string): name is HeaderName {
    return (HEADERS as readonly string[]).includes(name);
}

/**
 * Picks the headers listed in HEADERS out of a message, in one pass.
 * Header names are case-insensitive, so keys are lowercased.
 */
function extractHeaders(
    headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
): Partial<Record<HeaderName, string>> {
    const result: Partial<Record<HeaderName, string>> = {};
    for (const { name, value } of headers ?? []) {
        const key = name?.toLowerCase();
        if (key && value && isHeaderName(key)) result[key] = value;
    }
    return result;
}

/**
 * Finds the message's text body and returns it as readable plain text, or
 * undefined if it has no text part.
 */
function extractBody(
    payload: gmail_v1.Schema$MessagePart | undefined,
): string | undefined {
    // Parts can be nested (e.g. multipart/mixed > multipart/alternative >
    // text/plain when there's an attachment), so search the whole tree.
    // findPart also checks the payload itself, which covers single-part
    // emails. Prefer text/plain, but HTML-only emails (common for marketing
    // mail) only have a text/html part.
    const textPart =
        findPart(payload, "text/plain") ?? findPart(payload, "text/html");
    if (!textPart?.body?.data) return undefined;

    const decoded = Buffer.from(textPart.body.data, "base64url").toString(
        "utf-8",
    );
    // Only HTML needs converting; plain text is already readable.
    return textPart.mimeType === "text/html" ? convert(decoded) : decoded;
}

/** Maps a Gmail message (fetched with format "full") to an Email. */
function toEmail(id: string, message: gmail_v1.Schema$Message): Email {
    const { from, subject } = extractHeaders(message.payload?.headers);
    // Keep the email even without a text body (e.g. all content is in an
    // attachment): sender, subject and date are still useful.
    const body = extractBody(message.payload ?? undefined);
    if (body === undefined) console.log(`No body: ${id}`);

    return {
        id,
        threadId: message.threadId ?? undefined,
        // internalDate is milliseconds since the epoch, as a string.
        receivedAt: message.internalDate
            ? new Date(Number(message.internalDate))
            : undefined,
        from,
        subject,
        body,
    };
}

async function fetchEmail(gmail: gmail_v1.Gmail, id: string): Promise<Email> {
    const res = await gmail.users.messages.get({
        format: "full",
        userId: "me",
        id,
    });
    return toEmail(id, res.data);
}

async function getEmailsById(
    messageIds: string[],
    gmail: gmail_v1.Gmail,
): Promise<Email[]> {
    const results: Email[] = [];
    for (let i = 0; i < messageIds.length; i += CONCURRENCY) {
        // Promise.all keeps results in input order, so emails stay in the same
        // order as messageIds.
        const batch = await Promise.all(
            messageIds
                .slice(i, i + CONCURRENCY)
                .map((id) => fetchEmail(gmail, id)),
        );
        results.push(...batch);
    }
    return results;
}

// Emails already stored (same Gmail id) are skipped, so re-running is safe.
// No try/catch here: a failed insert propagates to the top-level .catch, which
// logs it and sets the exit code.
// Returns the ids of the newly inserted emails only.
async function saveEmails(
    emailList: Email[],
    tx: Transaction,
): Promise<string[]> {
    const rows = await tx
        .insert(emails)
        .values(emailList)
        .onConflictDoNothing()
        .returning({ id: emails.id });
    return rows.map((row) => row.id);
}

async function createJob(emailIds: string[], tx: Transaction): Promise<void> {
    // Drizzle throws on an empty insert, which is what a run with no new mail gives.
    if (emailIds.length === 0) return;
    await tx
        .insert(classificationJobs)
        .values(mapEmailIdsToClassificationJobs(emailIds));
}

function mapEmailIdsToClassificationJobs(
    emailIds: string[],
): NewClassificationJob[] {
    return emailIds.map((emailId) => ({ emailId, status: "pending" }));
}

async function getEmails(): Promise<void> {
    // Authenticate with Google and get an authorized client.
    const auth: Auth.OAuth2Client = await authenticate({
        scopes: SCOPES,
        keyfilePath: CREDENTIALS_PATH,
    });

    // The client keeps `auth` and uses it for every call made with it.
    const gmail: gmail_v1.Gmail = google.gmail({ version: "v1", auth });

    const messageIds = await listMessageIds(gmail, QUERY);
    console.log(`Found ${String(messageIds.length)} messages`);
    if (messageIds.length === 0) return;

    const emailList = await getEmailsById(messageIds, gmail);
    console.log(`Fetched ${String(emailList.length)} emails`);

    // One transaction, so an email is never saved without its job.
    await db.transaction(async (tx) => {
        const newIds = await saveEmails(emailList, tx);
        await createJob(newIds, tx);
    });
}

try {
    await getEmails();
} catch (error: unknown) {
    console.error(error);
    process.exitCode = 1;
} finally {
    // drizzle's pg pool keeps Node running until it's closed.
    await db.$client.end();
}
