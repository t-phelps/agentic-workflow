CREATE TABLE "emails" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text,
	"received_at" timestamp with time zone,
	"from" text,
	"subject" text,
	"body" text,
	"attachments" text
);
