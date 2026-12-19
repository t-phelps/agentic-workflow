# agentic-workflow

Script for extracting emails from Google. Strict TypeScript, run directly by Node 24's built-in type stripping (no build step, no runtime dependencies).

## Setup

```sh
pnpm install
```

## Scripts

- `pnpm dev`: run `src/index.ts` and rerun it when files change
- `pnpm start`: run once
- `pnpm lint`: type-check (`tsc --noEmit`), then ESLint (`strictTypeChecked`)
- `pnpm lint:fix`: ESLint with autofix
