# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LRH985621/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LRH985621/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Rank the protocols that have no token yet by what their token might be worth
if it launched — judged from the live-token market, not from a hunch.

## What it does

The entry reads one frozen DefiLlama snapshot (758 protocols, dated
2026-11-14) and scores every protocol without a token by implied value —
what its token might be worth if it launched. Model `radar-7` keeps the radar-5 scoring — the radar-4 blend of two
estimates in log space, 85% a Huber-robust size curve and 15% a
category-multiple model (radar-3 used 70/30; the validation weight sweep
below is why it moved):

```
sizeCurve     = exp(6.462 + 0.552 × log(tvl_usd) + categoryResidual)
multipleModel = tvl_usd × shrunkCategoryMultiple
              × (1 + clamp(change_7d, -80, 200) / 100 × 0.6)
              × (1 + min(chains, 8) × 0.02)
              × (0.5 + min(age_days, 1460) / 1460 × 0.6)
implied       = round(exp(0.85 × log(sizeCurve) + 0.15 × log(multipleModel)))
```

The size curve is fitted on the 128 live-token protocols in the snapshot:
market cap grows sublinearly with TVL (log-log slope 0.552), so a flat
multiple overprices the largest protocols. `categoryResidual` is the
median log residual of the category's live protocols, shrunk by
n / (n + 16) and capped at one log point. `shrunkCategoryMultiple` starts
from the median market-cap-to-TVL ratio of live-token protocols in the
category and shrinks it toward the global median, 0.2138, with weight
n / (n + 8) in log space; a category with fewer than 3 live protocols uses
the global median. `age_days` is the time since the protocol was first
listed; a protocol with no listing date is scored as 365 days old.

Wrapped, staked and bridged products of a token that already trades are
kept out — 144 of them — because a product of a traded token cannot launch
one. The board holds 198 rows: the 40 watchlist protocols at or above the
$50M TVL floor, plus 158 early candidates below it. The 24 largest
live-token protocols are set aside as the comparison set. Every row also
carries an uncertainty band from the cross-validation residual quartiles
(×0.30 to ×3.92): the honest width of the estimate, printed next to it.

Every row also carries three scenario values under stated market regimes —
assumptions, not forecasts. Bear shrinks TVL to ×0.80 and re-rates category
multiples to ×0.55; base is the snapshot as frozen; bull grows TVL to ×1.30
and re-rates multiples to ×1.80. Each scenario re-prices the row through the
same 85/15 blend, so TVL moves the size curve at its fitted slope and the
multiple re-rating enters only through the 15% multiple leg. On this
snapshot that prices the board at about ×0.80 in the bear case and ×1.28 in
the bull case. Scenario spread is regime sensitivity; the uncertainty band
beside it is model error, and it is wider on purpose. The two are labelled
apart everywhere they appear: `board.json`, the dashboard payload and the
detail drawer.

Beside the value blend sits an independent evidence layer: peer odds. A
regularised logistic regression (L2 penalty 10, 400 fixed gradient-descent
iterations, features standardised on the training folds) tells the 416
snapshot protocols with a token on record from the 342 without, using log
TVL, log chain count, log age since listing, clamped seven-day change
(missing values carry their own indicators) and the category's token rate
smoothed toward the global rate with weight n / (n + 20), always read from
the training folds only. Five-fold cross-validation on the same slug hash
as the value model gives an out-of-fold AUC of 0.755, against 0.509 for
TVL alone and 0.648 for the category rate alone; Brier score 0.200 against
0.248 for predicting the base rate for everyone. A negative control refits
the whole pipeline, category rates included, on shuffled labels ten times
and falls back to AUC 0.488 (sd 0.045, range 0.394–0.571), so the 0.755 is
signal in the features, not leakage in the pipeline. Each row's shipped
odds are its out-of-fold prediction, so no row's own label trained the
model that scored it; on the board they run from 1% to 90%, median 43%.
The caveat is printed wherever the odds appear: a token protocol's TVL in
this snapshot is measured after its launch, and "has a token" is a
cross-sectional label with no stated horizon, so the odds measure peer
prevalence — how much a pre-token protocol resembles peers that already
launched — not a causal launch forecast.

Every row also gets a 7-step farm plan, fitted to its category, TVL, first
chain and age: gas is $8 on Ethereum and $2 elsewhere, capital runs $50 to
$150 by TVL, and the hold runs 30 to 60 days by age. Two steps are pure
safety — claim only from the protocol's own links, and verify every
contract address against its own docs. The plan is also priced: under
stated assumptions (an airdrop pool worth 5% of implied value, half split
evenly across eligible wallets estimated as TVL over a $20,000 average
balance and half pro rata to capital; launch propensity is the row's
out-of-fold peer odds, replacing the old 35/25/15 tier guesses; capital
costing 5% a year), expected value minus gas and capital cost gives each
row a verdict — 135 positive, 23 marginal, 40 negative. Hands-on effort is
the plan's own step timings (40 minutes once plus 10 minutes a week), and
every row reports net expected value per hands-on hour beside the verdict,
so plans can be ranked by what an hour of farming is worth. Each row also
carries its flip points — the peer odds, pool share and gas multiplier at
which its net crosses zero — and the model card summarises how many
verdicts flip when one lever moves at a time: halving the pool share or
the odds flips 51 of 198 verdicts (107 positive), doubling the pool flips
45 (158 positive), doubling gas flips 51. A plan that does not pay for its
gas says so.

Beside the board sits a portfolio simulator: give it a budget, hours per
week and a risk setting, and it splits the budget across farm plans by
greedy marginal allocation in $10 steps. Risk sets the peer-odds floor
(conservative 50%, balanced 35%, aggressive 20%), the per-protocol cap
(15% / 40% / 60% of budget) and whether marginal-verdict rows may enter
(aggressive only); only positive net-per-hour rows are eligible. Stated
assumptions: the airdrop a position earns scales with the square root of
capital against the plan's tier capital (diminishing returns), gas is the
plan's fixed gas, capital costs 5% a year, and hands-on effort is the
plan's own hours inside an 8-week campaign at the stated hours per week.
It reports the allocation table, total net expected value, bear/bull
bounds (odds and pool halved; odds ×1.5 capped at 80% and pool doubled,
as on every row), EV per hands-on hour, and two baselines priced the same
way: all-in on the best net-per-hour row, and an equal split across the
top ten. At the defaults ($1,000, 2 hours a week, balanced) it picks 10
protocols for $2,354 of net expected value (bear $470, bull $4,959,
15.3 hands-on hours, $154 per hour), against $985 all-in and $2,312 for
the equal top ten. It is a decision layer over the same stated farm
assumptions, not a promise: the sensitivity table and flip points still
govern how much of that EV survives worse assumptions.

The evidence layer also carries a temporal backtest beside the random-fold
cross-validation. Protocols with a known listing date are split at the
median age (677 days): the 324 older protocols train both shipped models
exactly as-is, the 321 younger are scored untouched, and 113 with no
listing date are excluded from this check only. On the 31 younger
live-token protocols (trained on 64 older) the 85/15 blend prices at log
RMSE 2.305 with Spearman 0.256, against 2.601 / 0.244 for the global
multiple alone and 2.120 / 0.408 in random-fold cross-validation. Peer
odds on the younger cohort score AUC 0.617 (cross-validation 0.755) with
Brier 0.250 against 0.230 for the cohort base rate. Plainly: the ranking
signal survives the cohort shift and still beats the baselines, but it
weakens, and the odds under-predict younger protocols — the calibration
chart in the dashboard plots the ten out-of-fold deciles (which track the
diagonal) against the five backtest quintiles (which sit above it) — so
the odds are a ranking, not a calibrated probability across cohorts. It is
a cohort split, not a launch-event forecast: the snapshot measures TVL and
token status once, and the peer-odds age feature is extrapolated below its
training range here, by construction.

## How to run

Node 22 or newer, no install step — the TypeScript is erasable, so it runs
as-is:

```
node main.ts --input <snapshot.json | directory>
```

Without `--input` it looks for the sealed snapshot at `/input/snapshot.json`.

## What it writes

Everything goes to `/output`:

- `board.json` — the 198 ranked rows, each with its model breakdown,
  uncertainty band, bear/base/bull scenario values, farm economics and
  farm plan
- `data.js` — the dashboard payload (`window.RADAR`): the board without
  the farm plans, plus the live-token list, the multiples table with each
  category's sample size and shrink weight, the scenario assumptions, the
  data provenance, the board-versus-TVL ranking check, the peer-odds
  report (AUCs, coefficients, calibration, negative control), the
  sensitivity table and the chart data
- `dashboard/` — a copy of the dashboard (3 files)
- `screenshots/` — a copy of the dashboard screenshots (4 images: board, detail, portfolio simulator, temporal backtest with calibration chart)
- `dossier.json` — the submission dossier, built from `/output` by the
  kit's vendor library

Two runs over the same snapshot are byte-identical.

## The dashboard

`dashboard/index.html` renders the board from `data.js`: search, category
and chain filters, a watchlist-only toggle, sortable rank and implied-value
columns, and a detail drawer per protocol. The drawer shows the four
multiplier components, recomputes the row's implied value from its raw
figures (it matches `board.json` exactly), and rebuilds the farm plan.
A second view lists the 24 live-token protocols with their market caps.

The model card below the table shows the formula, the cross-validation
table with the weight sweep and ablations, the per-category multiples table
(sample size n, raw median, shrink weight n/(n+8) and shrunk multiple), a
provenance table, the scenario assumptions, the ranking check against a
plain TVL sort, two hand-written SVG charts (the live-token scatter with
the fitted size curve, and the out-of-fold residual histogram), the
peer-odds evidence (AUCs against baselines, coefficients, calibration
deciles, the shuffled-label negative control and its caveat), the
farm-economics assumptions with the one-lever-at-a-time sensitivity table,
and the exclusion breakdown. The board carries a peer-odds column beside
implied value. The detail drawer also shows both component estimates, the
uncertainty band, the category shrink weight, the three scenario values,
and the farm plan's peer odds, expected value, costs, sensitivity bounds,
hands-on effort, net per hands-on hour, flip points and verdict.
Deep links `?view=validation`, `?view=provenance`, `?view=charts`,
`?view=peer-odds`, `?view=backtest` and `?view=simulator` scroll those
sections into frame. The portfolio simulator sits between the board and
the model card; the model card adds the temporal-backtest section and the
calibration chart (out-of-fold deciles and backtest quintiles against the
diagonal). The whole dashboard is
one dark board, gold on deep blue, and its source stays under the
65,536-byte limit.

## Model

Model version `radar-7` (scoring unchanged from radar-5; radar-7 adds the portfolio simulator and the temporal backtest below). The scoring is one pure function of the snapshot
figures: no protocol name is special-cased, no row is hand picked, and the
dashboard recomputes all 198 rows with zero error against `board.json`.

### Validation

Five-fold cross-validation on the 128 live-token protocols: each protocol
is priced by a model fitted on the other four folds, folds assigned by a
fixed hash of the slug, so the whole table is recomputed from the snapshot
at run time and shipped in the dashboard payload. Errors are in log space
because market caps span four orders of magnitude.

| Model | log RMSE | log MAE | Median APE | log R² | Spearman |
|---|---|---|---|---|---|
| radar-2 (category multiple, unshrunk) | 2.434 | 1.896 | 95.3% | -0.107 | 0.351 |
| Global multiple only | 2.275 | 1.774 | 87.9% | 0.033 | 0.441 |
| Shrunk multiple model | 2.336 | 1.817 | 92.8% | -0.020 | 0.388 |
| Huber size curve only | 2.095 | 1.592 | 86.0% | 0.180 | 0.428 |
| Size curve + category residual | 2.109 | 1.594 | 86.0% | 0.169 | 0.412 |
| Blend at 70% size weight (radar-3) | 2.139 | 1.633 | 88.8% | 0.145 | 0.402 |
| **radar-5 blend (85% size, 15% multiple)** | **2.120** | **1.608** | **87.8%** | **0.160** | **0.408** |
| radar-5 without category residual | 2.106 | 1.600 | 87.3% | 0.171 | 0.421 |
| radar-5 without growth factor | 2.119 | 1.607 | 87.7% | 0.161 | 0.408 |
| radar-5 without chain factor | 2.120 | 1.607 | 88.1% | 0.160 | 0.408 |
| radar-5 without maturity factor | 2.120 | 1.607 | 87.5% | 0.161 | 0.406 |

What the validation says, plainly: radar-2's raw category medians priced
worse than the global median alone — thin categories are noise — and the
size curve is the single strongest ingredient. A weight sweep on the same
folds (size weight 0.70 → 0.80 → 0.85 → 0.90 → 1.00, residual kept) improves
log RMSE at every step (2.139 → 2.125 → 2.120 → 2.115 → 2.109) and Spearman
peaks around 0.85 (0.402 → 0.405 → 0.408 → 0.407 → 0.412). the blend takes
85/15: it cuts log RMSE by 13% against radar-2 (2.434 → 2.120), lifts
Spearman from 0.351 to 0.408, and improves on radar-3's 70/30 on both
measures. The pure size curve still scores slightly better (2.095 / 0.428);
that gap — 0.024 of log RMSE and 0.020 of Spearman — is the measured cost
of keeping the multiple leg, and it is paid on purpose: without its
category residual the size curve is a monotone function of TVL, so a pure
size-curve board ranks exactly as a TVL sort does (Spearman 1.000 against
the TVL order) and adds no ranking information of its own. On the scored
board the ranking check reads: board against TVL order 0.985, size curve
(with residual) against TVL 0.983, multiple model against TVL 0.968, board
against size curve 0.998, and 19 of the top 20 are also top-20 by TVL.
Size dominates because market cap really does grow with TVL; the residual
and the 15% multiple leg decide the rows TVL alone would misorder. The
ablations show each factor's contribution is small once the size curve
carries 85% — growth, chain and maturity are each nearly free to remove,
which is why they now carry only 15% between them. Median absolute
percentage error near 88% is the honest scale of the problem: implied value
is a ranking with an uncertainty band, not a price.

### Provenance

Every number above re-derives from the frozen snapshot, and the payload
ships the counts so a reader can audit them: snapshot dated 2026-11-14
(DefiLlama protocol index, fetched 2026-11-14T01:18:33Z), 758 protocols —
416 with a token on record, 342 pre-token. The live-token sample behind
both model legs is the 128 protocols with a token, a positive market cap,
positive TVL and a category; the other 288 token protocols lack one of
those and are not sampled. Their market-cap-to-TVL ratios give the
multiples across 34 categories (global median 0.2138), each category
shrunk toward that median with weight n/(n+8) — the multiples table prints
n, the raw median, the shrink weight and the shrunk value side by side,
and categories with fewer than 3 live protocols carry weight 0 and use the
global median. Category residuals on the size curve shrink with n/(n+16).
Of the 342 pre-token protocols, 144 wrapped, staked or bridged products
are kept out by reason (42 CEX, 38 Liquid Staking, 28 Bridge, 15 Canonical
Bridge, 11 versioned pool, 5 wrapped or staked product, 3 Liquid
Restaking, 2 Restaked BTC), leaving the 198 scored rows: 40 watchlist at
or above the $50M TVL floor and 158 early candidates below it.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a19xwx6w&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
