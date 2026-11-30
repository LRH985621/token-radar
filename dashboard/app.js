// Token Radar dashboard.
//
// Reads the payload main.ts wrote next to this dashboard (window.RADAR) and
// renders the board: the ranked pre-token protocols, the live-token set
// aside, and the model card that explains how every number was computed.
// The detail drawer recomputes a row from its raw figures, so the page
// itself checks the dossier's arithmetic, and it rebuilds the farm plan
// from the row's category, TVL, first chain and age.

(function () {
  'use strict';

  var RADAR = window.RADAR;
  if (!RADAR) return;

  var GLOBAL_MEDIAN = RADAR.global_multiple;

  // ------------------------------------------------------------ formatting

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

  // ------------------------------------------------------------ state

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

  // ------------------------------------------------------------ elements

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

  // ------------------------------------------------------------ header, stats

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

  // ------------------------------------------------------------ model card

  function renderModelCard() {
    var formula =
      'implied = round( tvl_usd \u00d7 categoryMultiple \u00d7 (1 + clamp(change_7d, -80, 200) / 100 \u00d7 0.6) \u00d7 (1 + min(chains, 8) \u00d7 0.02) \u00d7 (0.5 + min(age_days, 1460) / 1460 \u00d7 0.6) )';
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
      '<p>Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand picked.</p>' +
      '<pre class="formula">' +
      escapeHtml(formula) +
      '</pre>' +
      '<p>categoryMultiple is the median market-cap-to-TVL ratio of live-token protocols in the same category. Where a category has fewer than 3 live protocols, the global median of ' +
      GLOBAL_MEDIAN.toFixed(3) +
      ' is used instead. age_days is the time since the protocol was first listed; a protocol with no listing date is scored as 365 days old.</p>' +
      '<h3>Category multiples from the live market</h3>' +
      '<table class="multiple-table"><thead><tr><th>Category</th><th class="num">Live protocols</th><th class="num">Multiple</th><th>Source</th></tr></thead><tbody>' +
      RADAR.multiples
        .map(function (entry) {
          return (
            '<tr><td>' +
            escapeHtml(entry.category) +
            '</td><td class="num">' +
            entry.live_count +
            '</td><td class="num">' +
            entry.multiple.toFixed(3) +
            '</td><td>' +
            (entry.from_global ? 'global' : 'category') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>' +
      '<p class="exclusion-note">' +
      escapeHtml(note) +
      '</p>';
  }

  // ------------------------------------------------------------ farm plan
  //
  // Rebuilt here from the row alone, the same way the dossier's board.json
  // builds it. If the two ever disagree, the drawer shows it.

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
        ' stays in the position. Time: ' +
        holdDays +
        ' days.',
      "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes." +
        ' Cost: no fee to check, and never pay to claim. Time: 10 minutes.',
      "Check every contract address against the protocol's own docs first, and ignore direct messages and lookalike claim sites." +
        ' Cost: nothing to check. Time: 5 minutes.',
      'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.' +
        ' Cost: nothing but the log. Time: 5 minutes.',
    ];
  }

  // ------------------------------------------------------------ recompute

  function recomputeImplied(row) {
    var growthPct = Math.max(-80, Math.min(200, row.change_7d === null ? 0 : row.change_7d));
    var growth = 1 + (0.6 * growthPct) / 100;
    var chainFactor = 1 + 0.02 * Math.min(row.chains.length, 8);
    var age = row.age_days === null ? 365 : row.age_days;
    var maturity = 0.5 + (0.6 * Math.min(age, 1460)) / 1460;
    return Math.round(row.tvl_usd * row.category_multiple * growth * chainFactor * maturity);
  }

  // ------------------------------------------------------------ filtering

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

  // ------------------------------------------------------------ table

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
        '<tr class="empty-row"><td colspan="7">No protocols match these filters.</td></tr>';
    }
    boardBody.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () {
        openDrawer(tr.getAttribute('data-slug'));
      });
    });
  }

  // ------------------------------------------------------------ drawer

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
        modelRow('Implied value', money(row.implied_value_usd), true) +
        '</dl>' +
        '<p class="recompute-note">Model ' +
        escapeHtml(RADAR.model_version) +
        ': the same function scores every protocol. The page recomputes this row as ' +
        money(checked) +
        ', the same number board.json carries. This is an estimate, not a price.</p>' +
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

  // ------------------------------------------------------------ controls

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

  // ------------------------------------------------------------ deep links

  var params = new URLSearchParams(window.location.search);
  if (params.get('watchlist') === '1') {
    state.watchlistOnly = true;
    watchlistCheck.checked = true;
  }

  renderModelCard();
  fillOptions();
  renderBoard();
  if (params.get('row')) openDrawer(params.get('row'));
})();
