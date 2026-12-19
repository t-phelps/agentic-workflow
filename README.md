# agentic-workflow

Script that fetches job-related emails from Gmail and stores them in Postgres. Strict TypeScript, run directly by Node 24's built-in type stripping (no build step).

## Setup

```sh
pnpm install
cp .env.example .env    # then set DATABASE_URL to your Postgres connection string
pnpm db:migrate         # create the tables
```

You also need a Google OAuth client file saved as `credentials.json` in the project root. The first run opens a browser to sign in to Gmail.

## Scripts

- `pnpm dev`: run `src/index.ts` and rerun it when files change
- `pnpm start`: run once
- `pnpm lint`: type-check (`tsc --noEmit`), then ESLint (`strictTypeChecked`)
- `pnpm lint:fix`: ESLint with autofix
- `pnpm format` / `pnpm format:check`: format with Prettier, or check formatting
- `pnpm db:generate`: create a migration in `drizzle/` after changing `src/db/schema.ts`
- `pnpm db:migrate`: apply pending migrations to the database
- `pnpm db:studio`: browse the database in Drizzle Studio

`dev` and `start` load `.env` themselves, so `DATABASE_URL` must be set there.

## Filtering

What counts as a job email is set by the subject keywords and sender domains in `src/filters.ts`.
