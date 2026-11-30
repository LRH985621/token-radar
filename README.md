# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LRH985621/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LRH985621/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Rank the protocols that have no token yet by what their token might be worth
if it launched — judged from the live-token market, not from a hunch.

## What it does

The entry reads one frozen DefiLlama snapshot (758 protocols, dated
2026-11-14) and scores every protocol without a token by implied value:

```
implied = round( tvl_usd × categoryMultiple
               × (1 + clamp(change_7d, -80, 200) / 100 × 0.6)
               × (1 + min(chains, 8) × 0.02)
               × (0.5 + min(age_days, 1460) / 1460 × 0.6) )
```

`categoryMultiple` is the median market-cap-to-TVL ratio of the live-token
protocols in the same category. A category with fewer than 3 live protocols
falls back to the global median, 0.2138. `age_days` is the time since the
protocol was first listed; a protocol with no listing date is scored as
365 days old.

Wrapped, staked and bridged products of a token that already trades are
kept out — 144 of them — because a product of a traded token cannot launch
one. The board holds 198 rows: the 40 watchlist protocols at or above the
$50M TVL floor, plus 158 early candidates below it. The 24 largest
live-token protocols are set aside as the comparison set.

Every row also gets a 7-step farm plan, fitted to its category, TVL, first
chain and age: gas is $8 on Ethereum and $2 elsewhere, capital runs $50 to
$150 by TVL, and the hold runs 30 to 60 days by age. Two steps are pure
safety — claim only from the protocol's own links, and verify every
contract address against its own docs.

## How to run

Node 22 or newer, no install step — the TypeScript is erasable, so it runs
as-is:

```
node main.ts --input <snapshot.json | directory>
```

Without `--input` it looks for the sealed snapshot at `/input/snapshot.json`.

## What it writes

Everything goes to `/output`:

- `board.json` — the 198 ranked rows, each with its model breakdown and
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

The model card below the table shows the formula, the per-category
multiples table, and the exclusion breakdown. The whole dashboard is one
dark board, gold on deep blue, and its source stays under the 65,536-byte
limit.

## Model

Model version `radar-2`. The scoring is one pure function of the snapshot
figures: no protocol name is special-cased, no row is hand picked, and the
page recomputes all 198 rows with zero error against the dossier.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a19xwx6w&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
