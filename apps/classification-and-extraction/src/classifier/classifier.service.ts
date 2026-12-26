import type { Anthropic } from "@anthropic-ai/sdk/client.js";
import type { EmailRow } from "@job-tracker/db/schema";
import {
    classificationFormat,
    type Classification,
} from "./classification.schema.ts";
import { SYSTEM_PROMPT } from "./system-prompt.ts";

export class ClassifierService {
    readonly #anthropic: Anthropic;

    constructor({ anthropic }: { anthropic: Anthropic }) {
        this.#anthropic = anthropic;
    }

    async classify(email: EmailRow): Promise<Classification> {
        const message = await this.#anthropic.messages.parse({
            model: "claude-haiku-5-5",
            max_tokens: 5000,
            system: SYSTEM_PROMPT,
            messages: [
                {
                    role: "user",
                    // The schema resolves relative dates from the received date.
                    content: `From: ${email.from ?? ""}\nReceived: ${email.receivedAt?.toISOString() ?? "unknown"}\nSubject: ${email.subject ?? ""}\n\n${email.body ?? ""}`,
                },
            ],
            output_config: {
                format: classificationFormat,
            },
        });
        // Anything else (refusal, max_tokens) means the answer isn't usable.
        if (message.stop_reason !== "end_turn") {
            throw new Error(`Claude stopped: ${String(message.stop_reason)}`);
        }
        if (message.parsed_output === null) {
            throw new Error("Claude returned no classification");
        }
        return message.parsed_output;
    }
}
