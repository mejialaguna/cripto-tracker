# Prediction Experiment — Design Spec

> **Status (2026-12-23):** mostly built. The baselines, the hourly loop, the backtests,
> the scoreboard, a logistic model (`logistic-v1`) and an AI predictor are live, and both
> models are still `shadow`. The gradient-boosted model of §5 is not built, and the
> choice of §8 for it is open. The text below is the plan as it was written first.

## 0. The one rule this whole thing exists to enforce

Crypto hourly prices are **near-random-walk / near-efficient**. For a 1-hour
horizon, "next hour ≈ this hour" is a genuinely hard baseline to beat, and almost
any model _looks_ predictive on data it was fit to. So the experiment is designed
around a single discipline:

> **Log every prediction and its later actual. Score out-of-sample. Keep a model
> only if it beats a naive baseline on data it never saw during training.**

Everything below serves that rule. If a richer model can't clear the baseline
gate on held-out hours, the honest outcome is "it doesn't work" — and the app
says so on the scoreboard rather than pretending.

**Non-negotiables**

- Never present prediction as a promised feature ("we predict crypto"). It is a
  measured experiment with a public scoreboard, including when the score is bad.
- No label leakage: a prediction for hour _N+1_ may use **only** information
  observable at or before hour _N_.
- Baseline is always shown next to every model. "Beat the model" is meaningless;
  "beat naive, out-of-sample, per coin" is the bar.

## 1. What already exists to build on

The data-collection-layer (merged to `main`, PR #2) gives us everything the
predictor consumes. Nothing here needs new collection.

- **Canonical hourly series** — `price_observations(asset_id, quote_currency,
  bucket_ts, price, market_cap, volume_24h)`, one idempotent row per (asset,
  quote, hour). See `src/lib/db/schema.ts`.
- **Read API** (`src/lib/prices/read.ts`): `getLatestPrices()`,
  `getHourlyRange(assetId, from, to)`, `getDailySeries` / `getWeeklySeries`,
  `getGapReport(assetId, from, to)` for coverage gaps.
- **Hourly cron** — `GET /api/cron/collect` → `collectPrices()`
  (`src/lib/prices/collect.ts`) runs at the top of each hour and records the
  **price at the start of the current hour** (`hourBucket`). This is the natural place to
  hook "score last hour + predict next hour."
- **Coins tracked** (`src/lib/prices/tracked-coins.ts`): BTC, ETH, SOL, USDT,
  BNB, XRP.
  - ⚠️ **USDT is a stablecoin (~$1).** Its hourly return is ≈0; directional
    prediction is degenerate. Exclude it from the experiment (or treat it as an
    always-"flat" control), and never let its trivially-high "accuracy" flatter
    aggregate numbers.

**Data reality check before trusting any backtest:** we only have as much history
as we've collected. With ~hourly rows starting recently, early backtests will be
thin and noisy. Gaps exist (`getGapReport`) and must be handled explicitly —
never silently forward-filled into a feature without a "was-imputed" flag.

## 2. The prediction problem, stated precisely

- **Unit:** one prediction per (coin, target hour). Coins are modeled
  **independently** first (BTC's model is separate from ETH's), though features
  may include cross-coin signals (§4).
- **Horizon:** 1 hour ahead — the native cadence of collection.
- **Primary target (classification):** the **direction** of the next-hour
  return, `sign(price[N+1] − price[N])`, bucketed as **up / flat / down** with a
  small dead-band `ε` (e.g. |return| < 0.05% → flat). The dead-band stops the
  model from being graded on microscopic noise and makes "flat" an honest,
  common outcome.
- **Secondary target (optional, regression):** the next-hour **return**
  (`price[N+1]/price[N] − 1`). Harder; used mainly to produce a probability /
  magnitude, not a headline number.
- **Output stored per prediction:** predicted class, a **calibrated probability**
  per class, the model version, and the feature snapshot hash. Probabilities
  matter more than the hard label — they let us score with Brier/log-loss and
  check **calibration** (does "70% up" actually happen ~70% of the time?).

## 3. Schema additions

Two new tables. Keep `price_observations` untouched — predictions reference it by
(asset, bucket) but never mutate it.

```sql
-- One row per (model_version, asset, target hour). Written when the prediction
-- is MADE (actual_* null); the actual is filled in one hour later when the
-- target bucket's observation arrives. Composite PK keeps the loop idempotent.
CREATE TABLE predictions (
  model_version   text        NOT NULL,          -- e.g. 'baseline-persistence', 'gbt-2026w30'
  asset_id        integer     NOT NULL REFERENCES assets(id),
  quote_currency  text        NOT NULL DEFAULT 'usd',
  target_bucket_ts timestamptz NOT NULL,         -- the hour being predicted (N+1)
  made_at         timestamptz NOT NULL DEFAULT now(),
  base_price      numeric     NOT NULL,          -- price[N], for return computation
  predicted_class text        NOT NULL,          -- 'up' | 'flat' | 'down'
  prob_up         numeric,                        -- calibrated; nullable for pure-label models
  prob_flat       numeric,
  prob_down       numeric,
  predicted_return numeric,                        -- optional regression head
  feature_hash    text,                            -- provenance of the input snapshot
  actual_price    numeric,                         -- filled at scoring time
  actual_class    text,                            -- filled at scoring time
  correct         boolean,                         -- predicted_class == actual_class
  PRIMARY KEY (model_version, asset_id, quote_currency, target_bucket_ts)
);

-- Registry of model versions: how each was trained + its promotion status.
CREATE TABLE model_versions (
  version       text PRIMARY KEY,                 -- 'gbt-2026w30'
  kind          text NOT NULL,                    -- 'baseline' | 'gbt' | ...
  trained_at    timestamptz NOT NULL DEFAULT now(),
  train_from    timestamptz,                      -- rolling-window bounds used
  train_to      timestamptz,
  params        jsonb,                            -- hyperparams / feature list
  status        text NOT NULL DEFAULT 'shadow',   -- 'shadow' | 'promoted' | 'retired'
  notes         text
);
```

Design notes:

- **Multiple models predict every hour, side by side** (baselines + candidate
  GBT), each as its own `model_version` row for the same target hour. The
  scoreboard compares them on identical hours. New models start in **`shadow`**
  status — they predict and are scored but are never presented as "the" number
  until they clear the gate and get **`promoted`**.
- Storing `base_price` and `actual_price` (not just the class) lets us recompute
  any metric later without re-deriving from `price_observations`.

## 4. Feature engineering (inputs, all as-of hour _N_)

All features computed from data with `bucket_ts <= N`. Per coin:

- **Lagged returns:** 1h, 2h, 3h, 6h, 12h, 24h log-returns.
- **Momentum / trend:** rolling mean return over 6h/12h/24h; price vs its
  N-hour moving average.
- **Volatility:** rolling std of returns over 6h/24h; realized range.
- **Volume:** `volume_24h` change and z-score vs its own trailing window.
- **Oscillators:** RSI-style, over 14h.
- **Calendar:** hour-of-day and day-of-week (crypto has weak but real
  intraday/weekend seasonality), encoded cyclically (sin/cos).
- **Market factor:** BTC's recent return as a regressor for the alts (BTC leads;
  ETH/SOL/BNB/XRP co-move). This is the one deliberate cross-coin signal.
- **Data-quality flags:** `was_imputed` when a lag had to span a gap; count of
  missing hours in the lookback window.

Guardrails: standardize features on **training-window** statistics only (fit the
scaler on train, apply to test — never fit on the full set). Every feature must
be reproducible from stored observations so a prediction can be re-explained.

## 5. Models

Baselines are not optional — they _are_ the yardstick and ship first.

- **`baseline-flat`** — always predict "flat." On near-random-walk data this is
  brutally hard to beat and exposes over-eager models.
- **`baseline-persistence`** — predict the same direction as the last hour's move
  (momentum-of-1). A classic naive forecaster.
- **`baseline-majority`** — predict the training-window majority class.

Candidate model (the "richer ML" you asked for):

- **`gbt`** — gradient-boosted decision trees (XGBoost / LightGBM class) on the
  §4 feature set, one model per coin, **classification** head over up/flat/down
  with probability output, plus **probability calibration** (isotonic or Platt on
  a held-out slice). GBTs handle mixed-scale tabular features, nonlinearities,
  and interactions well, and give feature importances for honest post-mortems.
- **Overfitting controls (mandatory, because richer = easier to fool ourselves):**
  shallow trees, strong regularization / early stopping on a validation slice,
  and — above all — the **walk-forward evaluation in §6**, which is the real
  defense. Report train-vs-test gap every retrain; a large gap is a red flag, not
  a success.

> **Reconciling "richer ML" with "always learning":** GBTs are _batch_ learners —
> they don't update per-sample. The continuous-improvement loop is therefore
> **periodic retraining on a rolling window** (§6), not per-hour online updates.
> The hourly loop predicts + scores; a slower loop (e.g. daily) retrains and
> promotes. If you specifically want true online adaptation, add a lightweight
> online learner (e.g. online logistic regression) as a _separate_ model_version
> alongside the GBT and let the scoreboard judge which is better — don't force
> the GBT to be something it isn't.

## 6. The loop

**Hourly (in / alongside the existing collect cron), after collection succeeds:**

1. **Score:** the target hour that just started now has an actual. For every
   `predictions` row with `target_bucket_ts == N` and null actual, fill
   `actual_price`, `actual_class`, `correct`.
2. **Predict:** build features as-of hour _N_ for each coin, run every active
   model, and insert a `predictions` row for `target_bucket_ts = N+1` (actual
   null). Do this for baselines **and** every non-retired model_version so all
   are always comparable on the same hours.

**Slow loop (e.g. daily), walk-forward retrain:**

3. Retrain each learner on a **rolling window** (e.g. trailing K days), always
   validating on a **held-out, chronologically-later** slice — never random
   K-fold (that leaks the future into the past).
4. Evaluate the fresh candidate against the baselines **on the held-out slice**
   (§7). If it clears the gate, write a new `model_versions` row as `shadow`; a
   candidate is only `promoted` after it beats baseline out-of-sample for a
   sustained stretch (e.g. several consecutive days of live shadow scoring), not
   on a single lucky window.

Walk-forward is the backbone: train on `[t0, t1]`, predict `[t1, t2]`, roll
forward, repeat. It's the only evaluation that mirrors how the model is actually
used — predicting hours that didn't exist when it was trained.

## 7. Evaluation & the baseline gate

Report **per coin** (never only aggregate — aggregate hides that BTC works and an
alt doesn't), **out-of-sample**, with uncertainty:

- **Directional / balanced accuracy** (balanced, because up/flat/down are
  imbalanced). Compare directly to each baseline.
- **Brier score / log-loss** on the probabilities, and a **calibration curve**.
- **Confidence intervals** (or a simple bootstrap) on accuracy — with thin data,
  a 3-point accuracy edge is usually noise. Show the interval; don't headline a
  point estimate.
- **Optional, clearly labeled "hypothetical":** a toy PnL that acts on the signal
  **with realistic fees + slippage**. Almost always this is what kills a model
  that looked fine on raw accuracy — include it precisely because it's sobering.

**The gate:** a model is `promoted` only if it beats the strongest baseline on
balanced accuracy **and** log-loss, out-of-sample, per coin, by more than the
confidence interval, sustained across multiple walk-forward windows. Otherwise it
stays `shadow` (or `retired`) and the scoreboard keeps showing the baseline as
best.

**The Claude predictor** (`src/lib/ai/predictor/`) is a second shadow model. It is
scored live only, because a language model may already know older prices, so it can't
pass a walk-forward backtest. Compare it only on hours that every model has, which
`/predictions` does. A new model, effort or prompt is a new version with a new score.
It guesses twice an hour from the same data: plain (`v1`), and learning (`learning-v1`), which
also gets its scored guesses of the last 7 days and up to 6 lessons. Once a day it
rewrites those lessons, after seeing how each earlier set did against the plain guesses
of the same hours. So the gap between the two scores is what the learning is worth.

## 8. Where it runs — the key open decision

The one genuine architectural fork. The Next.js app is TypeScript on Vercel
serverless (stateless, time-limited functions); serious GBT tooling
(XGBoost/LightGBM) is Python's home turf. Options:

- **A — All TypeScript, in the existing cron.** Use a JS ML lib or a
  simpler-than-GBT model (regularized logistic / small ensemble). Lowest infra,
  but "richer ML" is constrained by the JS ecosystem, and training GBTs in a
  serverless function is awkward (cold starts, memory, time limits).
- **B — Python training/inference job, shared Neon DB (recommended for "richer
  ML").** A separate scheduled Python job (its own cron on cron-job.org / GitHub
  Actions / a small worker) reads `price_observations` from Neon, trains + scores
  + writes to `predictions` and `model_versions`. The Next.js app **only reads
  and displays** the scoreboard. Clean separation: TS owns collection + UI,
  Python owns modeling. Cost: a second runtime + scheduler to operate.
- **C — Hybrid.** Baselines + the hourly predict/score loop in TS (they're just
  arithmetic and belong next to collection); the heavy GBT retrain as a periodic
  Python job. Probably the pragmatic endpoint if we go rich.

**Recommendation:** ship §5 baselines + the §6 hourly loop in TS first (they need
no ML libraries and prove the measurement plumbing end-to-end). Introduce the
Python job (Option B/C) only once baselines + scoreboard are live and there's
enough history for a retrain to be meaningful. Decide A-vs-B-vs-C **before**
writing the GBT, since it dictates repo layout and deploy.

## 9. Scoreboard UI (reuse the editorial-terminal language, ADR-001)

A new route (e.g. `/predictions` or a section on each coin's detail page),
Server Component, `force-dynamic`, reading a new
`src/lib/predictions/read.ts`:

- Per coin: rolling accuracy of each model **vs baseline**, the calibration
  view, and the last N predictions with their outcomes (up/flat/down, hit/miss).
- **Honest-by-construction:** when nothing beats baseline, the page says so
  plainly. A "we're not beating a coin flip" state is a first-class design, not
  an error.
- Reuse `Sparkline` / `PriceChart`, `trendStyle`, `Skeleton`, `format.ts`, and
  the `globals.css` tokens. New interactivity → URL params + `next/link` first
  (per the tracker-ui conventions), not `'use client'`.

## 10. Rollout phases

1. **Plumbing (TS):** `predictions` + `model_versions` tables; hourly
   predict+score loop wired into the collect cron; **baselines only**. Ship the
   scoreboard showing baseline-vs-baseline. _This alone proves the honest loop
   works end-to-end._
2. **Backtest harness:** replay all collected history through the loop to produce
   walk-forward baseline numbers — the reference the GBT must beat.
3. **Richer model:** decide §8 (A/B/C), add the GBT as a `shadow` model_version,
   run it live in shadow, watch the scoreboard.
4. **Promotion / verdict:** promote only if it clears the §7 gate sustained;
   otherwise record the honest negative result. Either outcome is a success for
   the _experiment_.

## 11. Risks & failure modes to watch

- **Leakage** — the number-one way to get fake accuracy. Enforce as-of-N feature
  construction and chronological validation; audit any feature that suspiciously
  boosts accuracy.
- **Thin/gappy data** — early windows are noise. Gate on data volume before
  trusting a backtest; carry gap flags into features.
- **Survivorship / cherry-picking windows** — evaluate on _all_ walk-forward
  windows, not the flattering ones; log what was excluded.
- **Stablecoin contamination** — exclude USDT (§1).
- **Overfitting via retraining** — frequent retrains can chase noise; require
  sustained out-of-sample outperformance before promotion.
- **Silent regressions** — a promoted model that decays must auto-demote when it
  falls back below baseline on recent hours.

## 12. Open decisions (resolve before coding the GBT)

1. **§8 runtime:** A (all-TS), B (Python job), or C (hybrid)? Dictates repo +
   deploy shape.
2. **Dead-band `ε`** and whether "flat" is a predicted class or only a scoring
   bucket.
3. **Rolling-window length** (K days) for retrain, and retrain cadence.
4. **Promotion criteria** exact thresholds + sustained-window count.
5. Whether to include a true **online learner** as a separate model_version
   (§5) for genuine per-hour adaptation.
6. Scoreboard placement: standalone `/predictions` vs. per-coin section.

## 13. Results: more inputs for the logistic (2026-12-23)

**Question:** does one more input make `logistic-v1` better on past hours?
`npm run predict:inputs` tries each input alone, on the hours saved so far (about
4,100 per coin, with a gap from 2026-07-18 to 2026-09-23), in 5 walk-forward blocks.

**The rule, set before the first run:** keep an input only if it wins in most blocks,
on balanced accuracy and on log-loss, for more than half of the coins.

| Input                                                            | Helps      | Log-loss gain, 95% range     | Verdict |
| ---------------------------------------------------------------- | ---------- | ---------------------------- | ------- |
| Volume against 1 hour before, 1 day before and its 7-day average | 0 of 5     | −0.0005 (−0.0020 to +0.0009) | dropped |
| Bitcoin's last 1 and 3 hours, for the other coins                | 0 of 4     | −0.0005 (−0.0011 to +0.0001) | dropped |
| Hour of the day and day of the week                              | 2 of 5     | −0.0002 (−0.0027 to +0.0025) | dropped |
| Random numbers, three tries, to see what luck looks like         | 2, 0 and 0 | −0.0001, −0.0011 and −0.0012 | —       |

None passed, and the best one did no better than random numbers. `logistic-v1` stays as
it is. This says nothing about a model that can combine inputs in other ways, such as
the gradient-boosted trees of §5.

**Not tested: exchange data** (buying against selling, funding rate, open interest).
The terms were read on 2026-12-23. OKX allows its market data only for one's own
trading. Kraken forbids collecting data with scripts, and apps without its permission.
Binance's free files allow personal research, but no readable terms were found for using
its live data on a public site. Read the terms again before any use.
