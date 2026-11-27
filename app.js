/**
 * ============================================================================
 * LEDGER/X — PRECISION TRADING JOURNAL ENGINE (FULL VERSION)
 * Arsitektur: Modular State Management, Pure Financial Math, Safe DOM & Canvas
 * ============================================================================
 */

"use strict";

/* ----------------------------------------------------------------------------
 * 1. KONSTANTA & DATASET DEMO BAWAAN
 * ---------------------------------------------------------------------------- */
const STORAGE_KEYS = {
  TRADES: "ledgerx_trades_v1",
  STARTING_BALANCE: "ledgerx_starting_balance_v1",
  CURRENCY: "ledgerx_currency_v1"
};

const CURRENCY_CONFIG = {
  USD: { locale: "en-US", rate: 1, decimals: 2, prefix: "$", suffix: "" },
  IDR: { locale: "id-ID", rate: 16500, decimals: 2, prefix: "Rp ", suffix: "" },
  USC: { locale: "en-US", rate: 100, decimals: 2, prefix: "", suffix: " USC" }
};

/**
 * Dataset contoh realistis agar pengguna dapat langsung mengeksplorasi
 * grafik equity curve, metrik R-multiple, dan filter saat pertama dibuka.
 */
const DEFAULT_DEMO_TRADES = [
  {
    id: "trd-1001",
    date: "2026-11-18T14:30",
    symbol: "XAUUSD",
    direction: "LONG",
    entry: 2612.5,
    exit: 2624.0,
    stopLoss: 2607.5,
    quantity: 50, // 0.50 standard lot (50 oz) -> +$575 gross
    fee: 3.5,
    setup: "Liquidity Sweep",
    session: "London Open / M15",
    tags: ["A+ Setup", "Disciplined"],
    notes: "Sweep Asia low diikuti displacement bullish M15. TP di BSL terdekat."
  },
  {
    id: "trd-1002",
    date: "2026-11-19T16:15",
    symbol: "EURUSD",
    direction: "SHORT",
    entry: 1.0585,
    exit: 1.0605,
    stopLoss: 1.0605,
    quantity: 100000, // 1.00 standard lot -> -$200 gross
    fee: 7.0,
    setup: "Mean Reversion",
    session: "NY Overlap / M15",
    tags: ["Stopped Out", "Valid Plan"],
    notes: "Harga menembus supply H1 saat rilis data makro AS. SL dieksekusi disiplin."
  },
  {
    id: "trd-1003",
    date: "2026-11-20T21:45",
    symbol: "BTCUSDT",
    direction: "LONG",
    entry: 91200,
    exit: 93600,
    stopLoss: 90200,
    quantity: 0.35, // 0.35 BTC -> +$840 gross
    fee: 12.6,
    setup: "Trend Pullback",
    session: "NY Session / H1",
    tags: ["A+ Setup", "Runner"],
    notes: "Retest EMA21 H1 dengan volume spot meningkat. Partial & trail SL."
  },
  {
    id: "trd-1004",
    date: "2026-11-22T15:05",
    symbol: "NAS100",
    direction: "SHORT",
    entry: 20840,
    exit: 20710,
    stopLoss: 20905,
    quantity: 4, // $4 per poin -> +$520 gross
    fee: 4.0,
    setup: "Opening Range Breakout",
    session: "NY Open / M5",
    tags: ["Clean Execution"],
    notes: "Breakdown ORB 15 menit pertama setelah gagal bertahan di atas VWAP."
  },
  {
    id: "trd-1005",
    date: "2026-11-24T19:20",
    symbol: "XAUUSD",
    direction: "LONG",
    entry: 2635.0,
    exit: 2629.0,
    stopLoss: 2629.0,
    quantity: 40, // -$240 gross
    fee: 2.8,
    setup: "News Momentum",
    session: "NY Session / M5",
    tags: ["FOMO", "Late Entry"],
    notes: "Mengejar candle impulsif tanpa menunggu retracement. Pelajaran penting."
  },
  {
    id: "trd-1006",
    date: "2026-11-26T14:50",
    symbol: "BTCUSDT",
    direction: "SHORT",
    entry: 94800,
    exit: 92950,
    stopLoss: 95600,
    quantity: 0.4, // +$740 gross
    fee: 14.0,
    setup: "Liquidity Sweep",
    session: "London / H1",
    tags: ["A+ Setup", "Bearish Divergence"],
    notes: "Fakeout di atas high sebelumnya, konfirmasi struktur turun M15."
  }
];

/* ----------------------------------------------------------------------------
 * 2. APPLICATION STATE (SINGLE SOURCE OF TRUTH)
 * ---------------------------------------------------------------------------- */
const state = {
  trades: [],
  startingBalance: 10000,
  currency: "USD",
  filters: {
    search: "",
    direction: "ALL",
    outcome: "ALL",
    setup: "ALL"
  },
  sortBy: "DATE_DESC",
  breakdownMode: "setup", // "setup" atau "symbol"
  chartPoints: [] // Menyimpan koordinat titik canvas untuk hover tooltip
};

/* ----------------------------------------------------------------------------
 * 3. UTILITAS KEAMANAN (XSS PREVENTION) & FORMATTING
 * ---------------------------------------------------------------------------- */

/**
 * Mengamankan string buatan pengguna sebelum disisipkan ke innerHTML
 * agar tidak dapat mengeksekusi tag HTML/JavaScript berbahaya (XSS).
 */
function escapeHTML(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Memformat angka mata uang USD dengan tanda +/- eksplisit bila diminta.
 */
function formatCurrency(amount, showSign = false) {
  const config = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.USD;
  const converted = Number(amount) * config.rate;
  const isNegative = converted < 0;
  const absFormatted = Math.abs(converted).toLocaleString(config.locale, {
    minimumFractionDigits: config.decimals,
    maximumFractionDigits: config.decimals
  });
  const sign = isNegative ? "-" : showSign && converted > 0 ? "+" : "";
  return `${sign}${config.prefix}${absFormatted}${config.suffix}`;
}

function getDisplayBalance() {
  const config = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.USD;
  return (Number(state.startingBalance) || 0) * config.rate;
}

function displayAmountToBase(amount) {
  const config = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.USD;
  return (Number(amount) || 0) / config.rate;
}

function baseAmountToDisplay(amount) {
  const config = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.USD;
  return (Number(amount) || 0) * config.rate;
}

function syncCurrencyControls() {
  const currencySelect = document.getElementById("currencySelect");
  const balanceInput = document.getElementById("startingBalanceInput");
  const balanceLabel = document.getElementById("initialEquityLabel");
  const feeLabel = document.getElementById("tradeFeeLabel");
  if (!currencySelect || !balanceInput || !balanceLabel) return;

  currencySelect.value = state.currency;
  balanceLabel.textContent = `INITIAL EQUITY (${state.currency})`;
  if (feeLabel) feeLabel.textContent = `Commission / Swap (${state.currency})`;
  balanceInput.value = getDisplayBalance().toFixed(
    state.currency === "USD" ? 2 : state.currency === "USC" ? 2 : 0
  );
  balanceInput.step = state.currency === "IDR" ? "10000" : "100";
  balanceInput.style.width = state.currency === "IDR" ? "120px" : "96px";
}

/**
 * Memformat harga aset secara adaptif (mendukung 2 desimal saham/emas hingga 5 desimal forex).
 */
function formatPrice(price) {
  const num = Number(price);
  if (!Number.isFinite(num)) return "0.00";
  if (num >= 100) {
    return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 5 });
}

/**
 * Memformat ISO datetime-local menjadi tampilan ringkas yang mudah dibaca.
 */
function formatDisplayDate(isoString) {
  const dateObj = new Date(isoString);
  if (Number.isNaN(dateObj.getTime())) return escapeHTML(isoString);
  return dateObj.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

/* ----------------------------------------------------------------------------
 * 4. MESIN KALKULASI FINANSIAL & METRIK TRADING
 * ---------------------------------------------------------------------------- */

/**
 * Menghitung Gross P&L, Net P&L, dan R-Multiple untuk satu objek trade.
 */
function calculateTradeMetrics(trade) {
  const entry = Number(trade.entry) || 0;
  const exit = Number(trade.exit) || 0;
  const qty = Number(trade.quantity) || 0;
  const fee = Number(trade.fee) || 0;
  const stopLoss =
    trade.stopLoss !== null && trade.stopLoss !== "" ? Number(trade.stopLoss) : null;

  // Selisih harga sesuai arah posisi (Long: Exit - Entry, Short: Entry - Exit)
  const priceDiff = trade.direction === "LONG" ? exit - entry : entry - exit;
  const grossPnl = priceDiff * qty;
  const netPnl = grossPnl - fee;

  // Kalkulasi R-Multiple jika Stop Loss valid dan memiliki jarak risiko > 0
  let rMultiple = null;
  if (stopLoss !== null && stopLoss > 0) {
    const riskPerUnit =
      trade.direction === "LONG" ? entry - stopLoss : stopLoss - entry;
    if (riskPerUnit > 0) {
      rMultiple = priceDiff / riskPerUnit;
    }
  }

  return {
    grossPnl,
    netPnl,
    rMultiple,
    outcome: netPnl > 0 ? "WIN" : netPnl < 0 ? "LOSS" : "BE"
  };
}

/**
 * Menghitung Maximum Drawdown (nominal USD & persentase dari puncak ekuitas)
 * berdasarkan deret ekuitas kronologis.
 */
function calculateMaxDrawdown(equitySeries) {
  if (!Array.isArray(equitySeries) || equitySeries.length === 0) {
    return { maxDdAmount: 0, maxDdPct: 0, peakEquity: 0, troughEquity: 0 };
  }

  let peak = equitySeries[0].equity;
  let maxDdAmount = 0;
  let maxDdPct = 0;
  let peakEquityAtMaxDd = peak;
  let troughEquityAtMaxDd = peak;

  for (const point of equitySeries) {
    const eq = Number(point.equity) || 0;
    if (eq > peak) {
      peak = eq;
    }

    const drawdownAmt = peak - eq;
    const drawdownPct = peak > 0 ? (drawdownAmt / peak) * 100 : 0;

    if (drawdownAmt > maxDdAmount) {
      maxDdAmount = drawdownAmt;
      maxDdPct = drawdownPct;
      peakEquityAtMaxDd = peak;
      troughEquityAtMaxDd = eq;
    }
  }

  return {
    maxDdAmount,
    maxDdPct,
    peakEquity: peakEquityAtMaxDd,
    troughEquity: troughEquityAtMaxDd
  };
}

/**
 * Menghitung perbandingan performa antara arah LONG dan SHORT
 * serta menemukan trade terbaik (Best Trade) dan terburuk (Worst Trade).
 */
function calculateDirectionAndExtremes(trades) {
  const stats = {
    LONG: { count: 0, wins: 0, netPnl: 0, winRate: 0 },
    SHORT: { count: 0, wins: 0, netPnl: 0, winRate: 0 },
    bestTrade: null,
    worstTrade: null
  };

  for (const trade of trades) {
    const metrics = calculateTradeMetrics(trade);
    const dir = trade.direction === "SHORT" ? "SHORT" : "LONG";

    stats[dir].count += 1;
    stats[dir].netPnl += metrics.netPnl;
    if (metrics.netPnl > 0) {
      stats[dir].wins += 1;
    }

    if (!stats.bestTrade || metrics.netPnl > stats.bestTrade.netPnl) {
      stats.bestTrade = {
        id: trade.id,
        symbol: trade.symbol,
        date: trade.date,
        netPnl: metrics.netPnl,
        rMultiple: metrics.rMultiple
      };
    }

    if (!stats.worstTrade || metrics.netPnl < stats.worstTrade.netPnl) {
      stats.worstTrade = {
        id: trade.id,
        symbol: trade.symbol,
        date: trade.date,
        netPnl: metrics.netPnl,
        rMultiple: metrics.rMultiple
      };
    }
  }

  ["LONG", "SHORT"].forEach((dir) => {
    const d = stats[dir];
    d.winRate = d.count > 0 ? (d.wins / d.count) * 100 : 0;
  });

  return stats;
}

/**
 * Menghitung seluruh KPI agregat dari daftar trade yang sedang aktif/terfilter.
 */
function calculatePortfolioKPIs(trades, startingBalance) {
  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let rSum = 0;
  let rCount = 0;

  // Urutkan kronologis (terlama ke terbaru) untuk menghitung streak & equity curve
  const chronological = [...trades].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let currentStreak = 0;
  let streakType = null; // "WIN" | "LOSS"

  const equitySeries = [
    {
      label: "Start",
      date: "Initial",
      symbol: "Initial Balance",
      pnl: 0,
      equity: startingBalance
    }
  ];

  let runningEquity = startingBalance;

  chronological.forEach((trade) => {
    const m = calculateTradeMetrics(trade);
    netPnl += m.netPnl;
    runningEquity += m.netPnl;

    if (m.netPnl > 0) {
      wins += 1;
      grossProfit += m.netPnl;
      if (streakType === "WIN") {
        currentStreak += 1;
      } else {
        streakType = "WIN";
        currentStreak = 1;
      }
    } else if (m.netPnl < 0) {
      losses += 1;
      grossLoss += Math.abs(m.netPnl);
      if (streakType === "LOSS") {
        currentStreak += 1;
      } else {
        streakType = "LOSS";
        currentStreak = 1;
      }
    } else {
      breakevens += 1;
    }

    if (m.rMultiple !== null && Number.isFinite(m.rMultiple)) {
      rSum += m.rMultiple;
      rCount += 1;
    }

    equitySeries.push({
      label: trade.symbol,
      date: formatDisplayDate(trade.date),
      symbol: trade.symbol,
      pnl: m.netPnl,
      equity: runningEquity
    });
  });

  const totalTrades = trades.length;
  const decidedTrades = wins + losses;
  const winRate = decidedTrades > 0 ? (wins / decidedTrades) * 100 : 0;

  // Penanganan aman pembagian nol pada Profit Factor
  let profitFactorDisplay = "0.00";
  if (grossLoss > 0) {
    profitFactorDisplay = (grossProfit / grossLoss).toFixed(2);
  } else if (grossProfit > 0) {
    profitFactorDisplay = "∞";
  }

  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const payoffRatio =
    avgLoss > 0 ? (avgWin / avgLoss).toFixed(2) : avgWin > 0 ? "∞" : "0.00";
  const expectancy = totalTrades > 0 ? netPnl / totalTrades : 0;
  const avgR = rCount > 0 ? rSum / rCount : null;
  const returnPct = startingBalance > 0 ? (netPnl / startingBalance) * 100 : 0;
  const maxDrawdown = calculateMaxDrawdown(equitySeries);
  const directionAndExtremes = calculateDirectionAndExtremes(trades);

  return {
    netPnl,
    returnPct,
    winRate,
    wins,
    losses,
    breakevens,
    grossProfit,
    grossLoss,
    profitFactorDisplay,
    avgWin,
    avgLoss,
    payoffRatio,
    expectancy,
    avgR,
    totalTrades,
    currentStreak,
    streakType,
    equitySeries,
    currentEquity: runningEquity,
    maxDrawdown,
    directionAndExtremes
  };
}

/* ----------------------------------------------------------------------------
 * 5. PENYIMPANAN LOKAL (LOCALSTORAGE PERSISTENCE) & NORMALISASI DATA
 * ---------------------------------------------------------------------------- */

function normalizeImportedTrade(rawTrade, index = 0) {
  const direction =
    String(rawTrade.direction || "LONG").toUpperCase() === "SHORT" ? "SHORT" : "LONG";

  const tags = Array.isArray(rawTrade.tags)
    ? rawTrade.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof rawTrade.tags === "string"
    ? rawTrade.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return {
    id:
      typeof rawTrade.id === "string" && rawTrade.id.trim()
        ? rawTrade.id.trim()
        : `trd-imp-${Date.now()}-${index}`,
    date: rawTrade.date || new Date().toISOString().slice(0, 16),
    symbol: String(rawTrade.symbol || "").trim().toUpperCase(),
    direction,
    entry: Number(rawTrade.entry),
    exit: Number(rawTrade.exit),
    stopLoss:
      rawTrade.stopLoss === null ||
      rawTrade.stopLoss === "" ||
      rawTrade.stopLoss === undefined
        ? null
        : Number(rawTrade.stopLoss),
    quantity: Number(rawTrade.quantity) > 0 ? Number(rawTrade.quantity) : 1,
    fee: Number.isFinite(Number(rawTrade.fee)) ? Math.max(0, Number(rawTrade.fee)) : 0,
    setup: String(rawTrade.setup || "General").trim() || "General",
    session: String(rawTrade.session || "").trim(),
    tags,
    notes: String(rawTrade.notes || "").trim()
  };
}

function loadFromStorage() {
  try {
    const savedCurrency = localStorage.getItem(STORAGE_KEYS.CURRENCY);
    if (savedCurrency && CURRENCY_CONFIG[savedCurrency]) {
      state.currency = savedCurrency;
    }

    const savedBalance = localStorage.getItem(STORAGE_KEYS.STARTING_BALANCE);
    if (savedBalance !== null && Number(savedBalance) > 0) {
      state.startingBalance = Number(savedBalance);
    }

    const rawTrades = localStorage.getItem(STORAGE_KEYS.TRADES);
    if (rawTrades) {
      const parsed = JSON.parse(rawTrades);
      if (Array.isArray(parsed)) {
        state.trades = parsed.map((t, idx) => normalizeImportedTrade(t, idx));
        return;
      }
    }
  } catch (err) {
    console.error("Gagal membaca localStorage:", err);
  }

  // Jika belum ada data tersimpan, isi dengan demo trades agar langsung siap pakai
  state.trades = [...DEFAULT_DEMO_TRADES];
  saveToStorage();
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.TRADES, JSON.stringify(state.trades));
    localStorage.setItem(
      STORAGE_KEYS.STARTING_BALANCE,
      String(state.startingBalance)
    );
    localStorage.setItem(STORAGE_KEYS.CURRENCY, state.currency);
  } catch (err) {
    console.error("Gagal menyimpan ke localStorage:", err);
    showToast("Peringatan: Penyimpanan browser penuh atau diblokir.");
  }
}

/* ----------------------------------------------------------------------------
 * 6. FILTERING & SORTING SELECTOR
 * ---------------------------------------------------------------------------- */

function getFilteredAndSortedTrades() {
  const query = state.filters.search.trim().toLowerCase();

  const filtered = state.trades.filter((trade) => {
    const metrics = calculateTradeMetrics(trade);

    if (
      state.filters.direction !== "ALL" &&
      trade.direction !== state.filters.direction
    ) {
      return false;
    }

    if (state.filters.outcome !== "ALL" && metrics.outcome !== state.filters.outcome) {
      return false;
    }

    if (state.filters.setup !== "ALL" && trade.setup !== state.filters.setup) {
      return false;
    }

    if (query) {
      const haystack = [
        trade.symbol,
        trade.setup,
        trade.session,
        trade.notes,
        ...(Array.isArray(trade.tags) ? trade.tags : [])
      ]
        .join(" ")
        .toLowerCase();

      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  // Pengurutan tabel
  return filtered.sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    const pnlA = calculateTradeMetrics(a).netPnl;
    const pnlB = calculateTradeMetrics(b).netPnl;

    switch (state.sortBy) {
      case "DATE_ASC":
        return dateA - dateB;
      case "PNL_DESC":
        return pnlB - pnlA;
      case "PNL_ASC":
        return pnlA - pnlB;
      case "DATE_DESC":
      default:
        return dateB - dateA;
    }
  });
}

/* ----------------------------------------------------------------------------
 * 7. RENDERING UI (KPI, BREAKDOWN, FILTER OPTIONS, TABLE)
 * ---------------------------------------------------------------------------- */

function renderKPIs(kpis) {
  const elNetPnl = document.getElementById("kpiNetPnl");
  elNetPnl.textContent = formatCurrency(kpis.netPnl, true);
  elNetPnl.className = `kpi-cell__value tabular ${
    kpis.netPnl > 0 ? "text-profit" : kpis.netPnl < 0 ? "text-loss" : ""
  }`;

  const signPct = kpis.returnPct > 0 ? "+" : "";
  document.getElementById("kpiNetReturn").textContent = `${signPct}${kpis.returnPct.toFixed(
    2
  )}% on initial equity`;

  document.getElementById("kpiWinRate").textContent = `${kpis.winRate.toFixed(1)}%`;
  document.getElementById(
    "kpiWinLossCount"
  ).textContent = `${kpis.wins}W / ${kpis.losses}L / ${kpis.breakevens}BE`;

  document.getElementById("kpiProfitFactor").textContent = kpis.profitFactorDisplay;
  document.getElementById("kpiGrossRatio").textContent =
    `GP ${formatCurrency(kpis.grossProfit)} / GL ${formatCurrency(kpis.grossLoss)}`;

  document.getElementById("kpiAvgWinLoss").textContent =
    `${formatCurrency(kpis.avgWin)} / ${formatCurrency(-kpis.avgLoss)}`;
  document.getElementById(
    "kpiPayoffRatio"
  ).textContent = `Payoff Ratio: ${kpis.payoffRatio}x`;

  const elExpectancy = document.getElementById("kpiExpectancy");
  elExpectancy.textContent = formatCurrency(kpis.expectancy, true);
  elExpectancy.className = `kpi-cell__value tabular ${
    kpis.expectancy > 0 ? "text-profit" : kpis.expectancy < 0 ? "text-loss" : ""
  }`;

  document.getElementById("kpiAvgR").textContent =
    kpis.avgR !== null
      ? `Avg R-Multiple: ${kpis.avgR >= 0 ? "+" : ""}${kpis.avgR.toFixed(2)}R`
      : "Avg R-Multiple: N/A";

  document.getElementById("kpiTotalTrades").textContent = String(kpis.totalTrades);
  const elStreak = document.getElementById("kpiStreak");
  if (kpis.streakType && kpis.currentStreak > 0) {
    elStreak.textContent = `Streak: ${kpis.currentStreak} ${kpis.streakType}`;
    elStreak.className = `kpi-cell__meta tabular ${
      kpis.streakType === "WIN" ? "text-profit" : "text-loss"
    }`;
  } else {
    elStreak.textContent = "Streak: —";
    elStreak.className = "kpi-cell__meta tabular";
  }

  document.getElementById("currentEquityDisplay").textContent = formatCurrency(
    kpis.currentEquity
  );
}

/**
 * Merender ringkasan performa berdasarkan Setup/Strategi atau Pair/Simbol.
 */
function renderBreakdown(trades) {
  const container = document.getElementById("breakdownList");
  if (trades.length === 0) {
    container.innerHTML = `<p class="empty-state">Belum ada data untuk dianalisis.</p>`;
    return;
  }

  const groupMap = new Map();
  trades.forEach((trade) => {
    const key =
      state.breakdownMode === "setup"
        ? trade.setup || "Uncategorized"
        : trade.symbol || "Unknown";
    const m = calculateTradeMetrics(trade);

    if (!groupMap.has(key)) {
      groupMap.set(key, { name: key, pnl: 0, count: 0, wins: 0 });
    }
    const entry = groupMap.get(key);
    entry.pnl += m.netPnl;
    entry.count += 1;
    if (m.netPnl > 0) entry.wins += 1;
  });

  // Urutkan berdasarkan kontribusi Net P&L tertinggi
  const sortedGroups = Array.from(groupMap.values()).sort((a, b) => b.pnl - a.pnl);
  const maxAbsPnl = Math.max(...sortedGroups.map((g) => Math.abs(g.pnl)), 1);

  container.innerHTML = sortedGroups
    .map((item) => {
      const winRate = item.count > 0 ? ((item.wins / item.count) * 100).toFixed(0) : 0;
      const barWidth = Math.min((Math.abs(item.pnl) / maxAbsPnl) * 100, 100).toFixed(1);
      const statusClass =
        item.pnl > 0 ? "text-profit" : item.pnl < 0 ? "text-loss" : "";
      const barClass =
        item.pnl > 0 ? "is-profit" : item.pnl < 0 ? "is-loss" : "";

      return `
        <div class="breakdown-item">
          <div class="breakdown-item__top">
            <span class="breakdown-item__name">${escapeHTML(item.name)}</span>
            <strong class="tabular ${statusClass}">${formatCurrency(
        item.pnl,
        true
      )}</strong>
          </div>
          <div class="breakdown-bar">
            <div class="breakdown-bar__fill ${barClass}" style="width: ${barWidth}%"></div>
          </div>
          <div class="breakdown-item__stats tabular">
            <span>${item.count} trades</span>
            <span>Win Rate: ${winRate}%</span>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * Memperbarui daftar opsi filter Setup secara dinamis sesuai data yang ada.
 */
function syncSetupFilterOptions() {
  const select = document.getElementById("filterSetup");
  const currentVal = state.filters.setup;
  const uniqueSetups = Array.from(
    new Set(state.trades.map((t) => t.setup).filter(Boolean))
  ).sort();

  select.innerHTML =
    `<option value="ALL">Setup: All</option>` +
    uniqueSetups
      .map(
        (setup) =>
          `<option value="${escapeHTML(setup)}" ${
            setup === currentVal ? "selected" : ""
          }>${escapeHTML(setup)}</option>`
      )
      .join("");
}

/**
 * Merender baris tabel Execution Ledger dengan sanitasi HTML penuh.
 */
function renderLedgerTable(filteredTrades) {
  const tbody = document.getElementById("ledgerTableBody");
  document.getElementById("filteredCountBadge").textContent = `${
    filteredTrades.length
  } ${filteredTrades.length === 1 ? "entry" : "entries"}`;

  if (filteredTrades.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="empty-state">
          Tidak ada catatan eksekusi yang sesuai dengan filter saat ini.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filteredTrades
    .map((trade) => {
      const m = calculateTradeMetrics(trade);
      const pnlClass =
        m.netPnl > 0 ? "text-profit" : m.netPnl < 0 ? "text-loss" : "";
      const sideClass =
        trade.direction === "LONG" ? "side-pill--long" : "side-pill--short";

      const rDisplay =
        m.rMultiple !== null
          ? `${m.rMultiple >= 0 ? "+" : ""}${m.rMultiple.toFixed(2)}R`
          : "—";
      const rClass =
        m.rMultiple !== null
          ? m.rMultiple > 0
            ? "text-profit"
            : m.rMultiple < 0
            ? "text-loss"
            : ""
          : "";

      const tagsHtml =
        Array.isArray(trade.tags) && trade.tags.length > 0
          ? `<div class="tag-list">${trade.tags
              .map((tag) => `<span class="tag-chip">${escapeHTML(tag)}</span>`)
              .join("")}</div>`
          : "";

      return `
        <tr>
          <td>
            <div class="tabular">${formatDisplayDate(trade.date)}</div>
            <small style="color: var(--ink-muted)">${escapeHTML(
              trade.session || "—"
            )}</small>
          </td>
          <td><strong>${escapeHTML(trade.symbol)}</strong></td>
          <td><span class="side-pill ${sideClass}">${escapeHTML(
        trade.direction
      )}</span></td>
          <td class="num tabular">${escapeHTML(trade.quantity)}</td>
          <td class="num tabular">
            ${formatPrice(trade.entry)} → ${formatPrice(trade.exit)}
          </td>
          <td class="num tabular">
            ${trade.stopLoss ? formatPrice(trade.stopLoss) : "—"}
          </td>
          <td class="num tabular ${rClass}"><strong>${rDisplay}</strong></td>
          <td class="num tabular ${pnlClass}">
            <strong>${formatCurrency(m.netPnl, true)}</strong>
            ${
              Number(trade.fee) > 0
                ? `<div style="font-size:10px;color:var(--ink-muted)">Fee: ${formatCurrency(
                    -Number(trade.fee)
                  )}</div>`
                : ""
            }
          </td>
          <td>
            <div><strong>${escapeHTML(trade.setup)}</strong></div>
            ${tagsHtml}
          </td>
          <td class="notes-cell">${escapeHTML(trade.notes || "—")}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="row-btn" data-action="edit" data-id="${escapeHTML(
                trade.id
              )}">
                Edit
              </button>
              <button type="button" class="row-btn row-btn--danger" data-action="delete" data-id="${escapeHTML(
                trade.id
              )}">
                Delete
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");
}

/* ----------------------------------------------------------------------------
 * 8. NATIVE HTML5 CANVAS EQUITY CURVE RENDERER (RETINA + INTERACTIVE HOVER)
 * ---------------------------------------------------------------------------- */

function renderEquityChart(equitySeries, startingBalance) {
  const canvas = document.getElementById("equityCanvas");
  const wrapper = document.getElementById("canvasWrapper");
  if (!canvas || !wrapper) return;

  const rect = wrapper.getBoundingClientRect();
  const width = Math.max(rect.width - 32, 280);
  const height = Math.max(rect.height - 28, 180);

  // Dukungan layar Retina / HiDPI agar garis tajam presisi
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const pad = {
    top: 18,
    right: 20,
    bottom: 28,
    left: state.currency === "IDR" || state.currency === "USC" ? 112 : 68
  };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = equitySeries.map((p) => p.equity);
  let minVal = Math.min(...values, startingBalance);
  let maxVal = Math.max(...values, startingBalance);

  // Beri margin vertikal 12% agar garis tidak menempel di tepi atas/bawah
  const range = maxVal - minVal || Math.max(startingBalance * 0.05, 100);
  minVal -= range * 0.12;
  maxVal += range * 0.12;

  const getX = (index) => {
    if (equitySeries.length <= 1) return pad.left + plotW / 2;
    return pad.left + (index / (equitySeries.length - 1)) * plotW;
  };

  const getY = (val) => {
    return pad.top + ((maxVal - val) / (maxVal - minVal)) * plotH;
  };

  // 1. Gambar Grid Horizontal & Label Sumbu Y
  ctx.font = '11px "IBM Plex Mono", monospace';
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  const gridLines = 4;
  for (let i = 0; i <= gridLines; i++) {
    const ratio = i / gridLines;
    const val = maxVal - ratio * (maxVal - minVal);
    const y = pad.top + ratio * plotH;

    ctx.strokeStyle = "#eceef2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();

    ctx.fillStyle = "#868c98";
    ctx.fillText(formatCurrency(val), pad.left - 10, y);
  }

  // 2. Gambar Garis Baseline Saldo Awal (Putus-putus)
  const baselineY = getY(startingBalance);
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "#a0a6b2";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, baselineY);
  ctx.lineTo(width - pad.right, baselineY);
  ctx.stroke();
  ctx.restore();

  // 3. Hitung Koordinat Titik & Gambar Area Fill + Garis Utama
  const coords = equitySeries.map((pt, idx) => ({
    ...pt,
    x: getX(idx),
    y: getY(pt.equity)
  }));
  state.chartPoints = coords;

  if (coords.length > 1) {
    const lastEquity = coords[coords.length - 1].equity;
    const isOverallProfit = lastEquity >= startingBalance;
    const strokeColor = isOverallProfit ? "#0d7a4b" : "#c92a2a";

    // Area gradasi halus di bawah kurva
    const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
    gradient.addColorStop(
      0,
      isOverallProfit ? "rgba(13, 122, 75, 0.14)" : "rgba(201, 42, 42, 0.14)"
    );
    gradient.addColorStop(1, "rgba(255, 255, 255, 0.0)");

    ctx.beginPath();
    ctx.moveTo(coords[0].x, pad.top + plotH);
    coords.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    // Garis kurva tajam
    ctx.beginPath();
    ctx.moveTo(coords[0].x, coords[0].y);
    coords.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  // 4. Gambar Node Titik Eksekusi
  coords.forEach((pt, idx) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, idx === 0 ? 3 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle =
      idx === 0 ? "#525866" : pt.pnl >= 0 ? "#0d7a4b" : "#c92a2a";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // 5. Label Sumbu X (Awal & Akhir)
  ctx.fillStyle = "#868c98";
  ctx.textAlign = "left";
  ctx.fillText("Start", pad.left, height - 8);
  if (coords.length > 1) {
    ctx.textAlign = "right";
    ctx.fillText(`Trade #${coords.length - 1}`, width - pad.right, height - 8);
  }
}

/**
 * Mengelola tooltip interaktif saat kursor bergerak di atas kanvas Equity Curve.
 */
function handleCanvasMouseMove(event) {
  const canvas = document.getElementById("equityCanvas");
  const tooltip = document.getElementById("canvasTooltip");
  if (!canvas || !tooltip || state.chartPoints.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const mouseX = event.clientX - rect.left;

  let closest = state.chartPoints[0];
  let minDist = Math.abs(mouseX - closest.x);

  for (const pt of state.chartPoints) {
    const dist = Math.abs(mouseX - pt.x);
    if (dist < minDist) {
      minDist = dist;
      closest = pt;
    }
  }

  if (minDist > 36) {
    tooltip.hidden = true;
    return;
  }

  tooltip.hidden = false;
  tooltip.innerHTML = `
    <div><strong>${escapeHTML(closest.symbol)}</strong> (${escapeHTML(
    closest.date
  )})</div>
    <div>Equity: ${formatCurrency(closest.equity)}</div>
    ${
      closest.date !== "Initial"
        ? `<div>Trade P&L: ${formatCurrency(closest.pnl, true)}</div>`
        : ""
    }
  `;

  const tooltipX = Math.min(closest.x + 16, rect.width - 175);
  const tooltipY = Math.max(closest.y - 10, 12);
  tooltip.style.left = `${Math.max(tooltipX, 12)}px`;
  tooltip.style.top = `${tooltipY}px`;
}

/* ----------------------------------------------------------------------------
 * 9. MANAJEMEN MODAL FORM, LIVE PREVIEW & CRUD ACTIONS
 * ---------------------------------------------------------------------------- */

function openTradeModal(tradeToEdit = null) {
  const backdrop = document.getElementById("tradeModalBackdrop");
  const form = document.getElementById("tradeForm");
  const errorEl = document.getElementById("formErrorMsg");
  form.reset();
  errorEl.hidden = true;

  if (tradeToEdit) {
    document.getElementById("modalTitle").textContent = "EDIT EXECUTION RECORD";
    document.getElementById("btnSaveTrade").textContent = "Update Execution";
    document.getElementById("tradeId").value = tradeToEdit.id;
    document.getElementById("tradeDate").value = tradeToEdit.date;
    document.getElementById("tradeSymbol").value = tradeToEdit.symbol;
    document.getElementById("tradeDirection").value = tradeToEdit.direction;
    document.getElementById("tradeEntry").value = tradeToEdit.entry;
    document.getElementById("tradeExit").value = tradeToEdit.exit;
    document.getElementById("tradeStopLoss").value = tradeToEdit.stopLoss ?? "";
    document.getElementById("tradeQuantity").value = tradeToEdit.quantity;
    document.getElementById("tradeFee").value = baseAmountToDisplay(tradeToEdit.fee ?? 0);
    document.getElementById("tradeSetup").value = tradeToEdit.setup;
    document.getElementById("tradeSession").value = tradeToEdit.session || "";
    document.getElementById("tradeTags").value = Array.isArray(tradeToEdit.tags)
      ? tradeToEdit.tags.join(", ")
      : "";
    document.getElementById("tradeNotes").value = tradeToEdit.notes || "";
  } else {
    document.getElementById("modalTitle").textContent = "LOG NEW EXECUTION";
    document.getElementById("btnSaveTrade").textContent = "Simpan Execution";
    document.getElementById("tradeId").value = "";

    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    document.getElementById("tradeDate").value = now.toISOString().slice(0, 16);
  }

  updateLiveFormPreview();
  backdrop.hidden = false;
  document.getElementById("tradeSymbol").focus();
}

function closeTradeModal() {
  document.getElementById("tradeModalBackdrop").hidden = true;
}

/**
 * Menghitung dan menampilkan pratinjau Gross P&L, Net P&L, dan R-Multiple
 * secara real-time saat pengguna mengetik di form.
 */
function updateLiveFormPreview() {
  const draft = {
    direction: document.getElementById("tradeDirection").value,
    entry: parseFloat(document.getElementById("tradeEntry").value) || 0,
    exit: parseFloat(document.getElementById("tradeExit").value) || 0,
    stopLoss: document.getElementById("tradeStopLoss").value,
    quantity: parseFloat(document.getElementById("tradeQuantity").value) || 0,
    fee: displayAmountToBase(
      parseFloat(document.getElementById("tradeFee").value) || 0
    )
  };

  const metrics = calculateTradeMetrics(draft);

  const elGross = document.getElementById("previewGrossPnl");
  const elNet = document.getElementById("previewNetPnl");
  const elR = document.getElementById("previewRMultiple");

  elGross.textContent = formatCurrency(metrics.grossPnl, true);
  elGross.className =
    metrics.grossPnl > 0 ? "text-profit" : metrics.grossPnl < 0 ? "text-loss" : "";

  elNet.textContent = formatCurrency(metrics.netPnl, true);
  elNet.className =
    metrics.netPnl > 0 ? "text-profit" : metrics.netPnl < 0 ? "text-loss" : "";

  if (metrics.rMultiple !== null) {
    elR.textContent = `${metrics.rMultiple >= 0 ? "+" : ""}${metrics.rMultiple.toFixed(
      2
    )}R`;
    elR.className =
      metrics.rMultiple > 0 ? "text-profit" : metrics.rMultiple < 0 ? "text-loss" : "";
  } else {
    elR.textContent = "N/A";
    elR.className = "";
  }
}

function handleFormSubmit(event) {
  event.preventDefault();
  const errorEl = document.getElementById("formErrorMsg");

  const id = document.getElementById("tradeId").value.trim();
  const date = document.getElementById("tradeDate").value;
  const symbol = document.getElementById("tradeSymbol").value.trim().toUpperCase();
  const direction = document.getElementById("tradeDirection").value;
  const entry = parseFloat(document.getElementById("tradeEntry").value);
  const exit = parseFloat(document.getElementById("tradeExit").value);
  const rawSl = document.getElementById("tradeStopLoss").value.trim();
  const stopLoss = rawSl === "" ? null : parseFloat(rawSl);
  const quantity = parseFloat(document.getElementById("tradeQuantity").value);
  const fee = displayAmountToBase(
    parseFloat(document.getElementById("tradeFee").value) || 0
  );
  const setup = document.getElementById("tradeSetup").value.trim();
  const session = document.getElementById("tradeSession").value.trim();
  const tags = document
    .getElementById("tradeTags")
    .value.split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const notes = document.getElementById("tradeNotes").value.trim();

  if (
    !date ||
    !symbol ||
    !setup ||
    !(entry > 0) ||
    !(exit > 0) ||
    !(quantity > 0)
  ) {
    errorEl.textContent =
      "Mohon lengkapi Tanggal, Symbol, Setup, Entry (> 0), Exit (> 0), dan Quantity (> 0).";
    errorEl.hidden = false;
    return;
  }

  const tradePayload = {
    id: id || `trd-${Date.now()}`,
    date,
    symbol,
    direction,
    entry,
    exit,
    stopLoss,
    quantity,
    fee,
    setup,
    session,
    tags,
    notes
  };

  if (id) {
    const idx = state.trades.findIndex((t) => t.id === id);
    if (idx !== -1) {
      state.trades[idx] = tradePayload;
      showToast(`Execution ${symbol} berhasil diperbarui.`);
    }
  } else {
    state.trades.push(tradePayload);
    showToast(`Execution ${symbol} berhasil dicatat.`);
  }

  saveToStorage();
  closeTradeModal();
  renderApp();
}

function handleDeleteTrade(tradeId) {
  const target = state.trades.find((t) => t.id === tradeId);
  if (!target) return;

  const confirmed = window.confirm(
    `Hapus catatan trade ${target.symbol} (${formatDisplayDate(
      target.date
    )})? Tindakan ini tidak dapat dibatalkan.`
  );
  if (!confirmed) return;

  state.trades = state.trades.filter((t) => t.id !== tradeId);
  saveToStorage();
  renderApp();
  showToast(`Trade ${target.symbol} telah dihapus.`);
}

/* ----------------------------------------------------------------------------
 * 10. EXPORT & IMPORT DATA (JSON & CSV)
 * ---------------------------------------------------------------------------- */

function exportToJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    startingBalance: state.startingBalance,
    trades: state.trades
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json"
  });
  triggerDownload(
    blob,
    `ledgerx-backup-${new Date().toISOString().slice(0, 10)}.json`
  );
  showToast("File JSON berhasil diekspor.");
}

function exportToCSV() {
  const headers = [
    "ID",
    "Date",
    "Symbol",
    "Direction",
    "Quantity",
    "Entry",
    "Exit",
    "StopLoss",
    "Fee",
    "GrossPnL",
    "NetPnL",
    "RMultiple",
    "Setup",
    "Session",
    "Tags",
    "Notes"
  ];

  const rows = state.trades.map((t) => {
    const m = calculateTradeMetrics(t);
    const cols = [
      t.id,
      t.date,
      t.symbol,
      t.direction,
      t.quantity,
      t.entry,
      t.exit,
      t.stopLoss ?? "",
      t.fee ?? 0,
      m.grossPnl.toFixed(2),
      m.netPnl.toFixed(2),
      m.rMultiple !== null ? m.rMultiple.toFixed(2) : "",
      t.setup,
      t.session || "",
      (t.tags || []).join("; "),
      t.notes || ""
    ];
    return cols.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(",");
  });

  const csvContent = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerDownload(
    blob,
    `ledgerx-executions-${new Date().toISOString().slice(0, 10)}.csv`
  );
  showToast("File CSV berhasil diekspor.");
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function handleImportJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(String(e.target?.result || ""));
      const importedTrades = Array.isArray(parsed) ? parsed : parsed.trades;

      if (!Array.isArray(importedTrades)) {
        throw new Error("Format JSON tidak valid.");
      }

      const sanitized = importedTrades
        .filter(
          (t) =>
            t &&
            typeof t.symbol === "string" &&
            t.symbol.trim() !== "" &&
            Number.isFinite(Number(t.entry)) &&
            Number.isFinite(Number(t.exit))
        )
        .map((t, idx) => normalizeImportedTrade(t, idx));

      state.trades = sanitized;
      if (parsed.startingBalance && Number(parsed.startingBalance) > 0) {
        state.startingBalance = Number(parsed.startingBalance);
        syncCurrencyControls();
      }

      saveToStorage();
      renderApp();
      showToast(`Berhasil mengimpor ${sanitized.length} catatan trade.`);
    } catch (err) {
      alert(`Gagal mengimpor file JSON: ${err.message}`);
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

/* ----------------------------------------------------------------------------
 * 11. ORKESTRASI RENDER UTAMA & EVENT LISTENERS
 * ---------------------------------------------------------------------------- */

let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById("toastNotification");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3000);
}

/**
 * Fungsi orkestrator utama: memperbarui seluruh tampilan dari state saat ini.
 */
function renderApp() {
  syncSetupFilterOptions();
  const visibleTrades = getFilteredAndSortedTrades();
  const kpis = calculatePortfolioKPIs(visibleTrades, state.startingBalance);

  renderKPIs(kpis);
  renderEquityChart(kpis.equitySeries, state.startingBalance);
  renderBreakdown(visibleTrades);
  renderLedgerTable(visibleTrades);
}

function bindEvents() {
  document
    .getElementById("currencySelect")
    .addEventListener("change", (e) => {
      if (!CURRENCY_CONFIG[e.target.value]) return;
      state.currency = e.target.value;
      syncCurrencyControls();
      saveToStorage();
      renderApp();
    });

  document
    .getElementById("startingBalanceInput")
    .addEventListener("change", (e) => {
      const val = parseFloat(e.target.value);
      if (val > 0) {
        const config = CURRENCY_CONFIG[state.currency] || CURRENCY_CONFIG.USD;
        state.startingBalance = val / config.rate;
        syncCurrencyControls();
        saveToStorage();
        renderApp();
      } else {
        syncCurrencyControls();
      }
    });

  document
    .getElementById("btnOpenModal")
    .addEventListener("click", () => openTradeModal());
  document.getElementById("btnExportCsv").addEventListener("click", exportToCSV);
  document
    .getElementById("btnExportJson")
    .addEventListener("click", exportToJSON);
  document
    .getElementById("inputImportJson")
    .addEventListener("change", handleImportJSON);
  document.getElementById("btnResetDemo").addEventListener("click", () => {
    if (
      window.confirm(
        "Muat ulang data contoh bawaan? Data saat ini akan diganti."
      )
    ) {
      state.trades = [...DEFAULT_DEMO_TRADES];
      state.startingBalance = 10000;
      syncCurrencyControls();
      saveToStorage();
      renderApp();
      showToast("Data demo berhasil dimuat ulang.");
    }
  });

  document
    .getElementById("btnCloseModal")
    .addEventListener("click", closeTradeModal);
  document
    .getElementById("btnCancelForm")
    .addEventListener("click", closeTradeModal);
  document
    .getElementById("tradeModalBackdrop")
    .addEventListener("click", (e) => {
      if (e.target.id === "tradeModalBackdrop") closeTradeModal();
    });
  document
    .getElementById("tradeForm")
    .addEventListener("submit", handleFormSubmit);

  [
    "tradeDirection",
    "tradeEntry",
    "tradeExit",
    "tradeStopLoss",
    "tradeQuantity",
    "tradeFee"
  ].forEach((fieldId) => {
    document
      .getElementById(fieldId)
      .addEventListener("input", updateLiveFormPreview);
  });

  document.getElementById("filterSearch").addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    renderApp();
  });
  document
    .getElementById("filterDirection")
    .addEventListener("change", (e) => {
      state.filters.direction = e.target.value;
      renderApp();
    });
  document.getElementById("filterOutcome").addEventListener("change", (e) => {
    state.filters.outcome = e.target.value;
    renderApp();
  });
  document.getElementById("filterSetup").addEventListener("change", (e) => {
    state.filters.setup = e.target.value;
    renderApp();
  });
  document.getElementById("sortOrder").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderApp();
  });
  document.getElementById("btnClearFilters").addEventListener("click", () => {
    state.filters = {
      search: "",
      direction: "ALL",
      outcome: "ALL",
      setup: "ALL"
    };
    state.sortBy = "DATE_DESC";
    document.getElementById("filterSearch").value = "";
    document.getElementById("filterDirection").value = "ALL";
    document.getElementById("filterOutcome").value = "ALL";
    document.getElementById("filterSetup").value = "ALL";
    document.getElementById("sortOrder").value = "DATE_DESC";
    renderApp();
  });

  document.querySelectorAll("[data-breakdown]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-breakdown]")
        .forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.breakdownMode = btn.dataset.breakdown;
      renderBreakdown(getFilteredAndSortedTrades());
    });
  });

  document.getElementById("ledgerTableBody").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const { action, id } = btn.dataset;
    if (action === "edit") {
      const target = state.trades.find((t) => t.id === id);
      if (target) openTradeModal(target);
    } else if (action === "delete") {
      handleDeleteTrade(id);
    }
  });

  const canvas = document.getElementById("equityCanvas");
  canvas.addEventListener("mousemove", handleCanvasMouseMove);
  canvas.addEventListener("mouseleave", () => {
    document.getElementById("canvasTooltip").hidden = true;
  });

  window.addEventListener("resize", () => {
    const visibleTrades = getFilteredAndSortedTrades();
    const kpis = calculatePortfolioKPIs(visibleTrades, state.startingBalance);
    renderEquityChart(kpis.equitySeries, state.startingBalance);
  });

  document.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      !document.getElementById("tradeModalBackdrop").hidden
    ) {
      closeTradeModal();
    }
  });
}

/* ----------------------------------------------------------------------------
 * 12. INISIALISASI APLIKASI
 * ---------------------------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", () => {
  loadFromStorage();
  syncCurrencyControls();
  bindEvents();
  renderApp();
});