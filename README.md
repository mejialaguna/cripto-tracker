# Cripto Tracker

Live prices for six coins, an AI that answers questions about them, a daily report,
and an open test of whether anyone can guess the next hour.

**Live site:** https://cripto-tracker-pi.vercel.app

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img alt="The home page: six coin cards, each with its price, its 24-hour change and a graph" src="docs/images/home-light.png">
</picture>

## What it does

| Page           | What you see                                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`            | Bitcoin, Ethereum, Solana, Tether, BNB and XRP over the last 24 hours. New prices come about once a minute. Drag across a graph to see older ones. |
| `/coin/BTC`    | 7, 30 or 90 days of one coin, and a guess for its next hour                                                                                        |
| `/predictions` | How often each model was right, beside simple rules such as "same direction as the last hour"                                                      |
| `/report`      | A short market report, written by AI once a day                                                                                                    |
| `/ask`         | A chat that looks up the site's own prices, scores and recent crypto headlines                                                                     |

The site has a light and a dark mode. It follows the device until the visitor picks one.

## How it works

```mermaid
flowchart LR
  S[Outside scheduler] -->|every hour| C[Save prices]
  S -->|every hour| N[Collect news]
  S -->|every day| R[Write report]
  C --> DB[(Neon Postgres)]
  N --> DB
  R --> DB
  C --> P[Score old guesses, make new ones]
  P --> DB
  DB --> W[Pages]
  DB --> A[Chat]
  CG[CoinGecko live prices] -->|shown, never saved| W
```

- **One series of hourly prices feeds everything.** Daily and weekly numbers are computed
  from it and never saved. Missing hours stay missing; the app does not fill them in.
- **The predictions are an experiment, not a promise.** Every guess is saved before its
  hour comes and scored after it. Two models run beside three simple rules: a logistic
  regression that trains again each hour, and an AI model. Both are only on trial
  (`shadow`) until they beat the simple rules for a coin. The plan and its rules are in
  [docs/prediction-experiment.md](docs/prediction-experiment.md).
- **The AI does no math.** The chat is a LangChain agent with read-only tools, and the
  report is a LangGraph graph. The app computes the numbers, and a report whose prices or
  percents are not in the data is not saved.
- **AI spending has a hard limit.** Each AI call reserves its highest possible cost in the
  database before it starts. Visitors' features share one daily limit ($2 by default), and
  the hourly predictor has its own ($2 by default).
- **News search works by meaning.** Headlines come from
  [The GDELT Project](https://www.gdeltproject.org/), and pgvector finds the closest ones.

## Built with

Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, Drizzle on Neon
Postgres with pgvector, LangChain and LangGraph with Claude, Voyage AI embeddings, Jest.
It runs on Vercel.

## Run it on your computer

You need a [Neon](https://neon.tech) database.

```bash
npm install
cp .env.example .env.local   # then set DATABASE_URL and CRON_SECRET
npm run db:migrate           # makes the tables
npm run dev
```

Open http://localhost:3000. A new database is empty, so fill it first:

1. `npm run db:backfill` adds 90 days of prices. It needs a free `COINGECKO_API_KEY`. You
   can skip it, but then the graphs start with one hour, and the coin pages have no guess
   until there is enough history.
2. Call the jobs. Online, a scheduler does this; on your computer nothing does. With the
   server running, replace `<job>` with a name from the table:

   ```bash
   curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/cron/<job>
   ```

| Job       | Fills                                                                        | Needs                                                          |
| --------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `collect` | The price of this hour, and the guesses on `/predictions` and the coin pages | Nothing. With `ANTHROPIC_API_KEY` it also pays for an AI guess |
| `report`  | `/report`, a short time after the call                                       | `ANTHROPIC_API_KEY`; costs a few cents                         |
| `news`    | The news search, with the last 3 hours; `npm run news:backfill` adds 7 days  | `VOYAGE_API_KEY`                                               |

The other keys are optional, and each turns something on:

| Variable            | Turns on                                             |
| ------------------- | ---------------------------------------------------- |
| `COINGECKO_API_KEY` | Live prices and the backfill; `collect` uses it too  |
| `ANTHROPIC_API_KEY` | The chat, the daily report and the hourly AI guesses |
| `VOYAGE_API_KEY`    | The news search                                      |

[.env.example](.env.example) explains every setting. To put the app online, follow
[docs/deploy.md](docs/deploy.md).

## Commands

| Command              | What it does                             |
| -------------------- | ---------------------------------------- |
| `npm run dev`        | Dev server                               |
| `npm run build`      | Production build; fails on invalid env   |
| `npm start`          | Serve the production build               |
| `npm run check`      | Type check, lint and tests; run it first |
| `npm run lint:fix`   | ESLint with autofix                      |
| `npm test`           | Jest, once                               |
| `npm run test:watch` | Jest, again after each change            |

These use the database that `DATABASE_URL` in `.env.local` points at:

| Command                     | What it does                                                                               | Cost                                       |
| --------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `npm run db:migrate`        | Applies the migrations                                                                     | Free                                       |
| `npm run db:backfill`       | Adds 90 days of hourly prices                                                              | Free                                       |
| `npm run news:backfill`     | Adds the last 7 days of news; `-- 30` adds 30 days                                         | Voyage tokens, from the shared daily limit |
| `npm run prices:update`     | Saves Claude's current prices, which the spending limit needs                              | Free                                       |
| `npm run predict:backtest`  | Tries the simple rules on past hours; only reads                                           | Free                                       |
| `npm run predict:model`     | Tries the logistic model on past hours; only reads                                         | Free                                       |
| `npm run predict:inputs`    | Tries more inputs for the logistic model on past hours; only reads                         | Free                                       |
| `npm run eval:chat`         | Asks the real chat AI 30 questions and grades the answers                                  | About 2 cents, from the shared daily limit |
| `npm run report:preview`    | Writes one real report and prints it with its cost, without saving the report              | From the shared daily limit                |
| `npm run predictor:preview` | Makes two real AI guesses and a review, and prints them with the cost, without saving them | From the predictor's own limit             |

After a change to `src/lib/db/schema.ts`, `npm run db:generate` writes the migration.

## Conventions

- **Settings:** add them to `src/env.ts` and import `env` from there. App code never reads
  `process.env`. Names that the browser may see start with `NEXT_PUBLIC_`.
- **Path alias:** `@/` is `src/`.
- **Tests** sit next to the code as `*.test.ts` or `*.test.tsx`.
- **Colors** are the tokens in `src/app/globals.css`. Each has a light and a dark value.

Prices by [CoinGecko](https://www.coingecko.com). Nothing here is financial advice.
