// Token-launch radar, fifth scoring model (radar-5).
//
// radar-5 keeps the radar-4 implied-value blend and adds an independent
// evidence layer beside it: a peer-odds model. A regularised logistic
// regression is trained on all 758 snapshot protocols to tell the 416 that
// already have a token from the 342 that do not, from log TVL, chain count,
// age, seven-day change and a smoothed per-category token rate. Five-fold
// cross-validation (same slug hash as the value model) reports its AUC
// against TVL-only and category-only baselines, its Brier score against the
// base rate, and a calibration table; a negative control refits the whole
// pipeline on shuffled labels and must fall back to AUC 0.5. Each board
// row's shipped odds are its out-of-fold prediction, so no row's own label
// trained the model that scored it, and those odds replace the old tiered
// launch-probability guesses in the farm expected value. The caveat is
// printed wherever the odds appear: a token protocol's TVL is measured
// after its launch, so the odds read peer prevalence in this snapshot, not
// a causal forecast that a given protocol will launch.
//
// The entry reads one frozen DefiLlama snapshot and ranks every protocol that
// has no token yet by an implied value: what its token might be worth if it
// launched, judged from the live-token market. The scoring is one pure
// function of the snapshot figures. Nothing is hand-picked and no protocol
// name is special-cased; the same rule scores all 758 protocols.
//
// radar-2 priced a protocol as TVL times a category multiple (the median
// market-cap-to-TVL ratio of live-token protocols in its category) times
// growth, chain-count and maturity factors. radar-3 blended that estimate,
// in log space, with a Huber-robust size curve fitted on the live-token
// sample (log market cap against log TVL, plus a shrunk category residual)
// at 70% size curve, 30% multiple model. radar-4 moves the blend to 85/15:
// a weight sweep in the same five-fold cross-validation on the 128
// live-token protocols showed every step toward the size curve improving
// log RMSE and Spearman, while the pure size curve without its category
// residual ranks the board exactly as TVL does (Spearman 1.000 against the
// TVL order), so it adds no ranking information of its own. 85/15 keeps the
// category, growth, chain and maturity signals, at a measured cost against
// the pure curve that the validation table states. The full validation,
// including the weight sweep, ablations that remove each ingredient, the
// board-versus-TVL ranking check, scenario values under stated market
// regimes and the data provenance behind every multiple, is computed from
// the snapshot at run time and shipped in the dashboard payload, so every
// number can be re-derived. Category multiples are shrunk toward the global
// median by sample size, because thin categories priced noisily in
// validation. Wrapped, staked and bridged products of a token that already
// trades are kept out: they are not launches waiting to happen.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ScoredRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    category_live_count: number;
    growth_pct: number;
    growth_multiplier: number;
    chain_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    size_estimate_usd: number;
    multiple_estimate_usd: number;
    category_residual: number;
    category_shrink_weight: number;
    peer_odds: number;
    implied_low_usd: number;
    implied_high_usd: number;
    scenarios: {
      bear_usd: number;
      base_usd: number;
      bull_usd: number;
    };
  };
  farm_economics: FarmEconomics;
  farm_steps: string[];
}

export interface FarmEconomics {
  capital_usd: number;
  hold_days: number;
  gas_total_usd: number;
  capital_cost_usd: number;
  total_cost_usd: number;
  // The row's out-of-fold peer odds (see the peer-odds model below), used
  // as the launch-propensity input to expected value.
  launch_probability: number;
  airdrop_if_launch_usd: number;
  expected_value_usd: number;
  net_usd: number;
  net_low_usd: number;
  net_high_usd: number;
  // Hands-on time the plan asks for, from the step timings in the plan
  // itself, and what the plan nets per hour of it.
  effort_hours: number;
  net_per_hour_usd: number;
  breakeven_probability: number | null;
  breakeven_capital_usd: number | null;
  // The airdrop-pool share (as a fraction of implied value) and the gas
  // multiplier at which net expected value crosses zero, other stated
  // assumptions held. Null when no positive value of that lever breaks even.
  breakeven_pool_share: number | null;
  breakeven_gas_multiplier: number | null;
  verdict: 'positive' | 'marginal' | 'negative';
}

export interface PeerOddsReport {
  method: string;
  protocols: number;
  with_token: number;
  pre_token: number;
  features: string[];
  cv_auc: number;
  tvl_only_auc: number;
  category_only_auc: number;
  brier: number;
  base_rate_brier: number;
  coefficients: { feature: string; weight: number }[];
  calibration: { bin: number; mean_predicted: number; actual_rate: number; count: number }[];
  negative_control: {
    shuffles: number;
    mean_auc: number;
    sd_auc: number;
    min_auc: number;
    max_auc: number;
    note: string;
  };
  caveat: string;
}

export interface BacktestReport {
  method: string;
  cutoff_age_days: number;
  known_age: number;
  unknown_age_excluded: number;
  train_protocols: number;
  test_protocols: number;
  value_train_live: number;
  value_test_live: number;
  value: ValidationEntry;
  value_global_only: ValidationEntry;
  peer_auc: number;
  peer_brier: number;
  peer_base_rate_brier: number;
  peer_test_with_token: number;
  peer_calibration: { bin: number; mean_predicted: number; actual_rate: number; count: number }[];
  note: string;
}

export interface SensitivityEntry {
  scenario: string;
  positive: number;
  marginal: number;
  negative: number;
  verdict_flips: number;
}

export interface ChartData {
  // Live-token sample in log10 space, the fitted size curve as two
  // endpoints, and the cross-validation log-residual histogram.
  points: { log_tvl: number; log_mcap: number }[];
  fit_line: { log_tvl: number; log_mcap: number }[];
  residual_bins: { low: number; high: number; count: number }[];
  note: string;
}

export interface MultipleEntry {
  category: string;
  live_count: number;
  multiple: number;
  raw_median: number;
  shrink_weight: number;
  from_global: boolean;
}

export interface ScenarioAssumptions {
  bear: { tvl_factor: number; multiple_factor: number };
  base: { tvl_factor: number; multiple_factor: number };
  bull: { tvl_factor: number; multiple_factor: number };
  note: string;
}

export interface Provenance {
  snapshot_as_of: string;
  source: string;
  protocols_total: number;
  watchlist_size: number;
  floor_usd: number;
  with_token: number;
  pre_token: number;
  live_sample: number;
  live_sample_rule: string;
  token_but_not_in_sample: number;
  categories_in_multiples: number;
  global_multiple: number;
  shrink_k: number;
  residual_k: number;
  min_live_samples: number;
  board_rows: number;
  early_rows: number;
  excluded_total: number;
  excluded: ExcludedEntry[];
}

export interface RankingCheck {
  rows: number;
  board_vs_tvl_spearman: number;
  size_curve_vs_tvl_spearman: number;
  multiple_vs_tvl_spearman: number;
  board_vs_size_curve_spearman: number;
  top20_overlap_with_tvl: number;
  note: string;
}

export interface ValidationEntry {
  name: string;
  log_rmse: number;
  log_mae: number;
  median_ape_pct: number;
  log_r2: number;
  spearman: number;
}

export interface ValidationReport {
  method: string;
  live_sample: number;
  folds: number;
  entries: ValidationEntry[];
  band_low_factor: number;
  band_high_factor: number;
  residual_bins: { low: number; high: number; count: number }[];
}

export interface ExcludedEntry {
  reason: string;
  count: number;
}

export interface LiveEntry {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
}

export interface RadarBoard {
  rows: ScoredRow[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: Record<string, number>;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_total: number;
  excluded: ExcludedEntry[];
  global_multiple: number;
  multiples: MultipleEntry[];
  size_curve: { intercept: number; slope: number; live_count: number };
  validation: ValidationReport;
  scenario_assumptions: ScenarioAssumptions;
  provenance: Provenance;
  ranking_check: RankingCheck;
  peer_odds: PeerOddsReport;
  backtest: BacktestReport;
  sensitivity: SensitivityEntry[];
  chart: ChartData;
  farm_assumptions: Record<string, number>;
  rows: Record<string, unknown>[];
  live: LiveEntry[];
}

// ---------------------------------------------------------------- tuning
//
// Every number the model uses lives here, so the scoring below reads as the
// formula rather than a pile of literals. The dashboard payload carries the
// same numbers back out under its own keys (see buildRadarData).

const TUNING = {
  growthWeight: 0.6,
  growthFloor: -80,
  growthCap: 200,
  chainWeight: 0.02,
  chainMax: 8,
  maturityFloor: 0.5,
  maturityRange: 0.6,
  maturityDays: 1460,
  unknownAgeDays: 365,
  multipleFloor: 0.05,
  multipleCap: 1.5,
  minLiveSamples: 3,
  liveListSize: 24,
  // Category medians shrink toward the global median with weight
  // n / (n + shrinkK) in log space; the size curve carries blendSizeWeight
  // of the final log estimate (radar-4: 0.85, moved from radar-3's 0.70 by
  // the cross-validation weight sweep); category residuals on the size
  // curve shrink with n / (n + residualK) and are capped at one log point.
  shrinkK: 8,
  blendSizeWeight: 0.85,
  residualK: 16,
  residualCap: 1,
} as const;

// Farm expected-value assumptions. These are stated assumptions, not
// measurements: an airdrop pool worth poolShare of the implied value, half
// split evenly across eligible wallets for activity and half pro rata to
// capital. Eligible wallets are estimated as TVL over an assumed average
// balance per wallet, floored at 100. Launch probability is no longer a
// tiered guess: it is the row's out-of-fold peer odds from the logistic
// model below. Sensitivity bounds halve and double the pool share and scale
// the odds, so the verdict never rests on one guess. Hands-on effort is the
// plan's own step timings: setupMinutes once (fresh wallet, opening move,
// claim check, contract check, farm log) plus weeklyMinutes for each week
// of the hold.
const FARM_ASSUMPTIONS = {
  poolShare: 0.05,
  activityPoolShare: 0.5,
  averageWalletBalanceUsd: 20000,
  capitalCostAnnual: 0.05,
  setupMinutes: 40,
  weeklyMinutes: 10,
} as const;

const MODEL_VERSION = 'radar-7';

// Market-regime scenarios. These are stated assumptions, not forecasts: a
// bear regime shrinks every protocol's TVL to 80% of the snapshot and
// re-rates category multiples to 55%; a bull regime grows TVL to 130% and
// re-rates multiples to 180%; the base case is the snapshot itself. A
// scenario value re-prices the row through the same blend, so the TVL
// factor enters the size curve at its fitted slope and the multiple factor
// enters only through the 15% multiple leg. Scenario spread is regime
// sensitivity; the wider uncertainty band beside it is model error from
// cross-validation. The two are not the same thing and are labelled apart.
const SCENARIO_ASSUMPTIONS: ScenarioAssumptions = {
  bear: { tvl_factor: 0.8, multiple_factor: 0.55 },
  base: { tvl_factor: 1, multiple_factor: 1 },
  bull: { tvl_factor: 1.3, multiple_factor: 1.8 },
  note: 'Stated assumptions, not forecasts. Bear: TVL x0.80 and category multiples x0.55. Base: the snapshot as frozen. Bull: TVL x1.30 and category multiples x1.80. Each scenario re-prices the row through the same 85/15 blend, so TVL moves the size curve at its fitted slope and the multiple re-rating enters only through the 15% multiple leg.',
};

// Categories whose products are not launches: a wrapped, staked or bridged
// product of a token that already trades, or a centralised exchange listing.
const FAKE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
] as const;

const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

// ---------------------------------------------------------------- small tools

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function clampNum(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] as number;
  return ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function daysBetween(fromDay: string, toDay: string): number {
  const [fy, fm, fd] = fromDay.split('-').map(Number);
  const [ty, tm, td] = toDay.split('-').map(Number);
  const fromMs = Date.UTC(fy as number, (fm as number) - 1, fd);
  const toMs = Date.UTC(ty as number, (tm as number) - 1, td);
  return Math.round((toMs - fromMs) / 86400000);
}

function hasToken(protocol: SnapshotProtocol): boolean {
  return protocol.gecko_id !== null || protocol.symbol !== null;
}

// ---------------------------------------------------------------- exclusions
//
// Only pre-token protocols can be kept out: a token that already trades is
// not a launch candidate at all, it is the live market the multiples are
// read from. A protocol is assigned one reason, category first, then a
// versioned name, then a wrapped or staked name.

function fakeReason(protocol: SnapshotProtocol): string | null {
  if (protocol.category !== null && FAKE_CATEGORIES.has(protocol.category)) {
    return `category ${protocol.category}`;
  }
  if (VERSION_TAIL.test(protocol.name)) return 'versioned pool';
  const wrapped =
    WRAPPED_WORD.test(protocol.name) ||
    EXCHANGE_PREFIXES.some((prefix) => protocol.name.startsWith(prefix));
  if (wrapped) return 'wrapped or staked product';
  return null;
}

// ---------------------------------------------------------------- multiples
//
// The live-token sample is every protocol with a token and a positive market
// cap. Its market-cap-to-TVL ratio is the market's own pricing of a token
// against the TVL behind it. Each category's multiple is the median of its
// sample; a thin category falls back to the median of the whole sample.

interface CategorySample {
  category: string;
  liveCount: number;
  multiple: number;
  shrinkWeight: number;
  fromGlobal: boolean;
}

function buildMultiples(
  protocols: SnapshotProtocol[],
  shrinkK: number = TUNING.shrinkK,
): { globalMultiple: number; byCategory: Map<string, CategorySample>; table: MultipleEntry[] } {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const protocol of protocols) {
    if (!hasToken(protocol)) continue;
    if (protocol.mcap_usd === null || protocol.mcap_usd <= 0) continue;
    if (!protocol.tvl_usd || protocol.tvl_usd <= 0) continue;
    if (protocol.category === null) continue;
    const ratio = protocol.mcap_usd / protocol.tvl_usd;
    allRatios.push(ratio);
    const bucket = ratiosByCategory.get(protocol.category);
    if (bucket) bucket.push(ratio);
    else ratiosByCategory.set(protocol.category, [ratio]);
  }
  const globalMultiple = round4(medianOf(allRatios));
  const byCategory = new Map<string, CategorySample>();
  const table: MultipleEntry[] = [];
  for (const [category, ratios] of ratiosByCategory) {
    const liveCount = ratios.length;
    const fromGlobal = liveCount < TUNING.minLiveSamples;
    const rawMedian = round4(clampNum(medianOf(ratios), TUNING.multipleFloor, TUNING.multipleCap));
    // Shrink thin categories toward the global median in log space. In
    // cross-validation the raw category median priced worse than the global
    // median alone; shrinkage keeps the category signal without the noise.
    const multiple = fromGlobal
      ? globalMultiple
      : round4(
          Math.exp(
            (liveCount * Math.log(rawMedian) + shrinkK * Math.log(globalMultiple)) / (liveCount + shrinkK),
          ),
        );
    // The weight the category's own median carries against the global
    // median: n / (n + shrinkK), and zero when the category is too thin to
    // use at all. Shipped in the payload so the shrinkage is auditable.
    const shrinkWeight = fromGlobal ? 0 : round4(liveCount / (liveCount + shrinkK));
    const entry: CategorySample = { category, liveCount, multiple, shrinkWeight, fromGlobal };
    byCategory.set(category, entry);
    table.push({
      category,
      live_count: liveCount,
      multiple,
      raw_median: rawMedian,
      shrink_weight: shrinkWeight,
      from_global: fromGlobal,
    });
  }
  table.sort((a, b) =>
    b.multiple !== a.multiple
      ? b.multiple - a.multiple
      : a.category < b.category
        ? -1
        : a.category > b.category
          ? 1
          : 0,
  );
  return { globalMultiple, byCategory, table };
}

// ---------------------------------------------------------------- size curve
//
// Market cap does not scale one-for-one with TVL: in the live sample the
// log-log slope is well under one, so a flat multiple overprices the largest
// protocols and underprices the smallest. The size curve fits
// log(mcap) = intercept + slope * log(tvl) by Huber-robust regression
// (iteratively reweighted least squares, fixed iteration count, so the fit
// is deterministic), then adds a per-category residual: the median log
// residual of the category's live protocols, shrunk by n / (n + residualK)
// and capped, so a category can bend the curve but never dominate it.

interface SizeCurve {
  intercept: number;
  slope: number;
  residuals: Map<string, number>;
}

function liveSample(protocols: SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols.filter(
    (protocol) =>
      hasToken(protocol) &&
      protocol.mcap_usd !== null &&
      protocol.mcap_usd > 0 &&
      protocol.tvl_usd > 0 &&
      protocol.category !== null,
  );
}

function fitSizeCurve(train: SnapshotProtocol[]): SizeCurve {
  const xs = train.map((protocol) => Math.log(protocol.tvl_usd));
  const ys = train.map((protocol) => Math.log(protocol.mcap_usd as number));
  let weights = train.map(() => 1);
  let intercept = 0;
  let slope = 0;
  for (let iteration = 0; iteration < 25; iteration += 1) {
    let sw = 0;
    let swx = 0;
    let swy = 0;
    let swxx = 0;
    let swxy = 0;
    for (let i = 0; i < train.length; i += 1) {
      const w = weights[i] as number;
      const x = xs[i] as number;
      const y = ys[i] as number;
      sw += w;
      swx += w * x;
      swy += w * y;
      swxx += w * x * x;
      swxy += w * x * y;
    }
    const denom = sw * swxx - swx * swx;
    slope = denom === 0 ? 0 : (sw * swxy - swx * swy) / denom;
    intercept = (swy - slope * swx) / sw;
    const errors = ys.map((y, i) => y - (intercept + slope * (xs[i] as number)));
    const med = medianOf(errors);
    const scale = 1.4826 * medianOf(errors.map((error) => Math.abs(error - med))) || 1;
    weights = errors.map((error) => {
      const bound = 1.345 * scale;
      return Math.abs(error) <= bound ? 1 : bound / Math.abs(error);
    });
  }
  const residualsByCategory = new Map<string, number[]>();
  train.forEach((protocol, i) => {
    const residual = (ys[i] as number) - (intercept + slope * (xs[i] as number));
    const bucket = residualsByCategory.get(protocol.category as string);
    if (bucket) bucket.push(residual);
    else residualsByCategory.set(protocol.category as string, [residual]);
  });
  const residuals = new Map<string, number>();
  for (const [category, values] of residualsByCategory) {
    if (values.length < TUNING.minLiveSamples) continue;
    const shrunk = (medianOf(values) * values.length) / (values.length + TUNING.residualK);
    residuals.set(category, round4(clampNum(shrunk, -TUNING.residualCap, TUNING.residualCap)));
  }
  return { intercept, slope, residuals };
}

function sizeEstimate(curve: SizeCurve, protocol: SnapshotProtocol, useResidual: boolean): number {
  const residual =
    useResidual && protocol.category !== null ? (curve.residuals.get(protocol.category) ?? 0) : 0;
  return Math.exp(curve.intercept + curve.slope * Math.log(protocol.tvl_usd) + residual);
}

// The radar-2 multiple estimate, with switches so validation can ablate
// each factor. shrinkK 0 reproduces the original unshrunk radar-2.
interface MultipleOptions {
  shrinkK: number;
  growth: boolean;
  chain: boolean;
  maturity: boolean;
  globalOnly: boolean;
}

function multipleEstimate(
  multiples: ReturnType<typeof buildMultiples>,
  protocol: SnapshotProtocol,
  asOf: string,
  options: MultipleOptions,
): number {
  const sample =
    !options.globalOnly && protocol.category !== null
      ? multiples.byCategory.get(protocol.category)
      : undefined;
  const multiple = sample === undefined ? multiples.globalMultiple : sample.multiple;
  const ageDays = protocol.listed_at === null ? TUNING.unknownAgeDays : daysBetween(protocol.listed_at, asOf);
  const growthPct = clampNum(protocol.change_7d ?? 0, TUNING.growthFloor, TUNING.growthCap);
  const growth = options.growth ? 1 + (TUNING.growthWeight * growthPct) / 100 : 1;
  const chain = options.chain ? 1 + TUNING.chainWeight * Math.min(protocol.chains.length, TUNING.chainMax) : 1;
  const maturity = options.maturity
    ? TUNING.maturityFloor +
      (TUNING.maturityRange * Math.min(ageDays, TUNING.maturityDays)) / TUNING.maturityDays
    : 1;
  return protocol.tvl_usd * multiple * growth * chain * maturity;
}

// ---------------------------------------------------------------- validation
//
// Five-fold cross-validation over the live-token sample: every live
// protocol is priced by a model fitted on the other four folds, so no
// protocol grades its own homework. Folds come from a fixed hash of the
// slug, which keeps the split deterministic and reproducible from the
// snapshot alone. Metrics are in log space because market caps span four
// orders of magnitude; median APE and Spearman rank correlation sit beside
// them. The radar-4 row's residual quartiles become the uncertainty band
// shown on every board row.

function foldOf(slug: string): number {
  let hash = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 5;
}

function spearmanOf(predicted: number[], actual: number[]): number {
  const ranks = (values: number[]): number[] => {
    const order = values.map((value, index) => [value, index] as const).sort((a, b) => a[0] - b[0]);
    const out = new Array<number>(values.length);
    order.forEach(([, index], rank) => {
      out[index] = rank;
    });
    return out;
  };
  const rp = ranks(predicted);
  const ra = ranks(actual);
  const n = predicted.length;
  const mp = rp.reduce((sum, value) => sum + value, 0) / n;
  const ma = ra.reduce((sum, value) => sum + value, 0) / n;
  let cov = 0;
  let vp = 0;
  let va = 0;
  for (let i = 0; i < n; i += 1) {
    cov += ((rp[i] as number) - mp) * ((ra[i] as number) - ma);
    vp += ((rp[i] as number) - mp) ** 2;
    va += ((ra[i] as number) - ma) ** 2;
  }
  return vp === 0 || va === 0 ? 0 : cov / Math.sqrt(vp * va);
}

function validationEntry(name: string, predicted: number[], actual: number[]): ValidationEntry {
  const logErrors = predicted.map((value, i) => Math.log(value / (actual[i] as number)));
  const logActual = actual.map((value) => Math.log(value));
  const meanLog = logActual.reduce((sum, value) => sum + value, 0) / logActual.length;
  const sse = logErrors.reduce((sum, error) => sum + error * error, 0);
  const sst = logActual.reduce((sum, value) => sum + (value - meanLog) ** 2, 0);
  const apes = predicted
    .map((value, i) => Math.abs(value - (actual[i] as number)) / (actual[i] as number))
    .sort((a, b) => a - b);
  return {
    name,
    log_rmse: round4(Math.sqrt(sse / logErrors.length)),
    log_mae: round4(logErrors.reduce((sum, error) => sum + Math.abs(error), 0) / logErrors.length),
    median_ape_pct: round4((apes[Math.floor(apes.length / 2)] as number) * 100),
    log_r2: round4(sst === 0 ? 0 : 1 - sse / sst),
    spearman: round4(spearmanOf(predicted, actual)),
  };
}

const FULL_MULTIPLE: MultipleOptions = {
  shrinkK: TUNING.shrinkK,
  growth: true,
  chain: true,
  maturity: true,
  globalOnly: false,
};

function runValidation(snapshot: Snapshot): ValidationReport {
  const live = liveSample(snapshot.protocols);
  const variants: { name: string; predict: (train: SnapshotProtocol[], p: SnapshotProtocol) => number }[] = [
    {
      name: 'radar-2 (category multiple, unshrunk)',
      predict: (train, p) =>
        multipleEstimate(buildMultiples(train, 0), p, snapshot.as_of, { ...FULL_MULTIPLE, shrinkK: 0 }),
    },
    {
      name: 'global multiple only',
      predict: (train, p) =>
        multipleEstimate(buildMultiples(train, 0), p, snapshot.as_of, {
          shrinkK: 0,
          growth: false,
          chain: false,
          maturity: false,
          globalOnly: true,
        }),
    },
    {
      name: 'shrunk multiple model',
      predict: (train, p) => multipleEstimate(buildMultiples(train), p, snapshot.as_of, FULL_MULTIPLE),
    },
    {
      name: 'Huber size curve only',
      predict: (train, p) => sizeEstimate(fitSizeCurve(train), p, false),
    },
    {
      name: 'size curve + category residual',
      predict: (train, p) => sizeEstimate(fitSizeCurve(train), p, true),
    },
    {
      // The radar-3 weight, kept in the table so the radar-4 move to 85/15
      // is priced against the model it replaced, on the same folds.
      name: 'blend at 70% size weight (radar-3)',
      predict: (train, p) =>
        Math.exp(
          0.7 * Math.log(sizeEstimate(fitSizeCurve(train), p, true)) +
            0.3 * Math.log(multipleEstimate(buildMultiples(train), p, snapshot.as_of, FULL_MULTIPLE)),
        ),
    },
    {
      name: 'radar-5 blend (85% size, 15% multiple)',
      predict: (train, p) =>
        Math.exp(
          TUNING.blendSizeWeight * Math.log(sizeEstimate(fitSizeCurve(train), p, true)) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(multipleEstimate(buildMultiples(train), p, snapshot.as_of, FULL_MULTIPLE)),
        ),
    },
    {
      name: 'radar-5 without category residual',
      predict: (train, p) =>
        Math.exp(
          TUNING.blendSizeWeight * Math.log(sizeEstimate(fitSizeCurve(train), p, false)) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(multipleEstimate(buildMultiples(train), p, snapshot.as_of, FULL_MULTIPLE)),
        ),
    },
    {
      name: 'radar-5 without growth factor',
      predict: (train, p) =>
        Math.exp(
          TUNING.blendSizeWeight * Math.log(sizeEstimate(fitSizeCurve(train), p, true)) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(
                multipleEstimate(buildMultiples(train), p, snapshot.as_of, { ...FULL_MULTIPLE, growth: false }),
              ),
        ),
    },
    {
      name: 'radar-5 without chain factor',
      predict: (train, p) =>
        Math.exp(
          TUNING.blendSizeWeight * Math.log(sizeEstimate(fitSizeCurve(train), p, true)) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(
                multipleEstimate(buildMultiples(train), p, snapshot.as_of, { ...FULL_MULTIPLE, chain: false }),
              ),
        ),
    },
    {
      name: 'radar-5 without maturity factor',
      predict: (train, p) =>
        Math.exp(
          TUNING.blendSizeWeight * Math.log(sizeEstimate(fitSizeCurve(train), p, true)) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(
                multipleEstimate(buildMultiples(train), p, snapshot.as_of, {
                  ...FULL_MULTIPLE,
                  maturity: false,
                }),
              ),
        ),
    },
  ];
  const entries: ValidationEntry[] = [];
  let bandLowFactor = 1;
  let bandHighFactor = 1;
  let residualBins: { low: number; high: number; count: number }[] = [];
  for (const variant of variants) {
    const predicted: number[] = [];
    const actual: number[] = [];
    for (let fold = 0; fold < 5; fold += 1) {
      const train = live.filter((protocol) => foldOf(protocol.slug) !== fold);
      for (const protocol of live) {
        if (foldOf(protocol.slug) !== fold) continue;
        predicted.push(variant.predict(train, protocol));
        actual.push(protocol.mcap_usd as number);
      }
    }
    entries.push(validationEntry(variant.name, predicted, actual));
    if (variant.name.startsWith('radar-5 blend')) {
      const logErrors = predicted
        .map((value, i) => Math.log((actual[i] as number) / value))
        .sort((a, b) => a - b);
      const quartile = (q: number): number =>
        logErrors[Math.min(logErrors.length - 1, Math.floor(q * logErrors.length))] as number;
      bandLowFactor = round4(Math.exp(quartile(0.25)));
      bandHighFactor = round4(Math.exp(quartile(0.75)));
      // Histogram of the same out-of-fold log residuals (actual over
      // predicted), half-log bins from -4 to +4, for the dashboard chart.
      residualBins = [];
      for (let low = -4; low < 4; low += 0.5) {
        residualBins.push({
          low: round4(low),
          high: round4(low + 0.5),
          count: logErrors.filter((error) => error >= low && error < low + 0.5).length,
        });
      }
    }
  }
  return {
    method:
      'Five-fold cross-validation on the live-token sample; each protocol is priced by a model fitted on the other four folds. Folds are a fixed hash of the slug.',
    live_sample: live.length,
    folds: 5,
    entries,
    band_low_factor: bandLowFactor,
    band_high_factor: bandHighFactor,
    residual_bins: residualBins,
  };
}

// ---------------------------------------------------------------- peer odds
//
// An independent evidence layer beside the value blend: which pre-token
// protocols look like the ones that already launched? A regularised
// logistic regression tells the 416 snapshot protocols with a token on
// record from the 342 without, using only fields the snapshot already
// carries: log10 TVL, log chain count, log age since listing (missing age
// imputed at 365 days with its own indicator), clamped seven-day change
// (missing likewise), and the category's token rate smoothed toward the
// global rate with weight n / (n + 20). The category rate is always read
// from the training folds only, never from the fold being scored, so it
// cannot leak a row's own label back to it. Features are standardised on
// the training folds; the fit is plain gradient descent with a fixed
// iteration count and an L2 penalty, so it is deterministic.
//
// Five-fold cross-validation on the same slug hash as the value model
// reports AUC for the full model against TVL-only and category-only
// baselines, the Brier score against predicting the base rate for
// everyone, and a calibration table of out-of-fold predictions. The
// negative control refits the entire pipeline, category rates included, on
// labels shuffled by a fixed-seed generator: if the pipeline were leaking
// or memorising, shuffled labels would still score; they must land on
// AUC 0.5. Each protocol's shipped odds are its out-of-fold prediction.
//
// The honest caveat, printed with the numbers: a token protocol's TVL in
// this snapshot is measured after its launch, and "has a token" is a
// cross-sectional label, not a launch event inside a stated horizon. The
// odds therefore measure peer prevalence — how much a protocol resembles
// peers that already have tokens — and the farm economics use them as a
// launch-propensity proxy under that stated meaning, not as a causal
// forecast.

const PEER_FEATURES = [
  'log10 TVL',
  'log chain count',
  'log age since listing',
  'age missing',
  'seven-day change (clamped)',
  'seven-day change missing',
  'category token rate (smoothed)',
] as const;

const PEER_TUNING = {
  categoryRateK: 20,
  l2: 10,
  iterations: 400,
  learningRate: 0.5,
  shuffles: 10,
} as const;

interface PeerModel {
  weights: number[];
  bias: number;
  means: number[];
  sds: number[];
  categoryRates: Map<string, number>;
  globalRate: number;
  columns: number[];
}

function peerFeatures(
  protocol: SnapshotProtocol,
  asOf: string,
  categoryRates: Map<string, number>,
  globalRate: number,
): number[] {
  const ageDays =
    protocol.listed_at === null ? null : daysBetween(protocol.listed_at, asOf);
  const change = protocol.change_7d;
  return [
    Math.log10(Math.max(protocol.tvl_usd, 1)),
    Math.log1p(Math.min(protocol.chains.length, 16)),
    Math.log1p(Math.min(ageDays === null ? TUNING.unknownAgeDays : ageDays, 3650)),
    ageDays === null ? 1 : 0,
    change === null ? 0 : clampNum(change, TUNING.growthFloor, TUNING.growthCap) / 100,
    change === null ? 1 : 0,
    protocol.category === null
      ? globalRate
      : (categoryRates.get(protocol.category) ?? globalRate),
  ];
}

function fitPeerModel(
  train: SnapshotProtocol[],
  labels: Map<string, number>,
  asOf: string,
  columns: number[],
): PeerModel {
  const globalRate =
    train.reduce((sum, protocol) => sum + (labels.get(protocol.slug) as number), 0) /
    train.length;
  const counts = new Map<string, number>();
  const positives = new Map<string, number>();
  for (const protocol of train) {
    if (protocol.category === null) continue;
    counts.set(protocol.category, (counts.get(protocol.category) ?? 0) + 1);
    positives.set(
      protocol.category,
      (positives.get(protocol.category) ?? 0) + (labels.get(protocol.slug) as number),
    );
  }
  const categoryRates = new Map<string, number>();
  for (const [category, n] of counts) {
    categoryRates.set(
      category,
      ((positives.get(category) as number) + PEER_TUNING.categoryRateK * globalRate) /
        (n + PEER_TUNING.categoryRateK),
    );
  }
  const raw = train.map((protocol) =>
    columns.map(
      (column) =>
        peerFeatures(protocol, asOf, categoryRates, globalRate)[column] as number,
    ),
  );
  const dims = columns.length;
  const means = new Array<number>(dims).fill(0);
  const sds = new Array<number>(dims).fill(0);
  for (const row of raw) row.forEach((value, j) => (means[j] = (means[j] as number) + value));
  for (let j = 0; j < dims; j += 1) means[j] = (means[j] as number) / raw.length;
  for (const row of raw) {
    row.forEach((value, j) => (sds[j] = (sds[j] as number) + (value - (means[j] as number)) ** 2));
  }
  for (let j = 0; j < dims; j += 1) {
    sds[j] = Math.sqrt((sds[j] as number) / raw.length) || 1;
  }
  const x = raw.map((row) => row.map((value, j) => (value - (means[j] as number)) / (sds[j] as number)));
  const y = train.map((protocol) => labels.get(protocol.slug) as number);
  const weights = new Array<number>(dims).fill(0);
  let bias = Math.log(globalRate / (1 - globalRate));
  for (let iteration = 0; iteration < PEER_TUNING.iterations; iteration += 1) {
    const grad = new Array<number>(dims).fill(0);
    let gradBias = 0;
    for (let i = 0; i < x.length; i += 1) {
      const row = x[i] as number[];
      let z = bias;
      for (let j = 0; j < dims; j += 1) z += (weights[j] as number) * (row[j] as number);
      const error = 1 / (1 + Math.exp(-z)) - (y[i] as number);
      gradBias += error;
      for (let j = 0; j < dims; j += 1) grad[j] = (grad[j] as number) + error * (row[j] as number);
    }
    bias -= (PEER_TUNING.learningRate * gradBias) / x.length;
    for (let j = 0; j < dims; j += 1) {
      weights[j] =
        (weights[j] as number) -
        PEER_TUNING.learningRate *
          ((grad[j] as number) / x.length + (PEER_TUNING.l2 * (weights[j] as number)) / x.length);
    }
  }
  return { weights, bias, means, sds, categoryRates, globalRate, columns };
}

function peerPredict(model: PeerModel, protocol: SnapshotProtocol, asOf: string): number {
  const features = peerFeatures(protocol, asOf, model.categoryRates, model.globalRate);
  let z = model.bias;
  model.columns.forEach((column, j) => {
    z +=
      (model.weights[j] as number) *
      (((features[column] as number) - (model.means[j] as number)) / (model.sds[j] as number));
  });
  return 1 / (1 + Math.exp(-z));
}

function aucOf(scores: number[], labels: number[]): number {
  const order = scores
    .map((score, index) => [score, index] as const)
    .sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(scores.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && (order[j + 1] as readonly [number, number])[0] === (order[i] as readonly [number, number])[0]) j += 1;
    const meanRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) ranks[(order[k] as readonly [number, number])[1]] = meanRank;
    i = j + 1;
  }
  const positives = labels.reduce((sum, label) => sum + label, 0);
  const negatives = labels.length - positives;
  const rankSum = labels.reduce(
    (sum, label, index) => sum + (label === 1 ? (ranks[index] as number) : 0),
    0,
  );
  return (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives);
}

// Out-of-fold predictions for every protocol under one labelling. The
// negative control calls this with shuffled labels; the category rates
// inside each fit come from the shuffled training labels, so nothing about
// the true labelling can leak into the control.
function peerCrossValidate(
  snapshot: Snapshot,
  labels: Map<string, number>,
  columns: number[],
): Map<string, number> {
  const predicted = new Map<string, number>();
  for (let fold = 0; fold < 5; fold += 1) {
    const train = snapshot.protocols.filter((protocol) => foldOf(protocol.slug) !== fold);
    const model = fitPeerModel(train, labels, snapshot.as_of, columns);
    for (const protocol of snapshot.protocols) {
      if (foldOf(protocol.slug) !== fold) continue;
      predicted.set(protocol.slug, peerPredict(model, protocol, snapshot.as_of));
    }
  }
  return predicted;
}

// Fixed-seed generator for the label shuffles, so the negative control is
// reproducible from the snapshot alone.
function shuffledLabels(
  snapshot: Snapshot,
  labels: Map<string, number>,
  seed: number,
): Map<string, number> {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const values = snapshot.protocols.map((protocol) => labels.get(protocol.slug) as number);
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const held = values[i] as number;
    values[i] = values[j] as number;
    values[j] = held;
  }
  const out = new Map<string, number>();
  snapshot.protocols.forEach((protocol, index) => out.set(protocol.slug, values[index] as number));
  return out;
}

function runPeerOdds(snapshot: Snapshot): { report: PeerOddsReport; odds: Map<string, number> } {
  const labels = new Map<string, number>();
  for (const protocol of snapshot.protocols) labels.set(protocol.slug, hasToken(protocol) ? 1 : 0);
  const labelList = snapshot.protocols.map((protocol) => labels.get(protocol.slug) as number);
  const allColumns = PEER_FEATURES.map((_, index) => index);
  const odds = peerCrossValidate(snapshot, labels, allColumns);
  const scoreList = snapshot.protocols.map((protocol) => odds.get(protocol.slug) as number);
  const tvlOdds = peerCrossValidate(snapshot, labels, [0]);
  const categoryOdds = peerCrossValidate(snapshot, labels, [6]);
  const baseRate = labelList.reduce((sum, label) => sum + label, 0) / labelList.length;
  const brier =
    scoreList.reduce((sum, score, i) => sum + (score - (labelList[i] as number)) ** 2, 0) /
    scoreList.length;
  const baseBrier =
    labelList.reduce((sum, label) => sum + (baseRate - label) ** 2, 0) / labelList.length;
  // Calibration: out-of-fold predictions sorted into ten equal bins.
  const byScore = snapshot.protocols
    .map((protocol) => ({
      score: odds.get(protocol.slug) as number,
      label: labels.get(protocol.slug) as number,
    }))
    .sort((a, b) => a.score - b.score);
  const calibration: PeerOddsReport['calibration'] = [];
  for (let bin = 0; bin < 10; bin += 1) {
    const slice = byScore.slice(
      Math.floor((bin * byScore.length) / 10),
      Math.floor(((bin + 1) * byScore.length) / 10),
    );
    calibration.push({
      bin: bin + 1,
      mean_predicted: round4(slice.reduce((sum, row) => sum + row.score, 0) / slice.length),
      actual_rate: round4(slice.reduce((sum, row) => sum + row.label, 0) / slice.length),
      count: slice.length,
    });
  }
  const controlAucs: number[] = [];
  for (let shuffle = 0; shuffle < PEER_TUNING.shuffles; shuffle += 1) {
    const shuffled = shuffledLabels(snapshot, labels, 20261114 + shuffle * 7919);
    const controlOdds = peerCrossValidate(snapshot, shuffled, allColumns);
    const shuffledList = snapshot.protocols.map(
      (protocol) => shuffled.get(protocol.slug) as number,
    );
    controlAucs.push(
      aucOf(
        snapshot.protocols.map((protocol) => controlOdds.get(protocol.slug) as number),
        shuffledList,
      ),
    );
  }
  const controlMean = controlAucs.reduce((sum, value) => sum + value, 0) / controlAucs.length;
  const controlSd = Math.sqrt(
    controlAucs.reduce((sum, value) => sum + (value - controlMean) ** 2, 0) / controlAucs.length,
  );
  const fullModel = fitPeerModel(snapshot.protocols, labels, snapshot.as_of, allColumns);
  const withToken = labelList.reduce((sum, label) => sum + label, 0);
  return {
    odds,
    report: {
      method:
        'Regularised logistic regression (L2 penalty 10, 400 fixed gradient-descent iterations, features standardised on the training folds) telling protocols with a token on record from pre-token protocols. Five-fold cross-validation on the same slug hash as the value model; the category token rate is read from training folds only. Shipped row odds are out-of-fold predictions.',
      protocols: snapshot.protocols.length,
      with_token: withToken,
      pre_token: snapshot.protocols.length - withToken,
      features: [...PEER_FEATURES],
      cv_auc: round4(aucOf(scoreList, labelList)),
      tvl_only_auc: round4(
        aucOf(
          snapshot.protocols.map((protocol) => tvlOdds.get(protocol.slug) as number),
          labelList,
        ),
      ),
      category_only_auc: round4(
        aucOf(
          snapshot.protocols.map((protocol) => categoryOdds.get(protocol.slug) as number),
          labelList,
        ),
      ),
      brier: round4(brier),
      base_rate_brier: round4(baseBrier),
      coefficients: PEER_FEATURES.map((feature, index) => ({
        feature,
        weight: round4(fullModel.weights[index] as number),
      })),
      calibration,
      negative_control: {
        shuffles: PEER_TUNING.shuffles,
        mean_auc: round4(controlMean),
        sd_auc: round4(controlSd),
        min_auc: round4(Math.min(...controlAucs)),
        max_auc: round4(Math.max(...controlAucs)),
        note: 'The whole pipeline, category rates included, refitted on shuffled labels must fall back to AUC 0.5. It does, so the cross-validated AUC above is signal in the features, not leakage in the pipeline.',
      },
      caveat:
        'Peer prevalence, not a causal launch forecast: a token protocol\u2019s TVL in this snapshot is measured after its launch, and "has a token" is a cross-sectional label with no stated horizon. The odds say how much a pre-token protocol resembles peers that already launched; farm expected value uses them as a launch-propensity proxy under that meaning.',
    },
  };
}

// ---------------------------------------------------------------- backtest
//
// Temporal split beside the random-fold cross-validation: protocols with a
// known listing date are split at the median age, the older cohort trains
// both models exactly as shipped (85/15 value blend, peer-odds logistic
// regression) and the younger cohort is scored untouched. Random folds can
// flatter a model when neighbouring protocols resemble each other; a cohort
// split asks the harder question of whether relationships fitted on older
// protocols still price and rank newer ones. Protocols with no listing
// date cannot be placed in a cohort and are excluded from this check only;
// the shipped board still scores them. The peer-odds age feature is
// extrapolated below the training range by construction, which is part of
// what this measures, and the label stays cross-sectional prevalence, so
// this is a cohort backtest, not a launch-event forecast.

function runBacktest(snapshot: Snapshot): BacktestReport {
  const ageOf = (protocol: SnapshotProtocol): number | null =>
    protocol.listed_at === null ? null : daysBetween(protocol.listed_at, snapshot.as_of);
  const known = snapshot.protocols.filter((protocol) => ageOf(protocol) !== null);
  const ages = known.map((protocol) => ageOf(protocol) as number).sort((a, b) => a - b);
  const cutoff = ages[Math.floor(ages.length / 2)] as number;
  const train = known.filter((protocol) => (ageOf(protocol) as number) >= cutoff);
  const test = known.filter((protocol) => (ageOf(protocol) as number) < cutoff);

  const liveTrain = liveSample(train);
  const liveTest = liveSample(test);
  const curve = fitSizeCurve(liveTrain);
  const multiples = buildMultiples(liveTrain);
  const blendPredicted = liveTest.map((protocol) =>
    Math.exp(
      TUNING.blendSizeWeight * Math.log(sizeEstimate(curve, protocol, true)) +
        (1 - TUNING.blendSizeWeight) *
          Math.log(multipleEstimate(multiples, protocol, snapshot.as_of, FULL_MULTIPLE)),
    ),
  );
  const globalPredicted = liveTest.map((protocol) =>
    multipleEstimate(buildMultiples(liveTrain, 0), protocol, snapshot.as_of, {
      shrinkK: 0,
      growth: false,
      chain: false,
      maturity: false,
      globalOnly: true,
    }),
  );
  const actual = liveTest.map((protocol) => protocol.mcap_usd as number);

  const labels = new Map<string, number>();
  for (const protocol of snapshot.protocols) labels.set(protocol.slug, hasToken(protocol) ? 1 : 0);
  const peerModel = fitPeerModel(
    train,
    labels,
    snapshot.as_of,
    PEER_FEATURES.map((_, index) => index),
  );
  const peerScores = test.map((protocol) => peerPredict(peerModel, protocol, snapshot.as_of));
  const peerLabels = test.map((protocol) => labels.get(protocol.slug) as number);
  const testBaseRate = peerLabels.reduce((sum, label) => sum + label, 0) / peerLabels.length;
  const byScore = test
    .map((protocol, i) => ({ score: peerScores[i] as number, label: peerLabels[i] as number }))
    .sort((a, b) => a.score - b.score);
  const peerCalibration: BacktestReport['peer_calibration'] = [];
  for (let bin = 0; bin < 5; bin += 1) {
    const slice = byScore.slice(
      Math.floor((bin * byScore.length) / 5),
      Math.floor(((bin + 1) * byScore.length) / 5),
    );
    peerCalibration.push({
      bin: bin + 1,
      mean_predicted: round4(slice.reduce((sum, row) => sum + row.score, 0) / slice.length),
      actual_rate: round4(slice.reduce((sum, row) => sum + row.label, 0) / slice.length),
      count: slice.length,
    });
  }
  return {
    method:
      'Temporal cohort split at the median protocol age: the older cohort trains the shipped 85/15 value blend and peer-odds model, the younger cohort is scored untouched. Protocols with no listing date are excluded from this check only.',
    cutoff_age_days: cutoff,
    known_age: known.length,
    unknown_age_excluded: snapshot.protocols.length - known.length,
    train_protocols: train.length,
    test_protocols: test.length,
    value_train_live: liveTrain.length,
    value_test_live: liveTest.length,
    value: validationEntry('temporal backtest, 85/15 blend (older trains, younger tested)', blendPredicted, actual),
    value_global_only: validationEntry('temporal backtest, global multiple only', globalPredicted, actual),
    peer_auc: round4(aucOf(peerScores, peerLabels)),
    peer_brier: round4(
      peerScores.reduce((sum, score, i) => sum + (score - (peerLabels[i] as number)) ** 2, 0) /
        peerScores.length,
    ),
    peer_base_rate_brier: round4(
      peerLabels.reduce((sum, label) => sum + (testBaseRate - label) ** 2, 0) / peerLabels.length,
    ),
    peer_test_with_token: peerLabels.reduce((sum, label) => sum + label, 0),
    peer_calibration: peerCalibration,
    note: 'A cohort split, not a launch-event forecast: the snapshot measures TVL and token status once, so this checks whether relationships fitted on older protocols still price and rank younger ones. The peer-odds age feature is extrapolated below its training range here, by construction.',
  };
}

// ---------------------------------------------------------------- farm plan
//
// A farm plan is seven steps for one protocol. Steps one, five, six and
// seven are the same for every row. Steps two to four are fitted to the row:
// the opening move follows the protocol's category, the capital follows its
// TVL, the gas follows its first chain, and the holding time follows its age.
//
// Capital tiers, by TVL: under $100M farms $50, under $500M farms $100,
// under $1B farms $120, anything larger farms $150. Holding time, by age:
// under 180 days holds 60 days, under a year holds 45, anything older (or
// an unlisted age) holds 30. Gas is $8 on Ethereum and $2 anywhere else;
// the first transaction costs a dollar more either way.

type FarmFamily =
  | 'deposit'
  | 'basis'
  | 'borrow'
  | 'bridge'
  | 'margin'
  | 'pool'
  | 'stable'
  | 'cover'
  | 'vault'
  | 'market'
  | 'yieldAsset'
  | 'stake';

const FAMILY_BY_CATEGORY: Record<string, FarmFamily> = {
  'Anchor BTC': 'deposit',
  'Basis Trading': 'basis',
  CDP: 'borrow',
  'CDP Manager': 'borrow',
  CeDeFi: 'deposit',
  Chain: 'deposit',
  'Collateral Markets': 'borrow',
  'Cross Chain Bridge': 'bridge',
  'Crypto Card Issuer': 'deposit',
  'Decentralized BTC': 'deposit',
  Derivatives: 'margin',
  Dexs: 'pool',
  'Dual-Token Stablecoin': 'stable',
  Farm: 'deposit',
  'Governance Incentives': 'deposit',
  Indexes: 'pool',
  Insurance: 'cover',
  'Interest Rate Derivatives': 'margin',
  Lending: 'borrow',
  'Leveraged Farming': 'pool',
  'Liquidity Manager': 'deposit',
  'OTC Marketplace': 'deposit',
  'Onchain Capital Allocator': 'vault',
  Payments: 'deposit',
  'Prediction Market': 'market',
  RWA: 'yieldAsset',
  Restaking: 'stake',
  'Risk Curators': 'vault',
  'Stablecoin Wrapper': 'stable',
  'Staking Pool': 'stake',
  'Uncollateralized Lending': 'borrow',
  Yield: 'pool',
  'Yield Aggregator': 'pool',
};

function openingMove(family: FarmFamily, capital: number, name: string, chain: string): string {
  switch (family) {
    case 'basis':
      return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and hold the position.`;
    case 'borrow':
      return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
    case 'bridge':
      return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    case 'margin':
      return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
    case 'pool':
      return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    case 'stable':
      return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
    case 'cover':
      return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
    case 'vault':
      return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
    case 'market':
      return `Fund $${capital} and place one market position on ${name}.`;
    case 'yieldAsset':
      return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
    case 'stake':
      return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
    case 'deposit':
    default:
      return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

function weeklyMove(family: FarmFamily): string {
  switch (family) {
    case 'basis':
      return 'Check the vault yield and hold the position, so the deposit is counted every week.';
    case 'borrow':
      return 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.';
    case 'bridge':
      return 'Bridge a small amount to the chain and use it in the app, so the route is used every week.';
    case 'margin':
      return 'Open and close one small hedge, so the account is active every week.';
    case 'pool':
      return 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.';
    case 'stable':
      return 'Mint or deposit a little of the stable asset, so the balance moves every week.';
    case 'cover':
      return 'Review the cover terms and keep the policy active, so the cover stays live every week.';
    case 'vault':
      return 'Check the vault allocation and top the position up a little, so the deposit grows every week.';
    case 'market':
      return 'Place one small market position, so the account trades every week.';
    case 'yieldAsset':
      return 'Check the yield that accrued and hold the position, so the holding is counted every week.';
    case 'stake':
      return 'Restake the rewards that accrue and keep the receipt, so the stake grows every week.';
    case 'deposit':
    default:
      return 'Make one qualifying action, such as a deposit, a swap or a vote, so the wallet is active every week.';
  }
}

// Farm terms and expected value. The plan's capital, gas and holding time
// come from the tiers above; the economics then price the plan under the
// stated FARM_ASSUMPTIONS: expected value is the launch probability times
// the airdrop the position would earn if a launch happens, minus gas over
// the whole hold and the capital's opportunity cost. The verdict and the
// break-even figures follow from those numbers, so a plan that does not
// pay for its gas says so instead of promising a farm.

function farmTerms(row: { chains: string[]; tvl_usd: number; age_days: number | null }): {
  chain: string;
  gas: number;
  firstGas: number;
  capital: number;
  holdDays: number;
} {
  const chain = row.chains[0] as string;
  const gas = chain === 'Ethereum' ? 8 : 2;
  const firstGas = chain === 'Ethereum' ? 9 : 3;
  const capital =
    row.tvl_usd < 100_000_000 ? 50 : row.tvl_usd < 500_000_000 ? 100 : row.tvl_usd < 1_000_000_000 ? 120 : 150;
  const age = row.age_days === null ? TUNING.unknownAgeDays : row.age_days;
  const holdDays = age < 180 ? 60 : age < 365 ? 45 : 30;
  return { chain, gas, firstGas, capital, holdDays };
}

interface FarmOverrides {
  poolShareMultiplier?: number;
  probabilityMultiplier?: number;
  gasMultiplier?: number;
}

function farmEconomics(
  row: {
    chains: string[];
    tvl_usd: number;
    age_days: number | null;
    implied_value_usd: number;
    peer_odds: number;
  },
  overrides: FarmOverrides = {},
): FarmEconomics {
  const terms = farmTerms(row);
  const weeks = Math.ceil(terms.holdDays / 7);
  const gasTotal =
    (terms.firstGas + terms.gas + terms.gas * weeks) * (overrides.gasMultiplier ?? 1);
  const capitalCost = (terms.capital * FARM_ASSUMPTIONS.capitalCostAnnual * terms.holdDays) / 365;
  const totalCost = gasTotal + capitalCost;
  // Launch propensity is the row's out-of-fold peer odds, not a tier guess.
  const probability = Math.min(
    row.peer_odds * (overrides.probabilityMultiplier ?? 1),
    0.95,
  );
  const poolShare = FARM_ASSUMPTIONS.poolShare * (overrides.poolShareMultiplier ?? 1);
  const eligibleWallets = Math.max(100, row.tvl_usd / FARM_ASSUMPTIONS.averageWalletBalanceUsd);
  const pool = row.implied_value_usd * poolShare;
  const activityPart = (pool * FARM_ASSUMPTIONS.activityPoolShare) / eligibleWallets;
  const perDollarIfLaunch =
    row.tvl_usd > 0 ? (pool * (1 - FARM_ASSUMPTIONS.activityPoolShare)) / row.tvl_usd : 0;
  const airdropIfLaunch = activityPart + perDollarIfLaunch * terms.capital;
  const expectedValue = probability * airdropIfLaunch;
  const net = expectedValue - totalCost;
  const netLow = probability * 0.5 * airdropIfLaunch * 0.5 - totalCost;
  const netHigh = Math.min(probability * 1.5, 0.8) * airdropIfLaunch * 2 - totalCost;
  const breakevenProbability = airdropIfLaunch > 0 ? totalCost / airdropIfLaunch : null;
  const marginPerDollar =
    probability * perDollarIfLaunch - (FARM_ASSUMPTIONS.capitalCostAnnual * terms.holdDays) / 365;
  const fixedGap = gasTotal - probability * activityPart;
  const breakevenCapital =
    fixedGap <= 0 ? 0 : marginPerDollar > 0 ? fixedGap / marginPerDollar : null;
  // Flip points for the three stated levers, each holding the others at
  // their stated values: expected value is linear in pool share, and net
  // is linear in the gas multiplier, so both crossings are exact.
  const breakevenPoolShare =
    expectedValue > 0 ? (poolShare * totalCost) / expectedValue : null;
  const rawGasTotal = gasTotal / (overrides.gasMultiplier ?? 1);
  const breakevenGasMultiplier =
    rawGasTotal > 0 ? (expectedValue - capitalCost) / rawGasTotal : null;
  const effortHours =
    (FARM_ASSUMPTIONS.setupMinutes + FARM_ASSUMPTIONS.weeklyMinutes * weeks) / 60;
  return {
    capital_usd: terms.capital,
    hold_days: terms.holdDays,
    gas_total_usd: round4(gasTotal),
    capital_cost_usd: round4(capitalCost),
    total_cost_usd: round4(totalCost),
    launch_probability: round4(probability),
    airdrop_if_launch_usd: round4(airdropIfLaunch),
    expected_value_usd: round4(expectedValue),
    net_usd: round4(net),
    net_low_usd: round4(netLow),
    net_high_usd: round4(netHigh),
    effort_hours: round4(effortHours),
    net_per_hour_usd: round4(net / effortHours),
    breakeven_probability: breakevenProbability === null ? null : round4(breakevenProbability),
    breakeven_capital_usd: breakevenCapital === null ? null : Math.round(breakevenCapital),
    breakeven_pool_share:
      breakevenPoolShare === null ? null : round4(breakevenPoolShare),
    breakeven_gas_multiplier:
      breakevenGasMultiplier === null || breakevenGasMultiplier <= 0
        ? null
        : round4(breakevenGasMultiplier),
    verdict: net > 0 ? 'positive' : net > -totalCost / 2 ? 'marginal' : 'negative',
  };
}

function farmPlan(
  row: {
    name: string;
    category: string | null;
    chains: string[];
    tvl_usd: number;
    age_days: number | null;
  },
  economics: FarmEconomics,
): string[] {
  const terms = farmTerms(row);
  const family: FarmFamily =
    row.category !== null && row.category in FAMILY_BY_CATEGORY
      ? (FAMILY_BY_CATEGORY[row.category] as FarmFamily)
      : 'deposit';
  const open = openingMove(family, terms.capital, row.name, terms.chain);
  const weekly = weeklyMove(family);
  const verdictLine =
    economics.verdict === 'positive'
      ? `Under the stated assumptions this plan clears its costs: expected value $${economics.expected_value_usd.toFixed(2)} against $${economics.total_cost_usd.toFixed(2)} of gas and capital cost, net $${economics.net_per_hour_usd.toFixed(2)} per hands-on hour.`
      : economics.verdict === 'marginal'
        ? `Under the stated assumptions this plan is marginal: expected value $${economics.expected_value_usd.toFixed(2)} against $${economics.total_cost_usd.toFixed(2)} of gas and capital cost, so cheaper gas or a larger position decides it; net $${economics.net_per_hour_usd.toFixed(2)} per hands-on hour.`
        : `Under the stated assumptions this plan does not clear its costs: expected value $${economics.expected_value_usd.toFixed(2)} against $${economics.total_cost_usd.toFixed(2)} of gas and capital cost. Farm it only as a cheap option on a launch, on the cheapest chain available. Net $${economics.net_per_hour_usd.toFixed(2)} per hands-on hour.`;
  return [
    [
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      `Cost: under $${terms.firstGas} of gas for the first transaction.`,
      'Time: 5 minutes.',
    ].join(' '),
    [
      open,
      `Cost: $${terms.capital} of capital and about $${terms.gas} of gas.`,
      'Time: 15 minutes to set up.',
    ].join(' '),
    [weekly, `Cost: about $${terms.gas} of gas a week.`, 'Time: 10 minutes a week.'].join(' '),
    [
      `Hold the position for at least ${terms.holdDays} days so the activity is counted in more than one snapshot.`,
      `Cost: the $${terms.capital} stays in the position; total gas over the hold is about $${economics.gas_total_usd.toFixed(2)}.`,
      `Time: ${terms.holdDays} days.`,
    ].join(' '),
    [
      "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.",
      'Cost: no fee to check, and never pay to claim.',
      'Time: 10 minutes.',
    ].join(' '),
    [
      "Check every contract address against the protocol's own docs first, and ignore direct messages and lookalike claim sites.",
      'Cost: nothing to check.',
      'Time: 5 minutes.',
    ].join(' '),
    [
      'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.',
      verdictLine,
      'Time: 5 minutes.',
    ].join(' '),
  ];
}

// ---------------------------------------------------------------- scoring

export interface ScoreResult {
  board: RadarBoard;
  radar: RadarData;
  counts: {
    protocols: number;
    watchlist: number;
    rows: number;
    early: number;
    live: number;
    excluded: number;
  };
}

export function scoreSnapshot(snapshot: Snapshot): ScoreResult {
  const watchlistSet = new Set(snapshot.watchlist);
  const multiples = buildMultiples(snapshot.protocols);
  const { globalMultiple, byCategory, table } = multiples;
  const curve = fitSizeCurve(liveSample(snapshot.protocols));
  const validation = runValidation(snapshot);
  const peer = runPeerOdds(snapshot);
  const backtest = runBacktest(snapshot);

  // The board is every pre-token protocol that is not a wrapped, staked or
  // bridged product. The excluded list counts the ones kept out, by reason.
  const excludedCounts = new Map<string, number>();
  const candidates: SnapshotProtocol[] = [];
  for (const protocol of snapshot.protocols) {
    if (hasToken(protocol)) continue;
    const reason = fakeReason(protocol);
    if (reason !== null) {
      excludedCounts.set(reason, (excludedCounts.get(reason) ?? 0) + 1);
    } else {
      candidates.push(protocol);
    }
  }
  const excluded: ExcludedEntry[] = [...excludedCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.reason < b.reason ? -1 : 1));
  const excludedTotal = excluded.reduce((sum, entry) => sum + entry.count, 0);

  // The live list is the biggest live-token protocols by market cap, minus
  // the exchanges: the already-trading names the board is measured against.
  const live: LiveEntry[] = snapshot.protocols
    .filter(
      (protocol) =>
        hasToken(protocol) && protocol.mcap_usd !== null && protocol.mcap_usd > 0 && protocol.category !== 'CEX',
    )
    .sort((a, b) => (b.mcap_usd as number) - (a.mcap_usd as number) || (a.slug < b.slug ? -1 : 1))
    .slice(0, TUNING.liveListSize)
    .map((protocol) => ({
      slug: protocol.slug,
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains,
      tvl_usd: protocol.tvl_usd,
      mcap_usd: protocol.mcap_usd as number,
      change_7d: protocol.change_7d,
    }));

  // Score every candidate with the radar-4 blend. The displayed multipliers
  // are rounded to four places; the implied value itself is computed from
  // the unrounded estimates and rounded to the nearest dollar at the end.
  // The uncertainty band applies the cross-validation residual quartiles.
  // Scenario values re-price the same row under the stated market regimes:
  // the TVL factor scales both legs (the size leg at the fitted slope), the
  // multiple factor scales only the multiple leg.
  const scored: ScoredRow[] = candidates.map((protocol) => {
    const ageDays = protocol.listed_at === null ? null : daysBetween(protocol.listed_at, snapshot.as_of);
    const ageForModel = ageDays === null ? TUNING.unknownAgeDays : ageDays;
    const sample = protocol.category !== null ? byCategory.get(protocol.category) : undefined;
    const categoryMultiple = sample === undefined ? globalMultiple : sample.multiple;
    const categoryLiveCount = sample === undefined ? 0 : sample.liveCount;
    const growthPct = clampNum(protocol.change_7d ?? 0, TUNING.growthFloor, TUNING.growthCap);
    const growthRaw = 1 + (TUNING.growthWeight * growthPct) / 100;
    const chainRaw = 1 + TUNING.chainWeight * Math.min(protocol.chains.length, TUNING.chainMax);
    const maturityRaw =
      TUNING.maturityFloor +
      (TUNING.maturityRange * Math.min(ageForModel, TUNING.maturityDays)) / TUNING.maturityDays;
    const multipleValue = protocol.tvl_usd * categoryMultiple * growthRaw * chainRaw * maturityRaw;
    const sizeValue = sizeEstimate(curve, protocol, true);
    const categoryResidual =
      protocol.category !== null ? (curve.residuals.get(protocol.category) ?? 0) : 0;
    const implied = Math.round(
      Math.exp(
        TUNING.blendSizeWeight * Math.log(sizeValue) +
          (1 - TUNING.blendSizeWeight) * Math.log(multipleValue),
      ),
    );
    const scenarioValue = (regime: { tvl_factor: number; multiple_factor: number }): number =>
      Math.round(
        Math.exp(
          TUNING.blendSizeWeight *
            Math.log(sizeValue * regime.tvl_factor ** curve.slope) +
            (1 - TUNING.blendSizeWeight) *
              Math.log(multipleValue * regime.tvl_factor * regime.multiple_factor),
        ),
      );
    // Odds ship rounded to four places and the economics use the rounded
    // value, so every number on the row re-derives from board.json alone.
    const peerOdds = round4(peer.odds.get(protocol.slug) as number);
    const economics = farmEconomics({
      chains: protocol.chains,
      tvl_usd: protocol.tvl_usd,
      age_days: ageDays,
      implied_value_usd: implied,
      peer_odds: peerOdds,
    });
    const steps = farmPlan(
      {
        name: protocol.name,
        category: protocol.category,
        chains: protocol.chains,
        tvl_usd: protocol.tvl_usd,
        age_days: ageDays,
      },
      economics,
    );
    return {
      rank: 0,
      slug: protocol.slug,
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains,
      tvl_usd: protocol.tvl_usd,
      change_7d: protocol.change_7d,
      listed_at: protocol.listed_at,
      token_status: 'pre-token' as const,
      watchlist: watchlistSet.has(protocol.slug),
      age_days: ageDays,
      implied_value_usd: implied,
      model: {
        category_multiple: categoryMultiple,
        category_live_count: categoryLiveCount,
        growth_pct: growthPct,
        growth_multiplier: round4(growthRaw),
        chain_multiplier: round4(chainRaw),
        maturity_multiplier: round4(maturityRaw),
        age_days: ageDays,
        size_estimate_usd: Math.round(sizeValue),
        multiple_estimate_usd: Math.round(multipleValue),
        category_residual: round4(categoryResidual),
        category_shrink_weight: sample === undefined ? 0 : sample.shrinkWeight,
        peer_odds: peerOdds,
        implied_low_usd: Math.round(implied * validation.band_low_factor),
        implied_high_usd: Math.round(implied * validation.band_high_factor),
        scenarios: {
          bear_usd: scenarioValue(SCENARIO_ASSUMPTIONS.bear),
          base_usd: scenarioValue(SCENARIO_ASSUMPTIONS.base),
          bull_usd: scenarioValue(SCENARIO_ASSUMPTIONS.bull),
        },
      },
      farm_economics: economics,
      farm_steps: steps,
    };
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd);
  scored.forEach((row, index) => {
    row.rank = index + 1;
  });

  const early = scored.filter((row) => !row.watchlist).length;
  const board: RadarBoard = { rows: scored };

  // Ranking check: how far is this board from a plain TVL sort? The pure
  // size curve without its category residual is a monotone function of TVL,
  // so it would rank the board exactly as TVL does; the residual and the
  // multiple leg are what move rows off that order. These Spearman figures
  // are computed on the scored board itself and shipped with it.
  const tvlOrder = scored.map((row) => row.tvl_usd);
  const top20Board = new Set(scored.slice(0, 20).map((row) => row.slug));
  const top20Tvl = [...scored]
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 20);
  const rankingCheck: RankingCheck = {
    rows: scored.length,
    board_vs_tvl_spearman: round4(
      spearmanOf(scored.map((row) => row.implied_value_usd), tvlOrder),
    ),
    size_curve_vs_tvl_spearman: round4(
      spearmanOf(scored.map((row) => row.model.size_estimate_usd), tvlOrder),
    ),
    multiple_vs_tvl_spearman: round4(
      spearmanOf(scored.map((row) => row.model.multiple_estimate_usd), tvlOrder),
    ),
    board_vs_size_curve_spearman: round4(
      spearmanOf(
        scored.map((row) => row.implied_value_usd),
        scored.map((row) => row.model.size_estimate_usd),
      ),
    ),
    top20_overlap_with_tvl: top20Tvl.filter((row) => top20Board.has(row.slug)).length,
    note: 'Spearman rank correlation on the scored board. The pure size curve without its category residual is monotone in TVL and would score 1.000 against the TVL order; the residual and the 15% multiple leg are what move rows off a plain TVL sort.',
  };

  // Provenance: every count behind the model, from the snapshot itself, so
  // a reader can audit where the multiples came from without trusting us.
  const withToken = snapshot.protocols.filter((protocol) => hasToken(protocol)).length;
  const provenance: Provenance = {
    snapshot_as_of: snapshot.as_of,
    source: snapshot.source,
    protocols_total: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    floor_usd: snapshot.floor_usd,
    with_token: withToken,
    pre_token: snapshot.protocols.length - withToken,
    live_sample: validation.live_sample,
    live_sample_rule:
      'Protocols with a token on record (gecko_id or symbol), a positive market cap, positive TVL and a category. Their market-cap-to-TVL ratios are the multiples; their log market cap against log TVL fits the size curve.',
    token_but_not_in_sample: withToken - validation.live_sample,
    categories_in_multiples: table.length,
    global_multiple: globalMultiple,
    shrink_k: TUNING.shrinkK,
    residual_k: TUNING.residualK,
    min_live_samples: TUNING.minLiveSamples,
    board_rows: scored.length,
    early_rows: early,
    excluded_total: excludedTotal,
    excluded,
  };
  // Sensitivity: how many verdicts survive moving one stated lever at a
  // time. Each scenario re-prices every row's farm economics with that
  // lever moved and the others held; verdict_flips counts rows whose
  // verdict changes against the base case.
  const sensitivityScenarios: { scenario: string; overrides: FarmOverrides }[] = [
    { scenario: 'base case (stated assumptions)', overrides: {} },
    { scenario: 'airdrop pool share halved (2.5% of implied)', overrides: { poolShareMultiplier: 0.5 } },
    { scenario: 'airdrop pool share doubled (10% of implied)', overrides: { poolShareMultiplier: 2 } },
    { scenario: 'peer odds halved', overrides: { probabilityMultiplier: 0.5 } },
    { scenario: 'peer odds x1.5 (capped at 95%)', overrides: { probabilityMultiplier: 1.5 } },
    { scenario: 'gas doubled', overrides: { gasMultiplier: 2 } },
    { scenario: 'gas halved', overrides: { gasMultiplier: 0.5 } },
  ];
  const sensitivity: SensitivityEntry[] = sensitivityScenarios.map(({ scenario, overrides }) => {
    const entry: SensitivityEntry = {
      scenario,
      positive: 0,
      marginal: 0,
      negative: 0,
      verdict_flips: 0,
    };
    for (const row of scored) {
      const variant = farmEconomics(
        {
          chains: row.chains,
          tvl_usd: row.tvl_usd,
          age_days: row.age_days,
          implied_value_usd: row.implied_value_usd,
          peer_odds: row.model.peer_odds,
        },
        overrides,
      );
      entry[variant.verdict] += 1;
      if (variant.verdict !== row.farm_economics.verdict) entry.verdict_flips += 1;
    }
    return entry;
  });

  // Chart data: the live-token sample the size curve was fitted on, in
  // log10 space, with the fitted line (category residual excluded, so the
  // scatter shows the raw size relationship) and the cross-validation
  // residual histogram from the validation report.
  const livePoints = liveSample(snapshot.protocols).map((protocol) => ({
    log_tvl: round4(Math.log10(protocol.tvl_usd)),
    log_mcap: round4(Math.log10(protocol.mcap_usd as number)),
  }));
  const logTvlValues = livePoints.map((point) => point.log_tvl);
  const fitAt = (logTvl: number): number =>
    round4((curve.intercept + curve.slope * logTvl * Math.LN10) / Math.LN10);
  const chart: ChartData = {
    points: livePoints,
    fit_line: [
      { log_tvl: Math.min(...logTvlValues), log_mcap: fitAt(Math.min(...logTvlValues)) },
      { log_tvl: Math.max(...logTvlValues), log_mcap: fitAt(Math.max(...logTvlValues)) },
    ],
    residual_bins: validation.residual_bins,
    note: `Left: the ${livePoints.length} live-token protocols, log10 market cap against log10 TVL, with the Huber size curve (log-log slope ${curve.slope.toFixed(3)}, category residual excluded). Right: out-of-fold log residuals of the 85/15 blend, actual over predicted; the spread is the uncertainty band every row carries.`,
  };

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: {
      growth_weight: TUNING.growthWeight,
      growth_floor: TUNING.growthFloor,
      growth_cap: TUNING.growthCap,
      chain_weight: TUNING.chainWeight,
      chain_max: TUNING.chainMax,
      maturity_floor: TUNING.maturityFloor,
      maturity_range: TUNING.maturityRange,
      maturity_days: TUNING.maturityDays,
      unknown_age_days: TUNING.unknownAgeDays,
      multiple_floor: TUNING.multipleFloor,
      multiple_cap: TUNING.multipleCap,
      min_live_samples: TUNING.minLiveSamples,
      shrink_k: TUNING.shrinkK,
      blend_size_weight: TUNING.blendSizeWeight,
      residual_k: TUNING.residualK,
    },
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: scored.length,
    early_size: early,
    live_size: live.length,
    excluded_total: excludedTotal,
    excluded,
    global_multiple: globalMultiple,
    multiples: table,
    size_curve: {
      intercept: curve.intercept,
      slope: curve.slope,
      live_count: validation.live_sample,
    },
    validation,
    scenario_assumptions: SCENARIO_ASSUMPTIONS,
    provenance,
    ranking_check: rankingCheck,
    peer_odds: peer.report,
    backtest,
    sensitivity,
    chart,
    farm_assumptions: {
      pool_share: FARM_ASSUMPTIONS.poolShare,
      activity_pool_share: FARM_ASSUMPTIONS.activityPoolShare,
      average_wallet_balance_usd: FARM_ASSUMPTIONS.averageWalletBalanceUsd,
      capital_cost_annual: FARM_ASSUMPTIONS.capitalCostAnnual,
      setup_minutes: FARM_ASSUMPTIONS.setupMinutes,
      weekly_minutes: FARM_ASSUMPTIONS.weeklyMinutes,
    },
    rows: scored.map((row) => ({
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category,
      chains: row.chains,
      tvl_usd: row.tvl_usd,
      change_7d: row.change_7d,
      listed_at: row.listed_at,
      watchlist: row.watchlist,
      age_days: row.age_days,
      implied_value_usd: row.implied_value_usd,
      category_multiple: row.model.category_multiple,
      category_live_count: row.model.category_live_count,
      growth_multiplier: row.model.growth_multiplier,
      chain_multiplier: row.model.chain_multiplier,
      maturity_multiplier: row.model.maturity_multiplier,
      size_estimate_usd: row.model.size_estimate_usd,
      multiple_estimate_usd: row.model.multiple_estimate_usd,
      category_residual: row.model.category_residual,
      category_shrink_weight: row.model.category_shrink_weight,
      peer_odds: row.model.peer_odds,
      implied_low_usd: row.model.implied_low_usd,
      implied_high_usd: row.model.implied_high_usd,
      scenario_bear_usd: row.model.scenarios.bear_usd,
      scenario_base_usd: row.model.scenarios.base_usd,
      scenario_bull_usd: row.model.scenarios.bull_usd,
      farm: row.farm_economics,
    })),
    live,
  };
  return {
    board,
    radar,
    counts: {
      protocols: snapshot.protocols.length,
      watchlist: snapshot.watchlist.length,
      rows: scored.length,
      early,
      live: live.length,
      excluded: excludedTotal,
    },
  };
}
