import type { Email } from "@job-tracker/types";
import type { gmail_v1 } from "googleapis";
import { convert } from "html-to-text";

// Extracted headers we care about storing
const HEADERS = ["from", "subject"] as const;

type HeaderName = (typeof HEADERS)[number];

function isHeaderName(name: string): name is HeaderName {
    return (HEADERS as readonly string[]).includes(name);
}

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
export function toEmail(id: string, message: gmail_v1.Schema$Message): Email {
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
