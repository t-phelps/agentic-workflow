import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";

const schema = {
    type: "object",
    properties: {
        category: {
            type: "string",
            enum: [
                "application_received",
                "assessment",
                "interview_invite",
                "interview_confirmed",
                "rejection",
                "offer",
                "recruiter_outreach",
                "other_update",
                "not_job_related",
            ],
            description:
                "The main event in this email. interview_invite: asked to interview or pick a time. interview_confirmed: a specific time is set. offer: a job offer, not a promotion or sale. other_update: about an application but fits nothing else. not_job_related: marketing, newsletters, or non-job uses of words like 'application'.",
        },
        company: {
            type: ["string", "null"],
            description:
                "The hiring employer, not the applicant tracking system or job board (e.g. not Greenhouse or Workday, unless they are the employer). Null if not stated.",
        },
        job_title: {
            type: ["string", "null"],
            description:
                "The job title as written in the email. Null if not stated.",
        },
        interview: {
            anyOf: [
                {
                    type: "object",
                    properties: {
                        starts_at: {
                            type: ["string", "null"],
                            description:
                                "Confirmed start time in ISO 8601. Include a UTC offset only if the email states a timezone. Null if no time is confirmed.",
                        },
                        stage: {
                            type: ["string", "null"],
                            enum: [
                                "recruiter_screen",
                                "technical",
                                "behavioral",
                                "onsite",
                                "final",
                                "other",
                                null,
                            ],
                            description:
                                "The interview stage. Null if not stated.",
                        },
                    },
                    required: ["starts_at", "stage"],
                    additionalProperties: false,
                },
                { type: "null" },
            ],
            description:
                "Interview details. Null if the email is not about an interview.",
        },
        action_required: {
            type: ["string", "null"],
            description:
                "What the applicant must do next, as a short instruction. Null if nothing is needed.",
        },
        action_due_date: {
            type: ["string", "null"],
            format: "date",
            description:
                "Deadline for action_required as YYYY-MM-DD. Resolve relative dates from the email's received date. Null if no deadline is stated.",
        },
        summary: {
            type: "string",
            description: "One sentence summarizing the email.",
        },
        confidence: {
            type: "string",
            enum: ["high", "medium", "low"],
            description:
                "How sure you are of the category, company and job_title. high: the email states them clearly. medium: one needed interpretation. low: the email is ambiguous and a person should check it. A field that is null because the email doesn't state it does not lower confidence.",
        },
    },
    required: [
        "category",
        "company",
        "job_title",
        "interview",
        "action_required",
        "action_due_date",
        "summary",
        "confidence",
    ],
    additionalProperties: false,
} as const;

export const classificationFormat = jsonSchemaOutputFormat(schema);
// Derived from the schema, so the two can't drift apart.
export type Classification = ReturnType<typeof classificationFormat.parse>;
