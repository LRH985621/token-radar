# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LRH985621/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LRH985621/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Rank the protocols that have no token yet by what their token might be worth
if it launched — judged from the live-token market, not from a hunch.

## What it does

The entry reads one frozen DefiLlama snapshot (758 protocols, dated
2026-11-14) and scores every protocol without a token by implied value —
what its token might be worth if it launched. Model `radar-3` blends two
estimates in log space, 70% a Huber-robust size curve and 30% a
category-multiple model:

```
sizeCurve     = exp(6.462 + 0.552 × log(tvl_usd) + categoryResidual)
multipleModel = tvl_usd × shrunkCategoryMultiple
              × (1 + clamp(change_7d, -80, 200) / 100 × 0.6)
              × (1 + min(chains, 8) × 0.02)
              × (0.5 + min(age_days, 1460) / 1460 × 0.6)
implied       = round(exp(0.7 × log(sizeCurve) + 0.3 × log(multipleModel)))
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
(×0.29 to ×3.65): the honest width of the estimate, printed next to it.

Every row also gets a 7-step farm plan, fitted to its category, TVL, first
chain and age: gas is $8 on Ethereum and $2 elsewhere, capital runs $50 to
$150 by TVL, and the hold runs 30 to 60 days by age. Two steps are pure
safety — claim only from the protocol's own links, and verify every
contract address against its own docs. The plan is also priced: under
stated assumptions (an airdrop pool worth 5% of implied value, half split
evenly across eligible wallets estimated as TVL over a $20,000 average
balance and half pro rata to capital; launch probability 35% for watchlist
or large protocols, 25% mid-size, 15% early; capital costing 5% a year),
expected value minus gas and capital cost gives each row a verdict —
109 positive, 35 marginal, 54 negative — with sensitivity bounds that
halve and double the pool share. A plan that does not pay for its gas says
so.

## How to run

Node 22 or newer, no install step — the TypeScript is erasable, so it runs
as-is:

```
node main.ts --input <snapshot.json | directory>
```

Without `--input` it looks for the sealed snapshot at `/input/snapshot.json`.

## What it writes

Everything goes to `/output`:

- `board.json` — the 198 ranked rows, each with its model breakdown, uncertainty band, farm economics and
  farm plan
- `data.js` — the dashboard payload (`window.RADAR`): the board without
  the farm plans, plus the live-token list and the multiples table
- `dashboard/` — a copy of the dashboard (3 files)
- `screenshots/` — a copy of the dashboard screenshots (3 images)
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
table with ablations, the per-category multiples table (raw median beside
the shrunk multiple), the farm-economics assumptions, and the exclusion
breakdown. The detail drawer also shows both component estimates, the
uncertainty band, and the farm plan's expected value, costs, sensitivity
bounds and verdict. The whole dashboard is one
dark board, gold on deep blue, and its source stays under the 65,536-byte
limit.

## Model

Model version `radar-3`. The scoring is one pure function of the snapshot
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
| **radar-3 blend (70% size, 30% multiple)** | **2.139** | **1.633** | **88.8%** | **0.145** | **0.402** |
| radar-3 without category residual | 2.126 | 1.625 | 88.7% | 0.155 | 0.414 |
| radar-3 without growth factor | 2.136 | 1.633 | 88.8% | 0.147 | 0.406 |
| radar-3 without chain factor | 2.140 | 1.632 | 88.9% | 0.144 | 0.398 |
| radar-3 without maturity factor | 2.138 | 1.631 | 88.5% | 0.146 | 0.404 |

What the validation says, plainly: radar-2's raw category medians priced
worse than the global median alone — thin categories are noise — and the
size curve is the single strongest ingredient. radar-3 cuts log RMSE by
12% against radar-2 (2.434 → 2.139) and lifts Spearman from 0.351 to
0.402. The pure size curve scores slightly better still (2.095); the blend
keeps the category, growth, chain and maturity signals the board is read
by, at that small measured cost. The ablations show each factor's
contribution is small once the size curve is in — growth and maturity are
nearly free to remove, the chain factor earns its place — which is why
they carry only 30% of the blend. Median absolute percentage error near
89% is the honest scale of the problem: implied value is a ranking with
an uncertainty band, not a price.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a19xwx6w&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
