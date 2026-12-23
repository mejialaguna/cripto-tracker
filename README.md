# Cripto Tracker

Next 16 · React 19 · TypeScript (strict) · Tailwind 4 · Jest · ESLint + Prettier.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

To put the app online, follow [docs/deploy.md](docs/deploy.md).

## Scripts

| Command                     | What it does                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`               | Dev server (Turbopack)                                                                                                                          |
| `npm run build`             | Production build (validates env)                                                                                                                |
| `npm start`                 | Serve the production build                                                                                                                      |
| `npm run lint`              | ESLint                                                                                                                                          |
| `npm run lint:fix`          | ESLint with autofix                                                                                                                             |
| `npm run format`            | Prettier write                                                                                                                                  |
| `npm run typecheck`         | `tsc --noEmit`                                                                                                                                  |
| `npm test`                  | Jest (run once)                                                                                                                                 |
| `npm run test:watch`        | Jest watch                                                                                                                                      |
| `npm run check`             | typecheck + lint + test (pre-push gate)                                                                                                         |
| `npm run eval:chat`         | 28 graded questions to the real chat AI. About 1 cent on Haiku, from the daily cap visitors share; uses the database in `.env.local`            |
| `npm run report:preview`    | Writes one real daily report and prints it with its cost, without saving it. Paid from the daily cap; uses the database in `.env.local`         |
| `npm run predictor:preview` | Makes one real price guess and prints it with its cost, without saving it. Paid from the predictor's own cap; uses the database in `.env.local` |
| `npm run prices:update`     | Saves Claude's current prices from two public lists and shows those of the models in use. Free; uses the database in `.env.local`               |
| `npm run news:backfill`     | Adds the last 7 days of news to the database in `.env.local`; `-- 30` adds 30 days. Needs `VOYAGE_API_KEY`                                      |

## Conventions

- **Env vars**: add to `src/env.ts`, import `env` from there. Never read
  `process.env` directly. Client-exposed vars need the `NEXT_PUBLIC_` prefix.
- **Path alias**: `@/` → `src/`.
- **Tests** live next to the code as `*.test.tsx`.
