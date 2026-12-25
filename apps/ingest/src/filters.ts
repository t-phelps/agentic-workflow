// What counts as a job-related email. Edit these lists to tune the filter.

// Words or phrases to look for in the subject line. Case doesn't matter.
export const SUBJECT_KEYWORDS = [
    "interview",
    "application",
    "applied",
    "applying",
    "offer",
    "assessment",
    "next steps",
] as const;

// Domains used by applicant tracking systems and job boards. A sender matches
// if its address is on this domain or any subdomain of it
// (e.g. "myworkday.com" also matches "acme.myworkday.com").
export const SENDER_DOMAINS = [
    "myworkday.com",
    "myworkdayjobs.com",
    "workday.com",
    "greenhouse.io",
    "greenhouse-mail.io",
    "lever.co",
    "ashbyhq.com",
    "smartrecruiters.com",
    "icims.com",
    "jobvite.com",
    "taleo.net",
    "workablemail.com",
    "bamboohr.com",
] as const;

function queryBySubject(): string {
    // Quote multi-word phrases so Gmail matches them as a phrase, not as
    // separate words.
    return SUBJECT_KEYWORDS.map((k) => (k.includes(" ") ? `"${k}"` : k)).join(
        " OR ",
    );
}

function queryBySender(): string {
    return SENDER_DOMAINS.join(" OR ");
}

// Gmail search query. An email matches if its subject has a keyword OR it comes
// from one of the sender domains, so recruiters writing from their own company
// domain are still caught.
export const JOB_EMAIL_QUERY = `subject:(${queryBySubject()}) OR from:(${queryBySender()})`;
