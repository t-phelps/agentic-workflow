import path from "node:path";
import process from "node:process";
import { authenticate } from "@google-cloud/local-auth";
import { google } from "googleapis";
import type { Auth, gmail_v1 } from "googleapis";
import { convert } from "html-to-text";

// The scope for reading Gmail.
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];
// The path to the credentials file.
const CREDENTIALS_PATH = path.join(process.cwd(), "credentials.json");
// Gmail search query. `before:` is exclusive, and dates are in Pacific time.
const QUERY = "after:2026/12/16 before:2026/12/18";
// Largest page size messages.list allows.
const PAGE_SIZE = 500;
// How many messages.get requests run at once. googleapis retries 429 and 5xx
// // responses itself (3 times, exponential backoff), so no manual sleep is needed.
const CONCURRENCY = 5;
/**
 * Lists the IDs of every message matching `query`, following page tokens.
 */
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

async function getEmails(): Promise<void> {
    // Authenticate with Google and get an authorized client.
    const auth: Auth.OAuth2Client = await authenticate({
        scopes: SCOPES,
        keyfilePath: CREDENTIALS_PATH,
    });

    // The client keeps `auth` and uses it for every call made with it.
    const gmail: gmail_v1.Gmail = google.gmail({ version: "v1", auth });

    // todo put this into a DI service maybe googleProvider
    const messageIds = await listMessageIds(gmail, QUERY);
    console.log(`Found ${String(messageIds.length)} messages`);
    if (messageIds.length === 0) return;

    // todo put this into DI service and only grab the body if **QUERY** from google api can be filtered on something we care about ex: "from:*@workday.com OR subject:Interview"
    // slice() handles the last, shorter batch when length isn't a multiple of CONCURRENCY.
    for (let i = 0; i < messageIds.length; i += CONCURRENCY) {
        await Promise.all(
            messageIds.slice(i, i + CONCURRENCY).map(async (id) => {
                // Use format 'full', not 'raw'. 'raw' returns the email exactly as sent, so
                // the decoded text still has its MIME encoding (quoted-printable =3D, =09,
                // soft line breaks) and boundaries, which we'd have to parse ourselves.
                // 'full' splits the email into parts and strips that encoding, so each
                // part's body.data only needs a base64url decode.
                const res = (
                    await gmail.users.messages.get({
                        format: "full",
                        userId: "me",
                        id,
                    })
                ).data;

                // Multipart emails keep the text in parts; single-part emails keep it in
                // payload.body.data. Prefer text/plain, but HTML-only emails (common for
                // marketing mail) only have a text/html part.
                const parts = res.payload?.parts ?? [];
                const textPart =
                    parts.find((p) => p.mimeType === "text/plain") ??
                    parts.find((p) => p.mimeType === "text/html");
                const data = textPart?.body?.data ?? res.payload?.body?.data;
                if (data == null) return;

                const body = convert(
                    Buffer.from(data, "base64url").toString("utf-8"),
                );
                console.log(body);
            }),
        );
    }
}
await getEmails().catch((error: unknown) => {
    console.error(error);
});
