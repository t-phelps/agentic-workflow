# agentic-workflow

Job application tracker. Fetches job-related emails from Gmail and stores them in Postgres; classifying them with the Claude API comes next. Strict TypeScript, run directly by Node 24's built-in type stripping (no build step).

## Layout

This is a pnpm workspace:

- `packages/db` (`@job-tracker/db`): Drizzle schema, migrations, Postgres client and repositories, shared by the apps
- `packages/types` (`@job-tracker/types`): TypeScript types shared by the apps, such as `Email`
- `apps/ingest` (`@job-tracker/ingest`): fetches emails from Gmail and saves them
- `apps/classification-and-extraction` (`@job-tracker/classification-and-extraction`): claims queued emails and classifies them with the Claude API

Each app wires its classes together with [awilix](https://github.com/jeffijoe/awilix) in `src/container.ts`. To add a class, take its dependencies as one constructor object, then add it to `Cradle` and the registrations there. Pure functions are imported directly, not registered.

Add a dependency to one package with `pnpm --filter @job-tracker/<name> add <package>`.

## Setup

```sh
pnpm install
cp .env.example .env    # then set DATABASE_URL to your Postgres connection string
pnpm db:migrate         # create the tables
```

You also need a Google OAuth client file saved as `credentials.json` in the project root. The first run opens a browser to sign in to Gmail.

## Scripts

Run these from the project root.

- `pnpm ingest`: fetch and store emails once
- `pnpm ingest:dev`: the same, rerunning when files change
- `pnpm typecheck`: type-check every package
- `pnpm lint`: type-check, then ESLint (`strictTypeChecked`)
- `pnpm lint:fix`: ESLint with autofix
- `pnpm format` / `pnpm format:check`: format with Prettier, or check formatting
- `pnpm db:generate`: create a migration in `packages/db/drizzle/` after changing `packages/db/src/schema.ts`
- `pnpm db:migrate`: apply pending migrations to the database
- `pnpm db:studio`: browse the database in Drizzle Studio

The ingest and `db:*` scripts load the root `.env` themselves, so `DATABASE_URL` must be set there.

## Filtering

What counts as a job email is set by the subject keywords and sender domains in `apps/ingest/src/filters.ts`.
