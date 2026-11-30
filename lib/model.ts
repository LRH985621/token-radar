// Token-launch radar, second scoring model.
//
// The entry reads one frozen DefiLlama snapshot and ranks every protocol that
// has no token yet by an implied value: what its token might be worth if it
// launched, judged from the live-token market. The scoring is one pure
// function of the snapshot figures. Nothing is hand-picked and no protocol
// name is special-cased; the same rule scores all 758 protocols.
//
// The model, in one breath: a protocol's implied value is its TVL times a
// category multiple (the median market-cap-to-TVL ratio of the live-token
// protocols in its category, or the global median where the category has
// fewer than three live protocols), times a growth factor from its seven-day
// TVL change, times a chain-count factor, times a maturity factor from how
// long it has run with no token. Wrapped, staked and bridged products of a
// token that already trades are kept out: they are not launches waiting to
// happen.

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
  };
  farm_steps: string[];
}

export interface MultipleEntry {
  category: string;
  live_count: number;
  multiple: number;
  from_global: boolean;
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
} as const;

const MODEL_VERSION = 'radar-2';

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
  fromGlobal: boolean;
}

function buildMultiples(
  protocols: SnapshotProtocol[],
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
    const multiple = fromGlobal
      ? globalMultiple
      : round4(clampNum(medianOf(ratios), TUNING.multipleFloor, TUNING.multipleCap));
    const entry: CategorySample = { category, liveCount, multiple, fromGlobal };
    byCategory.set(category, entry);
    table.push({ category, live_count: liveCount, multiple, from_global: fromGlobal });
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

function farmPlan(row: {
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  age_days: number | null;
}): string[] {
  const chain = row.chains[0] as string;
  const gas = chain === 'Ethereum' ? 8 : 2;
  const firstGas = chain === 'Ethereum' ? 9 : 3;
  const capital =
    row.tvl_usd < 100_000_000 ? 50 : row.tvl_usd < 500_000_000 ? 100 : row.tvl_usd < 1_000_000_000 ? 120 : 150;
  const age = row.age_days === null ? TUNING.unknownAgeDays : row.age_days;
  const holdDays = age < 180 ? 60 : age < 365 ? 45 : 30;
  const family: FarmFamily =
    row.category !== null && row.category in FAMILY_BY_CATEGORY
      ? (FAMILY_BY_CATEGORY[row.category] as FarmFamily)
      : 'deposit';
  const open = openingMove(family, capital, row.name, chain);
  const weekly = weeklyMove(family);
  return [
    [
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      `Cost: under $${firstGas} of gas for the first transaction.`,
      'Time: 5 minutes.',
    ].join(' '),
    [open, `Cost: $${capital} of capital and about $${gas} of gas.`, 'Time: 15 minutes to set up.'].join(' '),
    [weekly, `Cost: about $${gas} of gas a week.`, 'Time: 10 minutes a week.'].join(' '),
    [
      `Hold the position for at least ${holdDays} days so the activity is counted in more than one snapshot.`,
      `Cost: the $${capital} stays in the position.`,
      `Time: ${holdDays} days.`,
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
      'Cost: nothing but the log.',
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
  const { globalMultiple, byCategory, table } = buildMultiples(snapshot.protocols);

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

  // Score every candidate. The displayed multipliers are rounded to four
  // places; the implied value itself is computed from the unrounded factors
  // and rounded to the nearest dollar at the end.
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
    const implied = Math.round(protocol.tvl_usd * categoryMultiple * growthRaw * chainRaw * maturityRaw);
    const steps = farmPlan({
      name: protocol.name,
      category: protocol.category,
      chains: protocol.chains,
      tvl_usd: protocol.tvl_usd,
      age_days: ageDays,
    });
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
      },
      farm_steps: steps,
    };
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd);
  scored.forEach((row, index) => {
    row.rank = index + 1;
  });

  const early = scored.filter((row) => !row.watchlist).length;
  const board: RadarBoard = { rows: scored };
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
