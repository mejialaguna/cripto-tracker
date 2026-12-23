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
| `AI_VISITOR_DAILY_QUESTIONS` | no       | AI questions per visitor per day; default 10  |

No `NEXT_PUBLIC_` variable is needed. For the two AI limits, a blank value means 0;
leave the variable out to get the default.

`COINGECKO_API_KEY` is needed only on the machine that runs the backfill.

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
`/ask` and its link on the home page, and lets the daily report job run. Without
the key, all of them stay off and nothing calls an AI model.

Each question is limited to 4 model requests and 4,096 output tokens per request.
Each visitor gets `AI_VISITOR_DAILY_QUESTIONS` questions per UTC day. To turn the
AI off again, set `AI_DAILY_CAP_USD=0` or remove the key, then redeploy.

## 6. Start the daily report job

Run `npm run db:migrate` first: the page `/report` needs the `daily_reports` table,
so do it before you deploy this feature.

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

The report uses `claude-opus-5-6` and the same daily cap as the chat. To see a real
report and its cost without saving it, run `npm run report:preview`.
