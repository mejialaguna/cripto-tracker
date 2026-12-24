# Deploy

The app runs on Vercel, the data lives in Neon Postgres, and an outside scheduler
calls the collect route once an hour. Vercel's free plan runs its own cron jobs
only once a day, so it can't drive hourly collection.

## 1. Update the database

```bash
npm run db:migrate
```

This changes the database that `DATABASE_URL` in `.env.local` points at. The live
site will use the same one unless you create a second database in Neon.

## 2. Create the Vercel project

1. Push the code to GitHub and merge it to `main`.
2. In Vercel, choose **Add New → Project** and import `cripto-tracker`.
3. Add the environment variables **before** the first deploy. The build checks
   them and fails if a required one is missing.

| Variable                     | Required | Value                                         |
| ---------------------------- | -------- | --------------------------------------------- |
| `DATABASE_URL`               | yes      | Neon pooled connection string                 |
| `CRON_SECRET`                | yes      | New random value from `openssl rand -hex 32`  |
| `AI_DAILY_CAP_USD`           | no       | Max AI spend per UTC day; default 2, 0 is off |
| `AI_PREDICTOR_DAILY_CAP_USD` | no       | The same for the hourly predictor; default 2  |
| `AI_PREDICTOR_EFFORT`        | no       | `low`, `medium` or `high`; default `medium`   |
| `AI_VISITOR_DAILY_QUESTIONS` | no       | AI questions per visitor per day; default 10  |

No `NEXT_PUBLIC_` variable is needed. For the three AI limits, a blank value means 0;
leave the variable out to get the default.

`COINGECKO_API_KEY` (free) turns on the live prices of the home page; without it the
page shows the saved hourly prices. The hourly job uses it too: it works without a key,
but CoinGecko says that its keyless API is not for scheduled jobs. The site makes at
most 299 requests a day with the key (275 live, 24 hourly), and the free plan has 10,000
a month. The machine that runs the backfill needs it too.

4. Deploy, then open the site and check that the coin cards load.

## 3. Start the hourly job

Create a job in a scheduler such as [cron-job.org](https://cron-job.org):

- URL: `https://<your-site>/api/cron/collect`
- Method: `GET`
- Schedule: every hour, at minute 1
- Header: `Authorization: Bearer <CRON_SECRET>`

Run it once by hand. A good response has status 200, `"status":"success"`, and
`"predictions":"ok"`. A 401 means the header does not match `CRON_SECRET`.

Turn on failure emails in the scheduler. `npm run db:backfill` reaches back only
90 days, so a longer outage leaves a permanent gap.

## 4. Fill in history

```bash
npm run db:backfill
```

Do this after the hourly job has run once in the current hour, so that hour keeps
the price from its start.

## 5. Before adding an AI key

Set a monthly spend limit in the AI provider's own console. The daily cap in
`src/lib/ai/budget.ts` is the first guard, and the provider's limit is the backup
if that code has a bug.

Then add `ANTHROPIC_API_KEY` in Vercel and redeploy. That turns on the chat at
`/ask` and its link in the menu, and lets the daily report job run. Without
the key, all of them stay off and nothing calls an AI model.

The key also starts the Claude predictor: the hourly price job makes two requests
for all coins after it has answered, and saves the guesses as two shadow models for
`/predictions`. One is plain. The other also gets its own past guesses, what really
happened, and lessons that it writes for itself once a day; run `npm run db:migrate`
before you deploy it, because the lessons need the `predictor_lessons` table. In two
tests with Opus, at `medium` and `high` effort, both guesses together cost about 4
cents. That is about $1 a day with the review. The app also reserves about 40 cents
before each pair of guesses, so a cap of $1 stops them before the end of the day. To
see the cost, run `npm run predictor:preview`. When the cap is reached, there are no
more guesses until 00:00 UTC. The cap,
`AI_PREDICTOR_DAILY_CAP_USD`, is separate from `AI_DAILY_CAP_USD`, so the most the
site can spend in a day is the sum of both. `0` turns the predictor off.

Each question is limited to 4 model requests and 4,096 output tokens per request.
Each visitor gets `AI_VISITOR_DAILY_QUESTIONS` questions per UTC day. To turn the
AI off again, set both caps to 0 or remove the key, then redeploy.

## 6. Start the daily report job

Run `npm run db:migrate` first: the page `/report` needs the `daily_reports` table
with its `sources` column, so do it before you deploy this feature.

Create a second job in the scheduler:

- URL: `https://<your-site>/api/cron/report`
- Method: `GET`
- Schedule: every day at 00:05, 00:15 and 00:25 **UTC**, after the hourly price job
- Header: `Authorization: Bearer <CRON_SECRET>`

One report is written per UTC day. The first call answers 202 and writes the report
after it has answered, because writing can take longer than the scheduler waits.
Later calls answer 200 when the report is there and try again when it is not. After
two failed attempts the answer is 500, which triggers the scheduler's failure email.
The reason is in the Vercel log.

The report uses the same daily cap as the chat. To see a real report and its cost
without saving it, run `npm run report:preview`.

### Change a model

`AI_CHAT_MODEL` sets the Claude model of the chat (`claude-haiku-5-5` by default),
`AI_REPORT_MODEL` that of the report and `AI_PREDICTOR_MODEL` that of the predictor
(both `claude-opus-5-6` by default). A new predictor model starts with a new score;
the guesses of the old one stay on `/predictions`. `AI_PREDICTOR_EFFORT` (`low`,
`medium` or `high`; `medium` by default) sets how long the predictor thinks. A change
starts a new score too, and the learning predictor writes new lessons.

1. Set the new model in `.env.local` and run `npm run prices:update`. It must show a
   price for the model. The cap needs it, so a model without a price is refused.
2. Try it: `npm run eval:chat` for the chat, `npm run report:preview` for the report,
   `npm run predictor:preview` for the predictor. They cost money. The app asks for adaptive thinking and an effort level, so a model
   without these fails here.
3. Set the same model in Vercel and redeploy.

The report job updates the prices once a day, before it writes. They come from the
public lists of LiteLLM and OpenRouter, and a price is saved only when both agree.
Otherwise the last saved price stays, and the Vercel log says so. The tables come
from `npm run db:migrate`, which must run before you deploy.

## 7. Turn on the news search

The chat can search crypto headlines. They come from the free article lists of
[The GDELT Project](https://www.gdeltproject.org/), and Voyage AI turns them into
embeddings, which are numbers that let the app search by meaning.

1. Run `npm run db:migrate` before you deploy this feature. It turns on the
   `vector` extension in Neon and adds the `news_stories` table.
2. Create an API key at [Voyage AI](https://www.voyageai.com/). It works without a
   payment method, at 3 requests and 10,000 tokens a minute. The hourly job needs one
   request, and each news search in the chat needs one. Above the limit the chat
   answers without news. Voyage may train on what it receives: headlines, and the
   search words the AI writes from a visitor's question. Opting out is under
   **Organization > Terms of Service** in its dashboard and needs a payment method.
3. Add `VOYAGE_API_KEY` in Vercel and redeploy. For a key made in MongoDB Atlas,
   also add `VOYAGE_API_URL` with the value `https://ai.mongodb.com/v1/embeddings`.
4. Create a third job in the scheduler:
   - URL: `https://<your-site>/api/cron/news`
   - Method: `GET`
   - Schedule: every hour, at minute 20
   - Header: `Authorization: Bearer <CRON_SECRET>`
5. Optional: `npm run news:backfill` adds the last 7 days, so the search is useful at
   once. `npm run news:backfill -- 30` adds 30 days. It downloads about 0.1 GB per day
   of news and pauses between requests to stay under Voyage's limit.

A good response has status 200 and `"status":"ok"`. `"budget_reached"` or `"limit_reached"` means that the
stories are saved and a later run embeds them. Each run reads the last 3 hours, so
two missed runs lose nothing. Stories are deleted after 90 days.

The daily report uses the stories too: it can mention what at least three outlets
wrote about in the last 24 hours.

Without the key the chat and the report work as before, without news.
