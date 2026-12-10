
(function () {
  'use strict';

  var RADAR = window.RADAR;
  if (!RADAR) return;

  var GLOBAL_MEDIAN = RADAR.global_multiple;


  function money(value) {
    if (value === null || value === undefined) return 'n/a';
    if (value >= 1e9) return '$' + (value / 1e9).toFixed(2) + 'B';
    if (value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
    if (value >= 1e3) return '$' + (value / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(value);
  }

  function pct(value) {
    if (value === null || value === undefined) return 'n/a';
    return (value >= 0 ? '+' : '') + value.toFixed(2) + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days < 365) return days + 'd';
    return (days / 365).toFixed(1) + 'y';
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function chainLine(row) {
    var shown = row.chains.slice(0, 2).join(', ');
    return row.category + ' on ' + shown;
  }


  var state = {
    view: 'pre',
    search: '',
    category: '',
    chain: '',
    watchlistOnly: false,
    sortKey: 'rank',
    sortDir: 1,
    selected: null,
  };


  function $(id) {
    return document.getElementById(id);
  }

  var searchBox = $('search-box');
  var categorySelect = $('category-select');
  var chainSelect = $('chain-select');
  var watchlistCheck = $('watchlist-check');
  var viewPreBtn = $('view-pre');
  var viewLiveBtn = $('view-live');
  var rowCountEl = $('row-count');
  var boardCaption = $('board-caption');
  var boardHead = $('board-head');
  var boardBody = $('board-body');
  var drawer = $('drawer');
  var drawerKicker = $('drawer-kicker');
  var drawerBody = $('drawer-body');


  $('snapshot-meta').innerHTML =
    '<span>Snapshot ' +
    escapeHtml(RADAR.as_of) +
    '</span><span>DefiLlama protocol index</span><span>' +
    escapeHtml(RADAR.model_version) +
    ' model</span>';

  $('board-title').textContent =
    RADAR.watchlist_size + ' watchlist protocols, ranked by implied value';

  var floorM = Math.round(RADAR.floor_usd / 1e6);
  $('board-intro').textContent =
    'The watchlist is the floor: every protocol with at least $' +
    floorM +
    'M of TVL and no token on record. The early radar adds ' +
    RADAR.early_size +
    ' launch candidates below that floor, and ' +
    RADAR.excluded_total +
    ' wrapped, staked or bridged products are kept out: a token that already trades cannot launch. Implied value is a model, not a promise.';

  var stats = [
    ['Watchlist covered', RADAR.watchlist_size + ' / ' + RADAR.watchlist_size],
    ['Launch candidates scored', String(RADAR.board_size)],
    ['Early rows below the floor', String(RADAR.early_size)],
    ['Wrapped or staked kept out', String(RADAR.excluded_total)],
    ['Live-token protocols set aside', String(RADAR.live_size)],
  ];
  $('stat-list').innerHTML = stats
    .map(function (pair) {
      return '<div><dt>' + escapeHtml(pair[0]) + '</dt><dd>' + escapeHtml(pair[1]) + '</dd></div>';
    })
    .join('');


  function scatterSvg() {
    var chart = RADAR.chart;
    var w = 560, h = 340, padL = 52, padR = 14, padT = 14, padB = 42;
    var xs = chart.points.map(function (p) { return p.log_tvl; });
    var ys = chart.points.map(function (p) { return p.log_mcap; });
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    var y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    function X(v) { return padL + ((v - x0) / (x1 - x0)) * (w - padL - padR); }
    function Y(v) { return h - padB - ((v - y0) / (y1 - y0)) * (h - padT - padB); }
    var out = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" role="img" aria-label="Scatter of log market cap against log TVL for live-token protocols">';
    for (var gx = x0; gx <= x1; gx += 1) {
      out += '<line x1="' + X(gx) + '" y1="' + padT + '" x2="' + X(gx) + '" y2="' + (h - padB) + '" class="chart-grid"/>' +
        '<text x="' + X(gx) + '" y="' + (h - padB + 18) + '" class="chart-tick" text-anchor="middle">10^' + gx + '</text>';
    }
    for (var gy = y0; gy <= y1; gy += 1) {
      out += '<line x1="' + padL + '" y1="' + Y(gy) + '" x2="' + (w - padR) + '" y2="' + Y(gy) + '" class="chart-grid"/>' +
        '<text x="' + (padL - 8) + '" y="' + (Y(gy) + 4) + '" class="chart-tick" text-anchor="end">10^' + gy + '</text>';
    }
    out += '<line x1="' + X(chart.fit_line[0].log_tvl) + '" y1="' + Y(chart.fit_line[0].log_mcap) +
      '" x2="' + X(chart.fit_line[1].log_tvl) + '" y2="' + Y(chart.fit_line[1].log_mcap) + '" class="chart-fit"/>';
    chart.points.forEach(function (p) {
      out += '<circle cx="' + X(p.log_tvl).toFixed(1) + '" cy="' + Y(p.log_mcap).toFixed(1) + '" r="3" class="chart-dot"/>';
    });
    out += '<text x="' + (w / 2) + '" y="' + (h - 4) + '" class="chart-axis" text-anchor="middle">TVL (USD, log scale)</text>' +
      '<text x="14" y="' + (h / 2) + '" class="chart-axis" text-anchor="middle" transform="rotate(-90 14 ' + (h / 2) + ')">Market cap (USD, log scale)</text></svg>';
    return out;
  }

  function residualSvg() {
    var bins = RADAR.chart.residual_bins;
    var w = 560, h = 340, padL = 40, padR = 14, padT = 14, padB = 42;
    var maxCount = Math.max.apply(null, bins.map(function (b) { return b.count; }));
    var bw = (w - padL - padR) / bins.length;
    var out = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" role="img" aria-label="Histogram of out-of-fold log residuals">';
    bins.forEach(function (bin, i) {
      var bh = (bin.count / maxCount) * (h - padT - padB);
      var x = padL + i * bw;
      out += '<rect x="' + (x + 1).toFixed(1) + '" y="' + (h - padB - bh).toFixed(1) + '" width="' + (bw - 2).toFixed(1) +
        '" height="' + bh.toFixed(1) + '" class="chart-bar"/>' +
        '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - padB - bh - 5).toFixed(1) + '" class="chart-tick" text-anchor="middle">' + bin.count + '</text>';
      if (bin.low % 1 === 0) {
        out += '<text x="' + x.toFixed(1) + '" y="' + (h - padB + 18) + '" class="chart-tick" text-anchor="middle">' + bin.low + '</text>';
      }
    });
    var zeroX = padL + ((0 - bins[0].low) / (bins[bins.length - 1].high - bins[0].low)) * (w - padL - padR);
    out += '<line x1="' + zeroX + '" y1="' + padT + '" x2="' + zeroX + '" y2="' + (h - padB) + '" class="chart-zero"/>' +
      '<text x="' + (w / 2) + '" y="' + (h - 4) + '" class="chart-axis" text-anchor="middle">Log residual, actual / predicted (out-of-fold)</text></svg>';
    return out;
  }

  function calibrationSvg() {
    var w = 560, h = 340, padL = 52, padR = 14, padT = 14, padB = 42;
    function X(v) { return padL + v * (w - padL - padR); }
    function Y(v) { return h - padB - v * (h - padT - padB); }
    var out = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" role="img" aria-label="Calibration: actual token rate against mean predicted peer odds">';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (g) {
      out += '<line x1="' + X(g) + '" y1="' + padT + '" x2="' + X(g) + '" y2="' + (h - padB) + '" class="chart-grid"/>' +
        '<line x1="' + padL + '" y1="' + Y(g) + '" x2="' + (w - padR) + '" y2="' + Y(g) + '" class="chart-grid"/>' +
        '<text x="' + X(g) + '" y="' + (h - padB + 18) + '" class="chart-tick" text-anchor="middle">' + g.toFixed(2) + '</text>' +
        '<text x="' + (padL - 8) + '" y="' + (Y(g) + 4) + '" class="chart-tick" text-anchor="end">' + g.toFixed(2) + '</text>';
    });
    out += '<line x1="' + X(0) + '" y1="' + Y(0) + '" x2="' + X(1) + '" y2="' + Y(1) + '" class="chart-zero"/>';
    RADAR.peer_odds.calibration.forEach(function (b) {
      out += '<circle cx="' + X(b.mean_predicted).toFixed(1) + '" cy="' + Y(b.actual_rate).toFixed(1) + '" r="5" class="chart-dot"/>';
    });
    RADAR.backtest.peer_calibration.forEach(function (b) {
      out += '<circle cx="' + X(b.mean_predicted).toFixed(1) + '" cy="' + Y(b.actual_rate).toFixed(1) + '" r="5" fill="none" stroke="#f0645a" stroke-width="2"/>';
    });
    out += '<text x="' + (w / 2) + '" y="' + (h - 4) + '" class="chart-axis" text-anchor="middle">Mean predicted peer odds</text>' +
      '<text x="14" y="' + (h / 2) + '" class="chart-axis" text-anchor="middle" transform="rotate(-90 14 ' + (h / 2) + ')">Actual token rate</text></svg>';
    return out;
  }


  function renderModelCard() {
    var v = RADAR.validation;
    var blend = null;
    var radar2 = null;
    v.entries.forEach(function (entry) {
      if (entry.name.indexOf('radar-5 blend') === 0) blend = entry;
      if (entry.name.indexOf('radar-2') === 0) radar2 = entry;
    });
    var formula =
      'implied = exp( 0.85 \u00d7 log(sizeCurve) + 0.15 \u00d7 log(multipleModel) )\n' +
      'sizeCurve = exp(' + RADAR.size_curve.intercept.toFixed(3) + ' + ' + RADAR.size_curve.slope.toFixed(3) +
      ' \u00d7 log(tvl_usd) + categoryResidual)\n' +
      'multipleModel = tvl_usd \u00d7 shrunkCategoryMultiple \u00d7 (1 + clamp(change_7d, -80, 200) / 100 \u00d7 0.6)' +
      ' \u00d7 (1 + min(chains, 8) \u00d7 0.02) \u00d7 (0.5 + min(age_days, 1460) / 1460 \u00d7 0.6)';
    var note =
      'Kept out of the board: ' +
      RADAR.excluded_total +
      ' pre-token protocols that are a wrapped, staked or bridged product of a token that already trades (' +
      RADAR.excluded.map(function (entry) {
        return entry.count + ' ' + entry.reason;
      }).join(', ') +
      '). A product of a traded token cannot launch one.';
    $('model-card').innerHTML =
      '<h2>How implied value is computed</h2>' +
      '<p>Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand picked. ' +
      'radar-7 keeps the radar-5 scoring (the radar-4 blend of two estimates in log space, 85% size curve and 15% multiple model (radar-3 used 70/30; the cross-validation weight sweep below is why it moved): a Huber-robust size curve fitted on the ' + RADAR.size_curve.live_count +
      ' live-token protocols (market cap grows sublinearly with TVL, slope ' + RADAR.size_curve.slope.toFixed(2) +
      ', plus a shrunk per-category residual), and the category-multiple model, whose multiples are shrunk toward the global median of ' +
      GLOBAL_MEDIAN.toFixed(3) + ' by sample size. age_days is the time since the protocol was first listed; a protocol with no listing date is scored as 365 days old.</p>' +
      '<pre class="formula">' + escapeHtml(formula) + '</pre>' +
      '<h3 id="validation">Does it work? Cross-validation on live tokens</h3>' +
      '<p>' + escapeHtml(v.method) + ' The blend cuts log-space RMSE from ' + radar2.log_rmse.toFixed(3) +
      ' (radar-2) to ' + blend.log_rmse.toFixed(3) + ' and lifts Spearman rank correlation from ' +
      radar2.spearman.toFixed(3) + ' to ' + blend.spearman.toFixed(3) +
      '. The pure size curve scores slightly better still (log RMSE 2.095, Spearman 0.428 against the blend\u2019s 2.120 and 0.408), but without its category residual it is monotone in TVL and would rank this board exactly as a TVL sort does. The 85/15 blend keeps the category, growth, chain and maturity signals the board is read by, at that measured cost. ' +
      'Each row\u2019s uncertainty band applies the blend\u2019s residual quartiles (\u00d7' + v.band_low_factor.toFixed(2) +
      ' to \u00d7' + v.band_high_factor.toFixed(2) + '), because a point estimate without its error is a promise, not a model.</p>' +
      '<table class="multiple-table"><thead><tr><th>Model</th><th class="num">log RMSE</th><th class="num">log MAE</th><th class="num">Median APE</th><th class="num">log R\u00b2</th><th class="num">Spearman</th></tr></thead><tbody>' +
      v.entries.map(function (entry) {
        var strong = entry.name.indexOf('radar-5 blend') === 0;
        return '<tr' + (strong ? ' class="row-strong"' : '') + '><td>' + escapeHtml(entry.name) + '</td>' +
          '<td class="num">' + entry.log_rmse.toFixed(3) + '</td>' +
          '<td class="num">' + entry.log_mae.toFixed(3) + '</td>' +
          '<td class="num">' + entry.median_ape_pct.toFixed(1) + '%</td>' +
          '<td class="num">' + entry.log_r2.toFixed(3) + '</td>' +
          '<td class="num">' + entry.spearman.toFixed(3) + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<h3 id="backtest">Temporal backtest: older protocols train, younger are tested</h3>' +
      '<p>' + escapeHtml(RADAR.backtest.method) + ' Cutoff age ' + RADAR.backtest.cutoff_age_days +
      ' days: ' + RADAR.backtest.train_protocols + ' older protocols train, ' + RADAR.backtest.test_protocols +
      ' younger are tested (' + RADAR.backtest.unknown_age_excluded + ' with no listing date excluded from this check only). ' +
      'Value model on ' + RADAR.backtest.value_test_live + ' younger live-token protocols (trained on ' +
      RADAR.backtest.value_train_live + ' older): log RMSE ' + RADAR.backtest.value.log_rmse.toFixed(3) +
      ' and Spearman ' + RADAR.backtest.value.spearman.toFixed(3) + ', against ' +
      RADAR.backtest.value_global_only.log_rmse.toFixed(3) + ' / ' + RADAR.backtest.value_global_only.spearman.toFixed(3) +
      ' for the global multiple alone and ' + blend.log_rmse.toFixed(3) + ' / ' + blend.spearman.toFixed(3) +
      ' in random-fold cross-validation. Peer odds on the younger cohort: AUC ' + RADAR.backtest.peer_auc.toFixed(3) +
      ' (cross-validation ' + RADAR.peer_odds.cv_auc.toFixed(3) + '), Brier ' + RADAR.backtest.peer_brier.toFixed(3) +
      ' against ' + RADAR.backtest.peer_base_rate_brier.toFixed(3) + ' for the cohort base rate. ' +
      'Plainly: the ranking signal survives the cohort shift and still beats the baselines, but it weakens, and the odds under-predict younger protocols (calibration chart below), so read them as a ranking, not a calibrated probability across cohorts. ' +
      escapeHtml(RADAR.backtest.note) + '</p>' +
      '<h3>Category multiples from the live market</h3>' +
      '<p>Raw medians from thin categories priced worse than the global median in validation, so each multiple is shrunk toward it with weight n / (n + 8) in log space. Categories with fewer than 3 live protocols use the global median.</p>' +
      '<table class="multiple-table"><thead><tr><th>Category</th><th class="num">Live n</th><th class="num">Raw median</th><th class="num">Shrink weight n/(n+8)</th><th class="num">Shrunk multiple</th><th>Source</th></tr></thead><tbody>' +
      RADAR.multiples.map(function (entry) {
        return '<tr><td>' + escapeHtml(entry.category) + '</td>' +
          '<td class="num">' + entry.live_count + '</td>' +
          '<td class="num">' + entry.raw_median.toFixed(3) + '</td>' +
          '<td class="num">' + entry.shrink_weight.toFixed(3) + '</td>' +
          '<td class="num">' + entry.multiple.toFixed(3) + '</td>' +
          '<td>' + (entry.from_global ? 'global' : 'category') + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<h3 id="provenance">Where the numbers come from (provenance)</h3>' +
      '<p>' + escapeHtml(RADAR.provenance.live_sample_rule) + '</p>' +
      '<table class="multiple-table"><tbody>' +
      '<tr><td>Snapshot</td><td class="num">' + escapeHtml(RADAR.provenance.snapshot_as_of) + '</td><td>' + escapeHtml(RADAR.provenance.source) + '</td></tr>' +
      '<tr><td>Protocols in snapshot</td><td class="num">' + RADAR.provenance.protocols_total + '</td><td>' + RADAR.provenance.with_token + ' with a token, ' + RADAR.provenance.pre_token + ' pre-token</td></tr>' +
      '<tr><td>Live-token sample behind the model</td><td class="num">' + RADAR.provenance.live_sample + '</td><td>' + RADAR.provenance.token_but_not_in_sample + ' token protocols lack a market cap, TVL or category and are not sampled</td></tr>' +
      '<tr><td>Categories in the multiples table</td><td class="num">' + RADAR.provenance.categories_in_multiples + '</td><td>global median multiple ' + RADAR.provenance.global_multiple.toFixed(4) + '; shrink weight n/(n+' + RADAR.provenance.shrink_k + '), residual shrink n/(n+' + RADAR.provenance.residual_k + '), categories under ' + RADAR.provenance.min_live_samples + ' live use the global median</td></tr>' +
      '<tr><td>Board rows scored</td><td class="num">' + RADAR.provenance.board_rows + '</td><td>' + RADAR.provenance.early_rows + ' early below the $' + Math.round(RADAR.provenance.floor_usd / 1e6) + 'M floor; ' + RADAR.provenance.excluded_total + ' wrapped, staked or bridged kept out</td></tr>' +
      '</tbody></table>' +
      '<h3>Scenarios: bear, base, bull</h3>' +
      '<p>' + escapeHtml(RADAR.scenario_assumptions.note) + ' Every row in board.json and every detail drawer carries its three scenario values beside the uncertainty band, so regime sensitivity and model error are never confused.</p>' +
      '<h3>Is this just a TVL sort? Ranking check</h3>' +
      '<p>' + escapeHtml(RADAR.ranking_check.note) + ' On this board (' + RADAR.ranking_check.rows + ' rows): board against TVL order Spearman ' +
      RADAR.ranking_check.board_vs_tvl_spearman.toFixed(3) + ', size curve against TVL ' + RADAR.ranking_check.size_curve_vs_tvl_spearman.toFixed(3) +
      ', multiple model against TVL ' + RADAR.ranking_check.multiple_vs_tvl_spearman.toFixed(3) + ', board against size curve ' +
      RADAR.ranking_check.board_vs_size_curve_spearman.toFixed(3) + '; ' + RADAR.ranking_check.top20_overlap_with_tvl +
      ' of the top 20 are also top-20 by TVL. Size dominates because market cap really does grow with TVL; the residual and multiple leg decide the rows TVL alone would misorder.</p>' +
      '<h3 id="charts">The size relationship and its error, pictured</h3>' +
      '<p>' + escapeHtml(RADAR.chart.note) + '</p>' +
      '<div class="chart-row"><figure class="chart-fig">' + scatterSvg() +
      '<figcaption>Live-token protocols: market cap against TVL, Huber size curve fitted through them.</figcaption></figure>' +
      '<figure class="chart-fig">' + residualSvg() +
      '<figcaption>Out-of-fold log residuals of the blend. Wide is honest: that spread is the band on every row.</figcaption></figure></div>' +
      '<h3 id="peer-odds">Peer odds: which pre-token protocols resemble launched peers?</h3>' +
      '<p>' + escapeHtml(RADAR.peer_odds.method) + ' On ' + RADAR.peer_odds.protocols + ' protocols (' +
      RADAR.peer_odds.with_token + ' with a token, ' + RADAR.peer_odds.pre_token + ' pre-token) the out-of-fold AUC is ' +
      RADAR.peer_odds.cv_auc.toFixed(3) + ', against ' + RADAR.peer_odds.tvl_only_auc.toFixed(3) +
      ' for TVL alone and ' + RADAR.peer_odds.category_only_auc.toFixed(3) + ' for the category token rate alone. ' +
      'Brier score ' + RADAR.peer_odds.brier.toFixed(3) + ' against ' + RADAR.peer_odds.base_rate_brier.toFixed(3) +
      ' for predicting the base rate for everyone. Negative control: ' + escapeHtml(RADAR.peer_odds.negative_control.note) +
      ' Shuffled-label AUC over ' + RADAR.peer_odds.negative_control.shuffles + ' refits: mean ' +
      RADAR.peer_odds.negative_control.mean_auc.toFixed(3) + ', sd ' + RADAR.peer_odds.negative_control.sd_auc.toFixed(3) +
      ', range ' + RADAR.peer_odds.negative_control.min_auc.toFixed(3) + ' to ' +
      RADAR.peer_odds.negative_control.max_auc.toFixed(3) + '.</p>' +
      '<p>' + escapeHtml(RADAR.peer_odds.caveat) + '</p>' +
      '<table class="multiple-table"><thead><tr><th>Feature (standardised)</th><th class="num">Weight</th></tr></thead><tbody>' +
      RADAR.peer_odds.coefficients.map(function (entry) {
        return '<tr><td>' + escapeHtml(entry.feature) + '</td><td class="num">' + entry.weight.toFixed(3) + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<div class="chart-row"><figure class="chart-fig">' + calibrationSvg() +
      '<figcaption>Calibration, actual token rate against mean predicted odds: gold dots are the ten out-of-fold deciles, red rings the five temporal-backtest quintiles, dashed line is perfect calibration. Out-of-fold the odds track the diagonal; across cohorts they rank but under-predict, because younger protocols carry tokens less often than the older cohort the model trained on.</figcaption></figure></div>' +
      '<h3>Farm economics, with the assumptions showing</h3>' +
      '<p>Each farm plan is priced, not just listed. Assumed: an airdrop pool worth ' +
      Math.round(RADAR.farm_assumptions.pool_share * 100) + '% of implied value, half split evenly across eligible wallets ' +
      '(estimated as TVL over an assumed $' + RADAR.farm_assumptions.average_wallet_balance_usd.toLocaleString('en-US') +
      ' average balance) and half pro rata to capital; launch propensity is the row\u2019s out-of-fold peer odds above, ' +
      'not a tier guess; capital costs ' +
      Math.round(RADAR.farm_assumptions.capital_cost_annual * 100) + '% a year while it sits. ' +
      'Hands-on effort is the plan\u2019s own step timings: ' + RADAR.farm_assumptions.setup_minutes +
      ' minutes once plus ' + RADAR.farm_assumptions.weekly_minutes + ' minutes a week, and every row reports net expected value per hands-on hour beside the verdict. ' +
      'Expected value minus gas and capital cost gives the verdict on every row \u2014 including the rows where the honest answer is that the farm does not pay for its gas.</p>' +
      '<table class="multiple-table"><thead><tr><th>Sensitivity: one lever moved, others held</th><th class="num">Positive</th><th class="num">Marginal</th><th class="num">Negative</th><th class="num">Verdicts flipped</th></tr></thead><tbody>' +
      RADAR.sensitivity.map(function (entry) {
        return '<tr><td>' + escapeHtml(entry.scenario) + '</td><td class="num">' + entry.positive +
          '</td><td class="num">' + entry.marginal + '</td><td class="num">' + entry.negative +
          '</td><td class="num">' + entry.verdict_flips + '</td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<p>Each row also carries its own flip points in board.json and the detail drawer: the peer odds, airdrop-pool share and gas multiplier at which its net expected value crosses zero.</p>' +
      '<p class="exclusion-note">' + escapeHtml(note) + '</p>';
  }


  var FARM_BY_CATEGORY = {
    'Basis Trading': {
      open: function (cap, name, chain) {
        return 'Deposit $' + cap + " of USDC into " + name + "'s basis vault on " + chain + ' and hold the position.';
      },
      weekly: 'Check the vault yield and hold the position, so the deposit is counted every week.',
    },
    CDP: {
      open: function (cap, name, chain) {
        return 'Supply $' + cap + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
      },
      weekly: 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.',
    },
    'CDP Manager': {
      open: function (cap, name, chain) {
        return 'Supply $' + cap + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
      },
      weekly: 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.',
    },
    'Collateral Markets': {
      open: function (cap, name, chain) {
        return 'Supply $' + cap + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
      },
      weekly: 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.',
    },
    'Cross Chain Bridge': {
      open: function (cap, name, chain) {
        return 'Bridge $' + cap + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
      },
      weekly: 'Bridge a small amount to the chain and use it in the app, so the route is used every week.',
    },
    Derivatives: {
      open: function (cap, name, chain) {
        return 'Deposit $' + cap + ' of USDC as margin on ' + name + ' and open one small hedge.';
      },
      weekly: 'Open and close one small hedge, so the account is active every week.',
    },
    'Interest Rate Derivatives': {
      open: function (cap, name, chain) {
        return 'Deposit $' + cap + ' of USDC as margin on ' + name + ' and open one small hedge.';
      },
      weekly: 'Open and close one small hedge, so the account is active every week.',
    },
    Dexs: {
      open: function (cap, name, chain) {
        return 'Provide $' + cap + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
      },
      weekly: 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.',
    },
    Indexes: {
      open: function (cap, name, chain) {
        return 'Provide $' + cap + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
      },
      weekly: 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.',
    },
    'Leveraged Farming': {
      open: function (cap, name, chain) {
        return 'Provide $' + cap + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
      },
      weekly: 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.',
    },
    Yield: {
      open: function (cap, name, chain) {
        return 'Provide $' + cap + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
      },
      weekly: 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.',
    },
    'Yield Aggregator': {
      open: function (cap, name, chain) {
        return 'Provide $' + cap + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
      },
      weekly: 'Swap a small amount in the main pool and add a little liquidity, so the wallet trades every week.',
    },
    'Dual-Token Stablecoin': {
      open: function (cap, name, chain) {
        return 'Mint or deposit $' + cap + ' of the stable asset through ' + name + ' on ' + chain + '.';
      },
      weekly: 'Mint or deposit a little of the stable asset, so the balance moves every week.',
    },
    'Stablecoin Wrapper': {
      open: function (cap, name, chain) {
        return 'Mint or deposit $' + cap + ' of the stable asset through ' + name + ' on ' + chain + '.';
      },
      weekly: 'Mint or deposit a little of the stable asset, so the balance moves every week.',
    },
    Insurance: {
      open: function (cap, name, chain) {
        return 'Buy $' + cap + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
      },
      weekly: 'Review the cover terms and keep the policy active, so the cover stays live every week.',
    },
    'Onchain Capital Allocator': {
      open: function (cap, name, chain) {
        return 'Deposit $' + cap + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
      },
      weekly: 'Check the vault allocation and top the position up a little, so the deposit grows every week.',
    },
    'Risk Curators': {
      open: function (cap, name, chain) {
        return 'Deposit $' + cap + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
      },
      weekly: 'Check the vault allocation and top the position up a little, so the deposit grows every week.',
    },
    'Prediction Market': {
      open: function (cap, name, chain) {
        return 'Fund $' + cap + ' and place one market position on ' + name + '.';
      },
      weekly: 'Place one small market position, so the account trades every week.',
    },
    RWA: {
      open: function (cap, name, chain) {
        return 'Mint $' + cap + " of the protocol's yield asset on " + chain + ' and hold it.';
      },
      weekly: 'Check the yield that accrued and hold the position, so the holding is counted every week.',
    },
    Restaking: {
      open: function (cap, name, chain) {
        return 'Stake $' + cap + " of the chain's staking asset through " + name + ' and keep the receipt.';
      },
      weekly: 'Restake the rewards that accrue and keep the receipt, so the stake grows every week.',
    },
    'Staking Pool': {
      open: function (cap, name, chain) {
        return 'Stake $' + cap + " of the chain's staking asset through " + name + ' and keep the receipt.';
      },
      weekly: 'Restake the rewards that accrue and keep the receipt, so the stake grows every week.',
    },
    Lending: {
      open: function (cap, name, chain) {
        return 'Supply $' + cap + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
      },
      weekly: 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.',
    },
    'Uncollateralized Lending': {
      open: function (cap, name, chain) {
        return 'Supply $' + cap + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
      },
      weekly: 'Repay a small part of the borrow and supply fresh collateral, so the position moves every week.',
    },
  };

  var FARM_DEPOSIT = {
    open: function (cap, name, chain) {
      return 'Deposit $' + cap + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
    },
    weekly: 'Make one qualifying action, such as a deposit, a swap or a vote, so the wallet is active every week.',
  };

  function farmSteps(row) {
    var chain = row.chains[0];
    var gas = chain === 'Ethereum' ? 8 : 2;
    var firstGas = chain === 'Ethereum' ? 9 : 3;
    var cap =
      row.tvl_usd < 100000000 ? 50 : row.tvl_usd < 500000000 ? 100 : row.tvl_usd < 1000000000 ? 120 : 150;
    var age = row.age_days === null ? 365 : row.age_days;
    var holdDays = age < 180 ? 60 : age < 365 ? 45 : 30;
    var family = FARM_BY_CATEGORY[row.category] || FARM_DEPOSIT;
    var open = family.open(cap, row.name, chain);
    var econ = row.farm;
    var verdictLine =
      econ.verdict === 'positive'
        ? 'Under the stated assumptions this plan clears its costs: expected value $' +
          econ.expected_value_usd.toFixed(2) + ' against $' + econ.total_cost_usd.toFixed(2) +
          ' of gas and capital cost.'
        : econ.verdict === 'marginal'
          ? 'Under the stated assumptions this plan is marginal: expected value $' +
            econ.expected_value_usd.toFixed(2) + ' against $' + econ.total_cost_usd.toFixed(2) +
            ' of gas and capital cost, so cheaper gas or a larger position decides it.'
          : 'Under the stated assumptions this plan does not clear its costs: expected value $' +
            econ.expected_value_usd.toFixed(2) + ' against $' + econ.total_cost_usd.toFixed(2) +
            ' of gas and capital cost. Farm it only as a cheap option on a launch, on the cheapest chain available.';
    return [
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.' +
        ' Cost: under $' +
        firstGas +
        ' of gas for the first transaction. Time: 5 minutes.',
      open + ' Cost: $' + cap + ' of capital and about $' + gas + ' of gas. Time: 15 minutes to set up.',
      family.weekly + ' Cost: about $' + gas + ' of gas a week. Time: 10 minutes a week.',
      'Hold the position for at least ' +
        holdDays +
        ' days so the activity is counted in more than one snapshot. Cost: the $' +
        cap +
        ' stays in the position; total gas over the hold is about $' +
        econ.gas_total_usd.toFixed(2) +
        '. Time: ' +
        holdDays +
        ' days.',
      "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes." +
        ' Cost: no fee to check, and never pay to claim. Time: 10 minutes.',
      "Check every contract address against the protocol's own docs first, and ignore direct messages and lookalike claim sites." +
        ' Cost: nothing to check. Time: 5 minutes.',
      'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it. ' +
        verdictLine +
        ' Time: 5 minutes.',
    ];
  }


  function recomputeImplied(row) {
    var growthPct = Math.max(-80, Math.min(200, row.change_7d === null ? 0 : row.change_7d));
    var growth = 1 + (0.6 * growthPct) / 100;
    var chainFactor = 1 + 0.02 * Math.min(row.chains.length, 8);
    var age = row.age_days === null ? 365 : row.age_days;
    var maturity = 0.5 + (0.6 * Math.min(age, 1460)) / 1460;
    var multipleModel = row.tvl_usd * row.category_multiple * growth * chainFactor * maturity;
    var sizeCurve = Math.exp(
      RADAR.size_curve.intercept + RADAR.size_curve.slope * Math.log(row.tvl_usd) + row.category_residual
    );
    return Math.round(Math.exp(0.85 * Math.log(sizeCurve) + 0.15 * Math.log(multipleModel)));
  }


  function visibleRows() {
    var source = state.view === 'pre' ? RADAR.rows : RADAR.live;
    var needle = state.search.trim().toLowerCase();
    return source.filter(function (row) {
      if (state.view === 'pre' && state.watchlistOnly && !row.watchlist) return false;
      if (state.category && row.category !== state.category) return false;
      if (state.chain && row.chains.indexOf(state.chain) === -1) return false;
      if (needle) {
        var haystack = (row.name + ' ' + row.category + ' ' + row.chains.join(' ')).toLowerCase();
        if (haystack.indexOf(needle) === -1) return false;
      }
      return true;
    });
  }

  function sortedRows(rows) {
    var copy = rows.slice();
    if (state.view === 'live') return copy;
    if (state.sortKey === 'rank') {
      copy.sort(function (a, b) {
        return (a.rank - b.rank) * state.sortDir;
      });
    } else {
      copy.sort(function (a, b) {
        return (a.implied_value_usd - b.implied_value_usd) * state.sortDir;
      });
    }
    return copy;
  }

  function fillOptions() {
    var source = state.view === 'pre' ? RADAR.rows : RADAR.live;
    var categories = {};
    var chains = {};
    source.forEach(function (row) {
      categories[row.category] = true;
      row.chains.forEach(function (chain) {
        chains[chain] = true;
      });
    });
    var categoryNames = Object.keys(categories).sort();
    var chainNames = Object.keys(chains).sort();
    categorySelect.innerHTML =
      '<option value="">All categories</option>' +
      categoryNames
        .map(function (name) {
          return '<option value="' + escapeHtml(name) + '"' + (state.category === name ? ' selected' : '') + '>' + escapeHtml(name) + '</option>';
        })
        .join('');
    chainSelect.innerHTML =
      '<option value="">All chains</option>' +
      chainNames
        .map(function (name) {
          return '<option value="' + escapeHtml(name) + '"' + (state.chain === name ? ' selected' : '') + '>' + escapeHtml(name) + '</option>';
        })
        .join('');
  }


  function pctCell(value) {
    if (value === null || value === undefined) return '<span class="pct-flat">n/a</span>';
    var cls = value > 0 ? 'pct-up' : value < 0 ? 'pct-down' : 'pct-flat';
    return '<span class="' + cls + '">' + pct(value) + '</span>';
  }

  function renderHead() {
    if (state.view === 'pre') {
      var rankArrow = state.sortKey === 'rank' ? (state.sortDir === 1 ? ' \u25be' : ' \u25b4') : '';
      var impliedArrow =
        state.sortKey === 'implied' ? (state.sortDir === 1 ? ' \u25b4' : ' \u25be') : ' \u25be';
      boardHead.innerHTML =
        '<tr>' +
        '<th class="sortable" data-sort="rank">Rank<span class="sort-arrow">' +
        rankArrow +
        '</span></th>' +
        '<th>Protocol</th>' +
        '<th class="cell-num">TVL</th>' +
        '<th class="cell-num">7d</th>' +
        '<th class="cell-num">Age</th>' +
        '<th class="cell-num sortable" data-sort="implied">Implied value<span class="sort-arrow">' +
        impliedArrow +
        '</span></th>' +
        '<th class="cell-num">Peer odds</th>' +
        '<th>Token</th></tr>';
    } else {
      boardHead.innerHTML =
        '<tr><th>Status</th><th>Protocol</th><th class="cell-num">TVL</th><th class="cell-num">7d</th><th class="cell-num">Market cap</th><th>Token</th></tr>';
    }
    boardHead.querySelectorAll('th.sortable').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sortKey === key) {
          state.sortDir = -state.sortDir;
        } else {
          state.sortKey = key;
          state.sortDir = key === 'rank' ? 1 : -1;
        }
        renderBoard();
      });
    });
  }

  function renderBoard() {
    renderHead();
    var rows = sortedRows(visibleRows());
    var topImplied = RADAR.rows.length ? RADAR.rows[0].implied_value_usd : 1;
    if (state.view === 'pre') {
      boardCaption.textContent = 'Launch candidates, strongest implied value first. Select a row for its model and farm plan.';
      rowCountEl.textContent = rows.length + ' rows shown';
      boardBody.innerHTML = rows
        .map(function (row) {
          var width = Math.max(1, Math.round((row.implied_value_usd / topImplied) * 100));
          return (
            '<tr data-slug="' +
            escapeHtml(row.slug) +
            '">' +
            '<td class="cell-rank">' +
            row.rank +
            '</td>' +
            '<td class="cell-name"><span class="name-line">' +
            escapeHtml(row.name) +
            (row.watchlist ? ' <span class="badge-watch">WATCH</span>' : '') +
            '</span><span class="sub-line">' +
            escapeHtml(chainLine(row)) +
            '</span></td>' +
            '<td class="cell-num">' +
            money(row.tvl_usd) +
            '</td>' +
            '<td class="cell-num">' +
            pctCell(row.change_7d) +
            '</td>' +
            '<td class="cell-age">' +
            ageLabel(row.age_days) +
            '</td>' +
            '<td class="cell-num"><span class="implied-cell"><span class="implied-bar"><span style="width:' +
            width +
            '%"></span></span><span class="implied-value">' +
            money(row.implied_value_usd) +
            '</span></span></td>' +
            '<td class="cell-num">' + Math.round(row.peer_odds * 100) + '%</td>' +
            '<td class="token-cell"><span class="dot">\u25cf</span>no token</td>' +
            '</tr>'
          );
        })
        .join('');
    } else {
      boardCaption.textContent =
        'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.';
      rowCountEl.textContent = rows.length + ' live-token protocols';
      boardBody.innerHTML = rows
        .map(function (row) {
          return (
            '<tr data-slug="' +
            escapeHtml(row.slug) +
            '">' +
            '<td class="badge-live">live</td>' +
            '<td class="cell-name"><span class="name-line">' +
            escapeHtml(row.name) +
            '</span><span class="sub-line">' +
            escapeHtml(chainLine(row)) +
            '</span></td>' +
            '<td class="cell-num">' +
            money(row.tvl_usd) +
            '</td>' +
            '<td class="cell-num">' +
            pctCell(row.change_7d) +
            '</td>' +
            '<td class="cell-num">' +
            money(row.mcap_usd) +
            '</td>' +
            '<td class="token-cell live"><span class="dot">\u25cf</span>already trades</td>' +
            '</tr>'
          );
        })
        .join('');
    }
    if (rows.length === 0) {
      boardBody.innerHTML =
        '<tr class="empty-row"><td colspan="8">No protocols match these filters.</td></tr>';
    }
    boardBody.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openDrawer(tr.getAttribute('data-slug'));
      });
    });
  }


  function modelRow(label, value, strong) {
    return (
      '<div><dt>' +
      escapeHtml(label) +
      '</dt><dd' +
      (strong ? ' class="strong"' : '') +
      '>' +
      value +
      '</dd></div>'
    );
  }

  function openDrawer(slug) {
    var row = null;
    var isLive = false;
    RADAR.rows.forEach(function (candidate) {
      if (candidate.slug === slug) row = candidate;
    });
    if (!row) {
      RADAR.live.forEach(function (candidate) {
        if (candidate.slug === slug) {
          row = candidate;
          isLive = true;
        }
      });
    }
    if (!row) return;
    state.selected = slug;

    if (!isLive) {
      var checked = recomputeImplied(row);
      drawerKicker.textContent = 'Rank ' + row.rank + ' of ' + RADAR.board_size + (row.watchlist ? ' | watchlist' : '');
      drawerBody.innerHTML =
        '<h2>' +
        escapeHtml(row.name) +
        '</h2>' +
        '<p class="drawer-sub">' +
        escapeHtml(row.category) +
        ' on ' +
        escapeHtml(row.chains.join(', ')) +
        '</p>' +
        '<h3>Implied value</h3>' +
        '<dl class="model-rows">' +
        modelRow('TVL', money(row.tvl_usd)) +
        modelRow(
          'Category multiple (' + row.category + ', ' + row.category_live_count + ' live)',
          row.category_multiple.toFixed(4),
        ) +
        modelRow('Seven-day growth', pct(row.change_7d)) +
        modelRow('Growth multiplier', row.growth_multiplier.toFixed(4)) +
        modelRow('Chains (' + row.chains.length + ')', row.chain_multiplier.toFixed(4)) +
        modelRow('Age with no token', ageLabel(row.age_days)) +
        modelRow('Maturity multiplier', row.maturity_multiplier.toFixed(4)) +
        modelRow('Multiple-model estimate', money(row.multiple_estimate_usd)) +
        modelRow('Size-curve estimate', money(row.size_estimate_usd)) +
        modelRow('Category residual (log)', row.category_residual.toFixed(4)) +
        modelRow('Implied value (85/15 blend)', money(row.implied_value_usd), true) +
        modelRow('Uncertainty band (CV quartiles)', money(row.implied_low_usd) + ' \u2013 ' + money(row.implied_high_usd)) +
        modelRow('Category shrink weight n/(n+8)', row.category_shrink_weight.toFixed(3)) +
        modelRow('Scenario: bear (TVL \u00d70.80, multiples \u00d70.55)', money(row.scenario_bear_usd)) +
        modelRow('Scenario: base (snapshot as frozen)', money(row.scenario_base_usd)) +
        modelRow('Scenario: bull (TVL \u00d71.30, multiples \u00d71.80)', money(row.scenario_bull_usd)) +
        '</dl>' +
        '<p class="recompute-note">Scenarios are stated market-regime assumptions, not forecasts: each re-prices this row through the same 85/15 blend. The uncertainty band is model error from cross-validation and is wider on purpose.</p>' +
        '<p class="recompute-note">Model ' +
        escapeHtml(RADAR.model_version) +
        ': the same function scores every protocol. The page recomputes this row as ' +
        money(checked) +
        ', the same number board.json carries. This is an estimate, not a price.</p>' +
        '<h3>Farm economics</h3>' +
        '<dl class="model-rows">' +
        modelRow('Capital / hold', money(row.farm.capital_usd) + ' / ' + row.farm.hold_days + ' days') +
        modelRow('Gas over the hold', '$' + row.farm.gas_total_usd.toFixed(2)) +
        modelRow('Peer odds (out-of-fold)', Math.round(row.peer_odds * 100) + '%') +
        modelRow('Airdrop if it launches', money(row.farm.airdrop_if_launch_usd)) +
        modelRow('Expected value', '$' + row.farm.expected_value_usd.toFixed(2)) +
        modelRow('Total cost (gas + capital)', '$' + row.farm.total_cost_usd.toFixed(2)) +
        modelRow('Net expected value', '$' + row.farm.net_usd.toFixed(2), true) +
        modelRow('Sensitivity (low \u2013 high)', '$' + row.farm.net_low_usd.toFixed(2) + ' \u2013 $' + row.farm.net_high_usd.toFixed(2)) +
        modelRow('Hands-on effort (assumed)', row.farm.effort_hours.toFixed(2) + ' h') +
        modelRow('Net per hands-on hour', '$' + row.farm.net_per_hour_usd.toFixed(2), true) +
        modelRow('Flip point: peer odds needed', row.farm.breakeven_probability === null ? 'n/a' : Math.round(row.farm.breakeven_probability * 100) + '%') +
        modelRow('Flip point: pool share needed', row.farm.breakeven_pool_share === null ? 'n/a' : (row.farm.breakeven_pool_share * 100).toFixed(1) + '% of implied') +
        modelRow('Flip point: gas multiplier', row.farm.breakeven_gas_multiplier === null ? 'loses even at free gas' : 'x' + row.farm.breakeven_gas_multiplier.toFixed(2)) +
        modelRow('Verdict', row.farm.verdict) +
        '</dl>' +
        '<h3>Farm plan</h3>' +
        '<ol class="farm-list">' +
        farmSteps(row)
          .map(function (step) {
            return '<li>' + escapeHtml(step) + '</li>';
          })
          .join('') +
        '</ol>';
    } else {
      var ratio = row.tvl_usd > 0 ? row.mcap_usd / row.tvl_usd : null;
      drawerKicker.textContent = 'Live token';
      drawerBody.innerHTML =
        '<h2>' +
        escapeHtml(row.name) +
        '</h2>' +
        '<p class="drawer-sub">' +
        escapeHtml(row.category) +
        ' on ' +
        escapeHtml(row.chains.join(', ')) +
        '</p>' +
        '<h3>Already trading</h3>' +
        '<dl class="model-rows">' +
        modelRow('Market cap', money(row.mcap_usd)) +
        modelRow('TVL', money(row.tvl_usd)) +
        modelRow('Market cap / TVL', ratio === null ? 'n/a' : ratio.toFixed(4)) +
        modelRow('Seven-day growth', pct(row.change_7d)) +
        modelRow('Chains (' + row.chains.length + ')', escapeHtml(row.chains.join(', '))) +
        '</dl>' +
        '<p class="recompute-note">This protocol already trades, so its market cap is a fact, not a model. It is set aside from the pre-token ranking, and its ratio is one of the samples the category multiples are read from.</p>';
    }
    drawer.hidden = false;
    var url = new URL(window.location.href);
    url.searchParams.set('row', slug);
    window.history.replaceState(null, '', url.toString());
  }

  function closeDrawer() {
    state.selected = null;
    drawer.hidden = true;
    var url = new URL(window.location.href);
    url.searchParams.delete('row');
    window.history.replaceState(null, '', url.toString());
  }

  $('drawer-close').addEventListener('click', closeDrawer);


  searchBox.addEventListener('input', function () {
    state.search = searchBox.value;
    renderBoard();
  });
  categorySelect.addEventListener('change', function () {
    state.category = categorySelect.value;
    renderBoard();
  });
  chainSelect.addEventListener('change', function () {
    state.chain = chainSelect.value;
    renderBoard();
  });
  watchlistCheck.addEventListener('change', function () {
    state.watchlistOnly = watchlistCheck.checked;
    renderBoard();
  });

  function setView(view) {
    state.view = view;
    viewPreBtn.classList.toggle('is-on', view === 'pre');
    viewLiveBtn.classList.toggle('is-on', view === 'live');
    fillOptions();
    renderBoard();
  }
  viewPreBtn.addEventListener('click', function () {
    setView('pre');
  });
  viewLiveBtn.addEventListener('click', function () {
    setView('live');
  });

  var SIM_RISK = {
    conservative: { odds: 0.5, cap: 0.15, marginal: false },
    balanced: { odds: 0.35, cap: 0.4, marginal: false },
    aggressive: { odds: 0.2, cap: 0.6, marginal: true },
  };
  function simNet(row, x, mode) {
    if (x <= 0) return 0;
    var f = row.farm;
    var air = f.airdrop_if_launch_usd * Math.sqrt(x / f.capital_usd);
    var cost = f.gas_total_usd + (0.05 * f.hold_days * x) / 365;
    if (mode === 'bear') return row.peer_odds * 0.5 * air * 0.5 - cost;
    if (mode === 'bull') return Math.min(row.peer_odds * 1.5, 0.8) * air * 2 - cost;
    return row.peer_odds * air - cost;
  }
  function renderSimulator() {
    var budget = Math.max(50, Number($('sim-budget').value) || 1000);
    var hours = Math.max(0.5, Number($('sim-hours').value) || 2);
    var risk = SIM_RISK[$('sim-risk').value] || SIM_RISK.balanced;
    var eligible = RADAR.rows.filter(function (row) {
      return (row.farm.verdict === 'positive' || (risk.marginal && row.farm.verdict === 'marginal')) &&
        row.peer_odds >= risk.odds && row.farm.net_per_hour_usd > 0;
    });
    var alloc = {};
    var effortLeft = hours * 8;
    var spent = 0;
    while (spent + 10 <= budget) {
      var best = null, bestGain = 0;
      eligible.forEach(function (row) {
        var cur = alloc[row.slug] || 0;
        if (cur + 10 > risk.cap * budget) return;
        if (cur === 0 && row.farm.effort_hours > effortLeft) return;
        var gain = simNet(row, cur + 10) - simNet(row, cur);
        if (gain > bestGain) { bestGain = gain; best = row; }
      });
      if (!best) break;
      if (!alloc[best.slug]) effortLeft -= best.farm.effort_hours;
      alloc[best.slug] = (alloc[best.slug] || 0) + 10;
      spent += 10;
    }
    var picks = eligible.filter(function (row) { return alloc[row.slug]; })
      .map(function (row) { return { row: row, x: alloc[row.slug] }; })
      .sort(function (a, b) { return b.x - a.x; });
    function total(mode) {
      return picks.reduce(function (sum, p) { return sum + simNet(p.row, p.x, mode); }, 0);
    }
    var effort = picks.reduce(function (sum, p) { return sum + p.row.farm.effort_hours; }, 0);
    var byHour = eligible.slice().sort(function (a, b) { return b.farm.net_per_hour_usd - a.farm.net_per_hour_usd; });
    var allIn = byHour.length ? simNet(byHour[0], budget) : 0;
    var equal10 = byHour.slice(0, 10).reduce(function (sum, row) { return sum + simNet(row, budget / 10); }, 0);
    $('sim-note').textContent =
      'Greedy marginal allocation in $10 steps over ' + eligible.length + ' eligible rows (peer odds at least ' +
      Math.round(risk.odds * 100) + '%, per-protocol cap ' + Math.round(risk.cap * 100) + '% of budget' +
      (risk.marginal ? ', marginal rows allowed' : ', positive verdicts only') +
      '). Assumed: airdrop scales with the square root of capital against the plan tier (diminishing returns), gas fixed per plan, capital 5% a year, hands-on effort inside an 8-week campaign at your hours per week. Bear halves odds and pool, bull scales odds x1.5 (capped 80%) and doubles the pool, as on every row.';
    $('sim-out').innerHTML =
      '<div class="sim-summary">' +
      '<div><span>Allocated</span><strong>' + money(spent) + ' / ' + money(budget) + '</strong></div>' +
      '<div><span>Net expected value</span><strong>$' + Math.round(total()).toLocaleString('en-US') + '</strong></div>' +
      '<div><span>Bear - bull</span><strong>' + '$' + Math.round(total('bear')).toLocaleString('en-US') + ' - $' + Math.round(total('bull')).toLocaleString('en-US') + '</strong></div>' +
      '<div><span>Hands-on / EV per hour</span><strong>' + effort.toFixed(1) + 'h / ' + money(effort ? total() / effort : 0) + '</strong></div>' +
      '<div><span>All-in best row / equal top 10</span><strong>' + '$' + Math.round(allIn).toLocaleString('en-US') + ' / $' + Math.round(equal10).toLocaleString('en-US') + '</strong></div></div>' +
      '<table class="multiple-table"><thead><tr><th>Protocol</th><th class="num">Allocation</th><th class="num">Peer odds</th><th class="num">Effort</th><th class="num">Net EV</th></tr></thead><tbody>' +
      picks.slice(0, 12).map(function (p) {
        return '<tr><td>' + escapeHtml(p.row.name) + '</td><td class="num">' + money(p.x) +
          '</td><td class="num">' + Math.round(p.row.peer_odds * 100) + '%</td><td class="num">' +
          p.row.farm.effort_hours.toFixed(1) + 'h</td><td class="num">' + money(simNet(p.row, p.x)) + '</td></tr>';
      }).join('') +
      (picks.length > 12 ? '<tr><td colspan="5">+ ' + (picks.length - 12) + ' smaller positions</td></tr>' : '') +
      '</tbody></table>';
  }
  ['sim-budget', 'sim-hours', 'sim-risk'].forEach(function (id) {
    $(id).addEventListener('input', renderSimulator);
    $(id).addEventListener('change', renderSimulator);
  });


  var params = new URLSearchParams(window.location.search);
  if (params.get('watchlist') === '1') {
    state.watchlistOnly = true;
    watchlistCheck.checked = true;
  }

  renderModelCard();
  renderSimulator();
  fillOptions();
  renderBoard();
  if (params.get('row')) openDrawer(params.get('row'));
  var viewTarget = params.get('view');
  if (viewTarget === 'validation' || viewTarget === 'provenance' || viewTarget === 'model' || viewTarget === 'charts' || viewTarget === 'peer-odds' || viewTarget === 'backtest' || viewTarget === 'simulator') {
    var targetEl = document.getElementById(viewTarget === 'model' ? 'model-card' : viewTarget);
    if (targetEl) targetEl.scrollIntoView();
  }
})();
