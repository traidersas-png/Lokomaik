// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { XMLParser } from "fast-xml-parser";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
var BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var SYMBOL_RE = /^[A-Za-z0-9._=\-^]{1,16}$/;
var ALLOWED_RANGES = {
  "1d": ["1m", "2m", "5m", "15m", "30m"],
  "5d": ["5m", "15m", "30m", "60m"],
  "1mo": ["60m", "1d"],
  "3mo": ["1d"],
  "6mo": ["1d"],
  ytd: ["1d"],
  "1y": ["1d", "1wk"],
  "2y": ["1wk"],
  "5y": ["1wk", "1mo"]
};
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var cache = /* @__PURE__ */ new Map();
function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}
function setCached(key, data, ttlMs) {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}
async function fetchWithTimeout(url, options = {}, timeoutMs = 1e4, useBrowserUa = true) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const baseHeaders = useBrowserUa ? { "User-Agent": BROWSER_UA } : {};
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...baseHeaders,
        ...options.headers || {}
      }
    });
  } finally {
    clearTimeout(id);
  }
}
var INSTRUMENTS = [
  // Índices y Futuros
  { symbol: "^GSPC", label: "S&P 500", shortName: "SPX", category: "indices", decimals: 2 },
  { symbol: "^NDX", label: "Nasdaq 100", shortName: "NDX", category: "indices", decimals: 2 },
  { symbol: "^DJI", label: "Dow Jones 30", shortName: "DJI", category: "indices", decimals: 0 },
  { symbol: "^RUT", label: "Russell 2000", shortName: "RUT", category: "indices", decimals: 2 },
  { symbol: "ES=F", label: "Futuro S&P 500", shortName: "ES", category: "indices", decimals: 2 },
  { symbol: "NQ=F", label: "Futuro Nasdaq", shortName: "NQ", category: "indices", decimals: 2 },
  { symbol: "^STOXX50E", label: "Euro Stoxx 50", shortName: "SX5E", category: "indices", decimals: 2 },
  { symbol: "^N225", label: "Nikkei 225", shortName: "N225", category: "indices", decimals: 0 },
  // Volatilidad
  { symbol: "^VIX", label: "CBOE VIX", shortName: "VIX", category: "volatilidad", decimals: 2 },
  { symbol: "^VIX9D", label: "VIX 9 D\xEDas", shortName: "VIX9D", category: "volatilidad", decimals: 2 },
  { symbol: "^VVIX", label: "Vol de Vol (VVIX)", shortName: "VVIX", category: "volatilidad", decimals: 2 },
  { symbol: "^MOVE", label: "MOVE Bonos", shortName: "MOVE", category: "volatilidad", decimals: 2 },
  // Tipos (Yields USA)
  { symbol: "^IRX", label: "Bono USA 3M", shortName: "US3M", category: "tipos", decimals: 3, unit: "%" },
  { symbol: "^FVX", label: "Bono USA 5A", shortName: "US5Y", category: "tipos", decimals: 3, unit: "%" },
  { symbol: "^TNX", label: "Bono USA 10A", shortName: "US10Y", category: "tipos", decimals: 3, unit: "%" },
  { symbol: "^TYX", label: "Bono USA 30A", shortName: "US30Y", category: "tipos", decimals: 3, unit: "%" },
  // Crédito & Liquidez ETFs
  { symbol: "HYG", label: "High Yield Corp", shortName: "HYG", category: "credito", decimals: 2 },
  { symbol: "LQD", label: "Inv. Grade Corp", shortName: "LQD", category: "credito", decimals: 2 },
  { symbol: "TLT", label: "Tesoro +20A", shortName: "TLT", category: "credito", decimals: 2 },
  { symbol: "IEF", label: "Tesoro 7-10A", shortName: "IEF", category: "credito", decimals: 2 },
  { symbol: "SHY", label: "Tesoro 1-3A", shortName: "SHY", category: "credito", decimals: 2 },
  // Divisas
  { symbol: "DX-Y.NYB", label: "\xCDndice D\xF3lar", shortName: "DXY", category: "divisas", decimals: 2 },
  { symbol: "EURUSD=X", label: "Euro / D\xF3lar", shortName: "EUR/USD", category: "divisas", decimals: 4 },
  { symbol: "USDJPY=X", label: "D\xF3lar / Yen", shortName: "USD/JPY", category: "divisas", decimals: 2 },
  { symbol: "GBPUSD=X", label: "Libra / D\xF3lar", shortName: "GBP/USD", category: "divisas", decimals: 4 },
  { symbol: "USDCHF=X", label: "D\xF3lar / Franco", shortName: "USD/CHF", category: "divisas", decimals: 4 },
  { symbol: "USDCNH=X", label: "D\xF3lar / Yuan Offshore", shortName: "USD/CNH", category: "divisas", decimals: 4 },
  // Materias primas
  { symbol: "GC=F", label: "Oro", shortName: "XAU", category: "materias", decimals: 2 },
  { symbol: "SI=F", label: "Plata", shortName: "XAG", category: "materias", decimals: 2 },
  { symbol: "CL=F", label: "Petr\xF3leo WTI", shortName: "WTI", category: "materias", decimals: 2 },
  { symbol: "HG=F", label: "Cobre", shortName: "HG", category: "materias", decimals: 3 },
  { symbol: "NG=F", label: "Gas Natural", shortName: "NG", category: "materias", decimals: 3 },
  // Cripto
  { symbol: "BTC-USD", label: "Bitcoin", shortName: "BTC", category: "cripto", decimals: 0 },
  { symbol: "ETH-USD", label: "Ethereum", shortName: "ETH", category: "cripto", decimals: 2 },
  { symbol: "SOL-USD", label: "Solana", shortName: "SOL", category: "cripto", decimals: 2 }
];
var INSTRUMENT_MAP = new Map(INSTRUMENTS.map((i) => [i.symbol.toUpperCase(), i]));
var OPTIONS_TICKERS = /* @__PURE__ */ new Set([
  "SPY",
  "QQQ",
  "IWM",
  "_SPX",
  "_NDX",
  "SPX",
  "NDX",
  "NVDA",
  "AAPL",
  "TSLA",
  "MSFT",
  "META",
  "AMZN",
  "TLT",
  "GLD",
  "HYG",
  "XLK",
  "XLC",
  "XLF",
  "XLE",
  "XLV",
  "XLY",
  "XLP",
  "XLI",
  "XLB",
  "XLU",
  "XLRE"
]);
async function fetchYahooChart(symbol, range, interval) {
  const encoded = encodeURIComponent(symbol);
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&includePrePost=false`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 8e3);
  if (!resp.ok) {
    throw new Error(`Yahoo HTTP ${resp.status}`);
  }
  const json = await resp.json();
  return json?.chart?.result?.[0] ?? null;
}
async function fetchQuoteForMeta(meta) {
  try {
    const result = await fetchYahooChart(meta.symbol, "5d", "1h");
    const m = result?.meta;
    const closesRaw = result?.indicators?.quote?.[0]?.close ?? [];
    const sparkline = closesRaw.filter((v) => typeof v === "number" && Number.isFinite(v)).slice(-28);
    const price = typeof m?.regularMarketPrice === "number" ? m.regularMarketPrice : sparkline[sparkline.length - 1] ?? 0;
    const prev = typeof m?.chartPreviousClose === "number" ? m.chartPreviousClose : typeof m?.previousClose === "number" ? m.previousClose : sparkline[0] ?? price;
    const ts = result?.timestamp ?? [];
    let prevDayClose = prev;
    if (ts.length > 1 && closesRaw.length === ts.length) {
      const lastDay = new Date(ts[ts.length - 1] * 1e3).toISOString().slice(0, 10);
      for (let i = ts.length - 1; i >= 0; i--) {
        const d = new Date(ts[i] * 1e3).toISOString().slice(0, 10);
        const c = closesRaw[i];
        if (d !== lastDay && typeof c === "number" && Number.isFinite(c)) {
          prevDayClose = c;
          break;
        }
      }
    }
    const change = price - prevDayClose;
    const changePercent = prevDayClose > 0 ? change / prevDayClose * 100 : 0;
    return {
      symbol: meta.symbol,
      label: meta.label,
      shortName: meta.shortName,
      category: meta.category,
      price,
      previousClose: prevDayClose,
      change,
      changePercent,
      dayHigh: typeof m?.regularMarketDayHigh === "number" ? m.regularMarketDayHigh : void 0,
      dayLow: typeof m?.regularMarketDayLow === "number" ? m.regularMarketDayLow : void 0,
      currency: m?.currency,
      unit: meta.unit,
      sparkline,
      updatedAt: Date.now(),
      decimals: meta.decimals,
      source: "Yahoo Finance"
    };
  } catch (err) {
    return {
      symbol: meta.symbol,
      label: meta.label,
      shortName: meta.shortName,
      category: meta.category,
      price: 0,
      previousClose: 0,
      change: 0,
      changePercent: 0,
      sparkline: [],
      updatedAt: Date.now(),
      decimals: meta.decimals,
      unit: meta.unit,
      source: "Yahoo Finance",
      error: err instanceof Error ? err.message : "Error de red"
    };
  }
}
async function runWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
function computeSMA(values, period) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    out.push(i >= period - 1 ? Number((sum / period).toFixed(4)) : null);
  }
  return out;
}
app.get("/api/markets", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "markets:all";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  try {
    const quotes = await runWithConcurrency(INSTRUMENTS, 8, fetchQuoteForMeta);
    const payload = { quotes, updatedAt: Date.now() };
    setCached(cacheKey, payload, 3e4);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "No se pudieron obtener cotizaciones." });
  }
});
app.get("/api/quote", async (req, res) => {
  const rawSym = String(req.query.symbol ?? "").trim().toUpperCase();
  if (!SYMBOL_RE.test(rawSym)) {
    res.status(400).json({ error: "S\xEDmbolo no v\xE1lido." });
    return;
  }
  const cacheKey = `quote:${rawSym}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const known = INSTRUMENT_MAP.get(rawSym);
  const meta = known ?? {
    symbol: rawSym,
    label: rawSym,
    shortName: rawSym,
    category: "indices",
    decimals: 2
  };
  const q = await fetchQuoteForMeta(meta);
  if (q.price > 0) {
    setCached(cacheKey, q, 25e3);
  }
  res.json(q);
});
app.get("/api/chart", async (req, res) => {
  const rawSym = String(req.query.symbol ?? "^GSPC").trim().toUpperCase();
  const range = String(req.query.range ?? "3mo").trim().toLowerCase();
  const requestedInterval = String(req.query.interval ?? "").trim().toLowerCase();
  if (!SYMBOL_RE.test(rawSym)) {
    res.status(400).json({ error: "S\xEDmbolo no v\xE1lido." });
    return;
  }
  const allowedIntervals = ALLOWED_RANGES[range];
  if (!allowedIntervals) {
    res.status(400).json({ error: "Rango no v\xE1lido." });
    return;
  }
  const interval = allowedIntervals.includes(requestedInterval) ? requestedInterval : allowedIntervals[allowedIntervals.length - 1];
  const cacheKey = `chart:${rawSym}:${range}:${interval}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  try {
    const result = await fetchYahooChart(rawSym, range, interval);
    if (!result) {
      res.status(404).json({ error: "No hay datos para este s\xEDmbolo." });
      return;
    }
    const ts = result.timestamp ?? [];
    const q = result.indicators?.quote?.[0] ?? {};
    const opens = q.open ?? [];
    const highs = q.high ?? [];
    const lows = q.low ?? [];
    const closes = q.close ?? [];
    const volumes = q.volume ?? [];
    const candlesRaw = [];
    for (let i = 0; i < ts.length; i++) {
      const c = closes[i];
      if (typeof c !== "number" || !Number.isFinite(c)) continue;
      const dt = new Date(ts[i] * 1e3);
      const isIntraday = range === "1d" || range === "5d";
      const label = isIntraday ? dt.toLocaleString("es-ES", {
        month: range === "5d" ? "short" : void 0,
        day: range === "5d" ? "2-digit" : void 0,
        hour: "2-digit",
        minute: "2-digit"
      }) : dt.toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: range === "5y" ? "2-digit" : void 0 });
      candlesRaw.push({
        time: ts[i],
        label,
        date: dt.toISOString(),
        open: typeof opens[i] === "number" ? Number(opens[i]) : c,
        high: typeof highs[i] === "number" ? Number(highs[i]) : c,
        low: typeof lows[i] === "number" ? Number(lows[i]) : c,
        close: c,
        volume: typeof volumes[i] === "number" ? Number(volumes[i]) : 0
      });
    }
    const closeVals = candlesRaw.map((c) => c.close);
    const sma20 = computeSMA(closeVals, 20);
    const sma50 = computeSMA(closeVals, 50);
    const sma200 = computeSMA(closeVals, 200);
    const candles = candlesRaw.map((c, idx) => ({
      ...c,
      sma20: sma20[idx],
      sma50: sma50[idx],
      sma200: sma200[idx]
    }));
    const price = typeof result.meta?.regularMarketPrice === "number" ? result.meta.regularMarketPrice : candles[candles.length - 1]?.close ?? 0;
    const previousClose = typeof result.meta?.chartPreviousClose === "number" ? result.meta.chartPreviousClose : candles[0]?.open ?? price;
    const change = price - previousClose;
    const changePercent = previousClose > 0 ? change / previousClose * 100 : 0;
    const known = INSTRUMENT_MAP.get(rawSym);
    const payload = {
      symbol: rawSym,
      name: known?.label ?? result.meta?.shortName ?? result.meta?.longName ?? rawSym,
      range,
      interval,
      currency: result.meta?.currency,
      price,
      previousClose,
      change,
      changePercent,
      candles,
      updatedAt: Date.now()
    };
    const ttl = range === "1d" ? 3e4 : 12e4;
    setCached(cacheKey, payload, ttl);
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Error consultando hist\xF3rico." });
  }
});
async function fetchFredSeries(seriesId, cosd) {
  const safeId = seriesId.replace(/[^A-Z0-9_]/g, "");
  const cacheKey = `fred:${safeId}:${cosd ?? "all"}`;
  const cached = getCached(cacheKey);
  if (cached && cached.length > 0) return cached;
  const qs = cosd && DATE_RE.test(cosd) ? `&cosd=${cosd}` : "";
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${safeId}${qs}`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: "text/csv" } }, 1e4, false);
  if (!resp.ok) {
    throw new Error(`FRED ${safeId} HTTP ${resp.status}`);
  }
  const text = await resp.text();
  const lines = text.trim().split("\n");
  const points = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, valStr] = lines[i].split(",");
    if (!date || !valStr || valStr === ".") continue;
    const value = Number(valStr);
    if (!Number.isFinite(value)) continue;
    points.push({ date: date.trim(), value });
  }
  if (points.length > 0) {
    setCached(cacheKey, points, 10 * 6e4);
  }
  return points;
}
function getLatest(series) {
  return series.length > 0 ? series[series.length - 1] : null;
}
function getValueNDaysAgo(series, targetDateStr) {
  if (series.length === 0) return null;
  let best = null;
  for (const p of series) {
    if (p.date <= targetDateStr) {
      best = p.value;
    } else {
      break;
    }
  }
  return best ?? series[0].value;
}
function isoDaysAgo(baseDate, days) {
  const d = new Date(baseDate.getTime() - days * 864e5);
  return d.toISOString().slice(0, 10);
}
async function fetchTreasuryTga() {
  try {
    const url = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?filter=account_type:eq:Treasury%20General%20Account%20(TGA)%20Closing%20Balance&sort=-record_date&page[size]=10";
    const resp = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 8e3);
    if (!resp.ok) return null;
    const json = await resp.json();
    const rows = (json.data ?? []).filter((r) => r.close_today_bal && r.close_today_bal !== "null");
    if (rows.length === 0) return null;
    const latest = rows[0];
    const valueMillions = Number(latest.close_today_bal);
    if (!Number.isFinite(valueMillions)) return null;
    const older = rows[Math.min(4, rows.length - 1)];
    const olderVal = older?.close_today_bal ? Number(older.close_today_bal) / 1e3 : null;
    return {
      valueBillions: valueMillions / 1e3,
      date: latest.record_date ?? "",
      prevWeekBillions: olderVal !== null && Number.isFinite(olderVal) ? olderVal : null
    };
  } catch {
    return null;
  }
}
app.get("/api/liquidity", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "liquidity:snapshot";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const now = /* @__PURE__ */ new Date();
  const start2y = isoDaysAgo(now, 740);
  const errors = [];
  const safeFred = async (id, start) => {
    try {
      return await fetchFredSeries(id, start);
    } catch (e) {
      errors.push(`${id}: ${e instanceof Error ? e.message : "error"}`);
      return [];
    }
  };
  try {
    const fredSpecs = [
      { id: "WALCL", start: start2y },
      { id: "WTREGEN", start: start2y },
      { id: "RRPONTSYD", start: start2y },
      { id: "SOFR", start: isoDaysAgo(now, 180) },
      { id: "EFFR", start: isoDaysAgo(now, 180) },
      { id: "IORB", start: isoDaysAgo(now, 180) },
      { id: "BAMLH0A0HYM2", start: isoDaysAgo(now, 380) },
      { id: "T10Y2Y", start: isoDaysAgo(now, 380) },
      { id: "T10Y3M", start: isoDaysAgo(now, 380) },
      { id: "T10YIE", start: isoDaysAgo(now, 380) },
      { id: "DFII10", start: isoDaysAgo(now, 380) },
      { id: "DGS3MO", start: isoDaysAgo(now, 400) },
      { id: "DGS2", start: isoDaysAgo(now, 400) },
      { id: "DGS5", start: isoDaysAgo(now, 400) },
      { id: "DGS10", start: isoDaysAgo(now, 400) },
      { id: "DGS30", start: isoDaysAgo(now, 400) },
      { id: "NFCI", start: isoDaysAgo(now, 380) },
      { id: "M2SL", start: isoDaysAgo(now, 800) }
    ];
    const [fredResults, treasuryTga, spxChart] = await Promise.all([
      runWithConcurrency(fredSpecs, 4, (spec) => safeFred(spec.id, spec.start)),
      fetchTreasuryTga(),
      fetchYahooChart("^GSPC", "2y", "1wk").catch(() => null)
    ]);
    const [
      walcl,
      wtregen,
      rrp,
      sofr,
      effr,
      iorb,
      hyOas,
      t10y2y,
      t10y3m,
      t10yie,
      dfii10,
      dgs3mo,
      dgs2,
      dgs5,
      dgs10,
      dgs30,
      nfci,
      m2
    ] = fredResults;
    const spxByDate = [];
    if (spxChart?.timestamp && spxChart.indicators?.quote?.[0]?.close) {
      const closes = spxChart.indicators.quote[0].close;
      for (let i = 0; i < spxChart.timestamp.length; i++) {
        const c = closes[i];
        if (typeof c === "number" && Number.isFinite(c)) {
          spxByDate.push({
            date: new Date(spxChart.timestamp[i] * 1e3).toISOString().slice(0, 10),
            value: c
          });
        }
      }
    }
    const netLiquidityHistory = walcl.map((w) => {
      const walclB = w.value / 1e3;
      const tgaM = getValueNDaysAgo(wtregen, w.date) ?? 0;
      const tgaB = tgaM / 1e3;
      const rrpB = getValueNDaysAgo(rrp, w.date) ?? 0;
      const net = walclB - tgaB - rrpB;
      const spxVal = getValueNDaysAgo(spxByDate, w.date);
      return {
        date: w.date,
        netLiquidity: Number(net.toFixed(1)),
        walcl: Number(walclB.toFixed(1)),
        tga: Number(tgaB.toFixed(1)),
        rrp: Number(rrpB.toFixed(1)),
        spx: spxVal !== null ? Number(spxVal.toFixed(1)) : null
      };
    });
    const lastNL = netLiquidityHistory[netLiquidityHistory.length - 1];
    const prev1wNL = netLiquidityHistory[Math.max(0, netLiquidityHistory.length - 2)];
    const prev4wNL = netLiquidityHistory[Math.max(0, netLiquidityHistory.length - 5)];
    const latestFredTga = getLatest(wtregen);
    const tgaBillions = treasuryTga ? treasuryTga.valueBillions : (latestFredTga?.value ?? 0) / 1e3;
    const tgaDate = treasuryTga?.date || latestFredTga?.date || "";
    const tgaChg1w = treasuryTga?.prevWeekBillions !== null && treasuryTga?.prevWeekBillions !== void 0 ? treasuryTga.valueBillions - treasuryTga.prevWeekBillions : lastNL && prev1wNL ? lastNL.tga - prev1wNL.tga : 0;
    const latestRrp = getLatest(rrp);
    const latestSofr = getLatest(sofr);
    const latestEffr = getLatest(effr);
    const latestIorb = getLatest(iorb);
    const sofrIorbSpreadBps = latestSofr && latestIorb ? Math.round((latestSofr.value - latestIorb.value) * 100) : null;
    const latestHyOas = getLatest(hyOas);
    const hyOas1m = getValueNDaysAgo(hyOas, isoDaysAgo(now, 32));
    const latestT10y2y = getLatest(t10y2y);
    const latestT10y3m = getLatest(t10y3m);
    const latestT10yie = getLatest(t10yie);
    const latestDfii10 = getLatest(dfii10);
    const latestNfci = getLatest(nfci);
    const latestM2 = getLatest(m2);
    const m2OneYearAgo = getValueNDaysAgo(m2, isoDaysAgo(now, 370));
    const m2YoY = latestM2 && m2OneYearAgo && m2OneYearAgo > 0 ? (latestM2.value - m2OneYearAgo) / m2OneYearAgo * 100 : null;
    const fundingHistory = sofr.slice(-65).map((s) => ({
      date: s.date,
      sofr: s.value,
      effr: getValueNDaysAgo(effr, s.date),
      iorb: getValueNDaysAgo(iorb, s.date)
    }));
    const creditStep = Math.max(1, Math.floor(hyOas.length / 80));
    const creditHistory = hyOas.filter((_, i) => i % creditStep === 0 || i === hyOas.length - 1).map((p) => ({
      date: p.date,
      hyOas: p.value,
      nfci: getValueNDaysAgo(nfci, p.date),
      dfii10: getValueNDaysAgo(dfii10, p.date),
      t10yie: getValueNDaysAgo(t10yie, p.date)
    }));
    const d1m = isoDaysAgo(now, 32);
    const d3m = isoDaysAgo(now, 95);
    const d1y = isoDaysAgo(now, 370);
    const curveDefs = [
      { tenor: "3M", months: 3, series: dgs3mo },
      { tenor: "2A", months: 24, series: dgs2 },
      { tenor: "5A", months: 60, series: dgs5 },
      { tenor: "10A", months: 120, series: dgs10 },
      { tenor: "30A", months: 360, series: dgs30 }
    ];
    const yieldCurve = curveDefs.filter((d) => d.series.length > 0).map((d) => ({
      tenor: d.tenor,
      months: d.months,
      current: getLatest(d.series).value,
      prev1m: getValueNDaysAgo(d.series, d1m),
      prev3m: getValueNDaysAgo(d.series, d3m),
      prev1y: getValueNDaysAgo(d.series, d1y)
    }));
    const allWeeklyFlows = [];
    for (let i = 1; i < netLiquidityHistory.length; i++) {
      const cur = netLiquidityHistory[i];
      const prev = netLiquidityHistory[i - 1];
      const deltaWalcl = Number((cur.walcl - prev.walcl).toFixed(1));
      const tgaImpact = Number((-(cur.tga - prev.tga)).toFixed(1));
      const rrpImpact = Number((-(cur.rrp - prev.rrp)).toFixed(1));
      const deltaNet = Number((cur.netLiquidity - prev.netLiquidity).toFixed(1));
      allWeeklyFlows.push({
        date: cur.date,
        deltaNet,
        deltaWalcl,
        tgaImpact,
        rrpImpact
      });
    }
    const weeklyFlows = allWeeklyFlows.slice(-28);
    const calcZScore = (arr) => {
      if (arr.length < 12) return null;
      const latest = arr[arr.length - 1];
      const hist = arr.slice(0, -1);
      const mean = hist.reduce((a, b) => a + b, 0) / hist.length;
      const variance = hist.reduce((a, b) => a + (b - mean) ** 2, 0) / hist.length;
      const std = Math.sqrt(variance);
      if (std < 1e-3) return 0;
      return Number(((latest - mean) / std).toFixed(2));
    };
    const netLiqZ = calcZScore(allWeeklyFlows.map((f) => f.deltaNet));
    const walclZ = calcZScore(allWeeklyFlows.map((f) => f.deltaWalcl));
    const tgaZ = calcZScore(allWeeklyFlows.map((f) => -f.tgaImpact));
    const rrpZ = calcZScore(allWeeklyFlows.map((f) => -f.rrpImpact));
    const walclChg1w = lastNL && prev1wNL ? Number((lastNL.walcl - prev1wNL.walcl).toFixed(1)) : 0;
    const tgaChg4w = lastNL && prev4wNL ? Number((lastNL.tga - prev4wNL.tga).toFixed(1)) : 0;
    const rrpChg1w = lastNL && prev1wNL ? Number((lastNL.rrp - prev1wNL.rrp).toFixed(1)) : 0;
    const netLiquidityChg1w = lastNL && prev1wNL ? Number((lastNL.netLiquidity - prev1wNL.netLiquidity).toFixed(1)) : 0;
    const netLiquidityChg4w = lastNL && prev4wNL ? Number((lastNL.netLiquidity - prev4wNL.netLiquidity).toFixed(1)) : 0;
    const tgaChg1wVal = Number(tgaChg1w.toFixed(1));
    const rrpChg4wVal = lastNL && prev4wNL ? Number((lastNL.rrp - prev4wNL.rrp).toFixed(1)) : 0;
    const alerts = [];
    const latestDate = lastNL?.date ?? tgaDate;
    if (Math.abs(netLiquidityChg1w) >= 40 || netLiqZ !== null && Math.abs(netLiqZ) >= 1.4) {
      const injecting = netLiquidityChg1w > 0;
      alerts.push({
        id: "net-liq-1w",
        metric: "netLiquidity",
        label: "Liquidez Neta Fed",
        severity: Math.abs(netLiquidityChg1w) >= 80 || netLiqZ !== null && Math.abs(netLiqZ) >= 2 ? "critical" : "warning",
        direction: injecting ? "inyeccion" : "drenaje",
        valueFormatted: `$${(lastNL?.netLiquidity ?? 0).toFixed(1)}B`,
        changeFormatted: `${netLiquidityChg1w >= 0 ? "+" : ""}${netLiquidityChg1w.toFixed(1)}B (1s)`,
        zScore: netLiqZ,
        message: injecting ? "Inyecci\xF3n neta relevante hacia reservas del sistema en la \xFAltima semana." : "Drenaje neto relevante de liquidez bancaria en la \xFAltima semana.",
        date: latestDate
      });
    }
    if (Math.abs(tgaChg1wVal) >= 30 || tgaZ !== null && Math.abs(tgaZ) >= 1.4) {
      const draining = tgaChg1wVal > 0;
      alerts.push({
        id: "tga-1w",
        metric: "tga",
        label: "Cuenta del Tesoro (TGA)",
        severity: Math.abs(tgaChg1wVal) >= 65 || tgaZ !== null && Math.abs(tgaZ) >= 2 ? "critical" : "warning",
        direction: draining ? "drenaje" : "inyeccion",
        valueFormatted: `$${tgaBillions.toFixed(1)}B`,
        changeFormatted: `${tgaChg1wVal >= 0 ? "+" : ""}${tgaChg1wVal.toFixed(1)}B (1s)`,
        zScore: tgaZ,
        message: draining ? "Subida brusca de la TGA: el Tesoro absorbe reservas (posible emisi\xF3n/impuestos)." : "Ca\xEDda brusca de la TGA: el Tesoro inyecta gasto neto en el sistema bancario.",
        date: tgaDate || latestDate
      });
    }
    const rrpLevel = latestRrp?.value ?? 0;
    if (rrpLevel < 30 || Math.abs(rrpChg1w) >= 20 || rrpZ !== null && Math.abs(rrpZ) >= 1.5) {
      alerts.push({
        id: "rrp-status",
        metric: "rrp",
        label: "Reverse Repo (ON RRP)",
        severity: rrpLevel < 15 ? "warning" : "info",
        direction: rrpChg1w <= 0 ? "inyeccion" : "drenaje",
        valueFormatted: `$${rrpLevel.toFixed(1)}B`,
        changeFormatted: `${rrpChg1w >= 0 ? "+" : ""}${rrpChg1w.toFixed(1)}B (1s)`,
        zScore: rrpZ,
        message: rrpLevel < 30 ? "Colch\xF3n ON RRP pr\xE1cticamente agotado: futuras subidas de TGA drenan directo reservas bancarias." : rrpChg1w < 0 ? "Salida r\xE1pida de fondos desde ON RRP hacia letras o reservas." : "Aumento brusco de liquidez aparcada en la ventanilla ON RRP.",
        date: latestRrp?.date ?? latestDate
      });
    }
    if (sofrIorbSpreadBps !== null && sofrIorbSpreadBps >= 3) {
      alerts.push({
        id: "sofr-stress",
        metric: "sofrSpread",
        label: "Spread SOFR \u2212 IORB",
        severity: sofrIorbSpreadBps >= 6 ? "critical" : "warning",
        direction: "tension",
        valueFormatted: `${sofrIorbSpreadBps > 0 ? "+" : ""}${sofrIorbSpreadBps} pb`,
        changeFormatted: `SOFR ${latestSofr?.value.toFixed(2)}% vs IORB ${latestIorb?.value.toFixed(2)}%`,
        zScore: null,
        message: "La financiaci\xF3n repo supera el techo IORB: se\xF1al temprana de fricci\xF3n en reservas.",
        date: latestSofr?.date ?? latestDate
      });
    }
    if (latestHyOas && hyOas1m !== null && latestHyOas.value - hyOas1m >= 0.25) {
      const diff = latestHyOas.value - hyOas1m;
      alerts.push({
        id: "hy-oas-widen",
        metric: "hyOas",
        label: "Spread Cr\xE9dito HY OAS",
        severity: diff >= 0.5 ? "critical" : "warning",
        direction: "tension",
        valueFormatted: `${latestHyOas.value.toFixed(2)}%`,
        changeFormatted: `+${(diff * 100).toFixed(0)} pb (1m)`,
        zScore: null,
        message: "Ampliaci\xF3n r\xE1pida del diferencial High Yield: deterioro en condiciones crediticias.",
        date: latestHyOas.date
      });
    }
    const snapshot = {
      updatedAt: Date.now(),
      summary: {
        netLiquidity: lastNL?.netLiquidity ?? 0,
        netLiquidityChg1w,
        netLiquidityChg4w,
        walcl: lastNL?.walcl ?? 0,
        walclChg1w,
        walclChg4w: lastNL && prev4wNL ? Number((lastNL.walcl - prev4wNL.walcl).toFixed(1)) : 0,
        tga: Number(tgaBillions.toFixed(1)),
        tgaDate,
        tgaChg1w: tgaChg1wVal,
        tgaChg4w,
        rrp: Number(rrpLevel.toFixed(1)),
        rrpChg1w,
        rrpChg4w: rrpChg4wVal,
        sofr: latestSofr?.value ?? null,
        effr: latestEffr?.value ?? null,
        iorb: latestIorb?.value ?? null,
        sofrIorbSpreadBps,
        hyOas: latestHyOas?.value ?? null,
        hyOasChg1m: latestHyOas && hyOas1m !== null ? Number((latestHyOas.value - hyOas1m).toFixed(2)) : null,
        t10y2y: latestT10y2y?.value ?? null,
        t10y3m: latestT10y3m?.value ?? null,
        t10yie: latestT10yie?.value ?? null,
        dfii10: latestDfii10?.value ?? null,
        nfci: latestNfci?.value ?? null,
        m2: latestM2 ? Number(latestM2.value.toFixed(0)) : null,
        m2YoY: m2YoY !== null ? Number(m2YoY.toFixed(2)) : null
      },
      zScores: {
        netLiquidity1w: netLiqZ,
        walcl1w: walclZ,
        tga1w: tgaZ,
        rrp1w: rrpZ
      },
      netLiquidityHistory,
      weeklyFlows,
      fundingHistory,
      creditHistory,
      yieldCurve,
      alerts,
      errors
    };
    if (snapshot.summary.netLiquidity > 0) {
      setCached(cacheKey, snapshot, 5 * 6e4);
    }
    if (snapshot.summary.netLiquidity === 0 && snapshot.yieldCurve.length === 0) {
      res.status(502).json({ error: "FRED no respondi\xF3 temporalmente. Intenta actualizar de nuevo." });
      return;
    }
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Error al consultar datos de liquidez." });
  }
});
var OCC_RE = /^([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;
function parseOccSymbol(occ) {
  const m = OCC_RE.exec(occ);
  if (!m) return null;
  const yy = m[2];
  const mm = m[3];
  const dd = m[4];
  const type = m[5] === "C" ? "CALL" : "PUT";
  const strike = Number(m[6]) / 1e3;
  return { exp: `20${yy}-${mm}-${dd}`, type, strike };
}
function calcDte(expDate) {
  const today = /* @__PURE__ */ new Date();
  today.setUTCHours(0, 0, 0, 0);
  const exp = /* @__PURE__ */ new Date(`${expDate}T00:00:00Z`);
  return Math.max(0, Math.round((exp.getTime() - today.getTime()) / 864e5));
}
app.get("/api/options", async (req, res) => {
  const rawSym = String(req.query.symbol ?? "SPY").trim().toUpperCase();
  const reqExp = String(req.query.expiration ?? "ALL").trim().toUpperCase();
  const normalizedSym = rawSym === "SPX" ? "_SPX" : rawSym === "NDX" ? "_NDX" : rawSym;
  if (!OPTIONS_TICKERS.has(normalizedSym)) {
    res.status(400).json({ error: "Ticker de opciones no soportado." });
    return;
  }
  if (reqExp !== "ALL" && !DATE_RE.test(reqExp)) {
    res.status(400).json({ error: "Fecha de vencimiento no v\xE1lida." });
    return;
  }
  const rawCacheKey = `cboe:raw:${normalizedSym}`;
  let rawData = getCached(rawCacheKey);
  if (!rawData || req.query.refresh === "1") {
    try {
      const url = `https://cdn.cboe.com/api/global/delayed_quotes/options/${encodeURIComponent(normalizedSym)}.json`;
      const resp = await fetchWithTimeout(
        url,
        {
          headers: {
            Accept: "application/json",
            Referer: "https://www.cboe.com/",
            Origin: "https://www.cboe.com"
          }
        },
        12e3
      );
      if (!resp.ok) {
        throw new Error(`CBOE HTTP ${resp.status}`);
      }
      rawData = await resp.json();
      setCached(rawCacheKey, rawData, 9e4);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "No se pudo obtener la cadena de opciones de CBOE."
      });
      return;
    }
  }
  const d = rawData.data;
  const spotPrice = Number(d?.current_price ?? 0);
  const previousClose = Number(d?.prev_day_close ?? spotPrice);
  const changePercent = Number(
    d?.price_change_percent ?? (previousClose > 0 ? (spotPrice - previousClose) / previousClose * 100 : 0)
  );
  const rawOptions = d?.options ?? [];
  if (spotPrice <= 0 || rawOptions.length === 0) {
    res.status(404).json({ error: "Cadena de opciones vac\xEDa para este activo." });
    return;
  }
  const parsed = [];
  const expSet = /* @__PURE__ */ new Set();
  for (const row of rawOptions) {
    const info = parseOccSymbol(row.option);
    if (!info) continue;
    const dte = calcDte(info.exp);
    if (dte > 180) continue;
    const oi = Number(row.open_interest ?? 0);
    const vol = Number(row.volume ?? 0);
    const gamma = Number(row.gamma ?? 0);
    const delta = Number(row.delta ?? 0);
    const iv = Number(row.iv ?? 0);
    const bid = Number(row.bid ?? 0);
    const ask = Number(row.ask ?? 0);
    const last = Number(row.last_trade_price ?? 0) || (bid > 0 && ask > 0 ? (bid + ask) / 2 : 0);
    const sign = info.type === "CALL" ? 1 : -1;
    const gexUsd = sign * oi * gamma * 100 * spotPrice * spotPrice * 0.01;
    const gexM = gexUsd / 1e6;
    expSet.add(info.exp);
    parsed.push({
      occ: row.option,
      exp: info.exp,
      dte,
      type: info.type,
      strike: info.strike,
      vol,
      oi,
      bid,
      ask,
      last,
      iv,
      delta,
      gamma,
      gexM
    });
  }
  const availableExpirations = Array.from(expSet).sort().slice(0, 14);
  const selectedExpiration = reqExp !== "ALL" && availableExpirations.includes(reqExp) ? reqExp : "ALL";
  const expBuckets = /* @__PURE__ */ new Map();
  for (const c of parsed) {
    if (!availableExpirations.includes(c.exp)) continue;
    const list = expBuckets.get(c.exp) ?? [];
    list.push(c);
    expBuckets.set(c.exp, list);
  }
  const expirations = availableExpirations.map((exp) => {
    const list = expBuckets.get(exp) ?? [];
    let callVol = 0, putVol = 0, callOi = 0, putOi = 0, netGex = 0;
    let atmIvSum = 0, atmIvCount = 0;
    for (const c of list) {
      if (c.type === "CALL") {
        callVol += c.vol;
        callOi += c.oi;
      } else {
        putVol += c.vol;
        putOi += c.oi;
      }
      netGex += c.gexM;
      if (c.iv > 0 && Math.abs(c.strike - spotPrice) / spotPrice <= 0.015) {
        atmIvSum += c.iv;
        atmIvCount++;
      }
    }
    return {
      expiration: exp,
      dte: calcDte(exp),
      callVol,
      putVol,
      callOi,
      putOi,
      pcVolRatio: callVol > 0 ? Number((putVol / callVol).toFixed(2)) : 0,
      atmIv: atmIvCount > 0 ? Number((atmIvSum / atmIvCount * 100).toFixed(2)) : null,
      netGex: Number(netGex.toFixed(2))
    };
  });
  const activeContracts = selectedExpiration === "ALL" ? parsed.filter((c) => c.dte <= 60) : parsed.filter((c) => c.exp === selectedExpiration);
  const strikeMap = /* @__PURE__ */ new Map();
  let totalCallGexM = 0, totalPutGexM = 0, totalCallVol = 0, totalPutVol = 0, totalCallOi = 0, totalPutOi = 0, callPremiumUsd = 0, putPremiumUsd = 0;
  for (const c of activeContracts) {
    const bucket = strikeMap.get(c.strike) ?? {
      callGex: 0,
      putGex: 0,
      callOi: 0,
      putOi: 0,
      callVol: 0,
      putVol: 0,
      callIvSum: 0,
      callIvN: 0,
      putIvSum: 0,
      putIvN: 0
    };
    if (c.type === "CALL") {
      bucket.callGex += c.gexM;
      bucket.callOi += c.oi;
      bucket.callVol += c.vol;
      if (c.iv > 0 && c.iv < 5) {
        bucket.callIvSum += c.iv;
        bucket.callIvN++;
      }
      totalCallGexM += c.gexM;
      totalCallVol += c.vol;
      totalCallOi += c.oi;
      callPremiumUsd += c.vol * c.last * 100;
    } else {
      bucket.putGex += c.gexM;
      bucket.putOi += c.oi;
      bucket.putVol += c.vol;
      if (c.iv > 0 && c.iv < 5) {
        bucket.putIvSum += c.iv;
        bucket.putIvN++;
      }
      totalPutGexM += c.gexM;
      totalPutVol += c.vol;
      totalPutOi += c.oi;
      putPremiumUsd += c.vol * c.last * 100;
    }
    strikeMap.set(c.strike, bucket);
  }
  const pctBand = normalizedSym === "_SPX" || normalizedSym === "_NDX" ? 0.08 : 0.12;
  const allStrikesSorted = Array.from(strikeMap.entries()).sort((a, b) => a[0] - b[0]);
  let runningCumGex = 0;
  const strikes = allStrikesSorted.filter(([strike]) => Math.abs(strike - spotPrice) / spotPrice <= pctBand).map(([strike, b]) => {
    const netGex = b.callGex + b.putGex;
    runningCumGex += netGex;
    return {
      strike,
      callGex: Number(b.callGex.toFixed(2)),
      putGex: Number(b.putGex.toFixed(2)),
      netGex: Number(netGex.toFixed(2)),
      cumGex: Number(runningCumGex.toFixed(2)),
      callOi: b.callOi,
      putOi: b.putOi,
      callVol: b.callVol,
      putVol: b.putVol,
      avgCallIv: b.callIvN > 0 ? Number((b.callIvSum / b.callIvN * 100).toFixed(1)) : null,
      avgPutIv: b.putIvN > 0 ? Number((b.putIvSum / b.putIvN * 100).toFixed(1)) : null
    };
  });
  let callWall = null;
  let maxCallGex = -Infinity;
  let putWall = null;
  let minPutGex = Infinity;
  for (const s of strikes) {
    if (s.callGex > maxCallGex) {
      maxCallGex = s.callGex;
      callWall = s.strike;
    }
    if (s.putGex < minPutGex) {
      minPutGex = s.putGex;
      putWall = s.strike;
    }
  }
  let gammaFlip = null;
  let cumGex = 0;
  let prevCum = 0;
  let prevStrike = 0;
  let bestFlipDist = Infinity;
  for (const s of strikes) {
    prevCum = cumGex;
    cumGex += s.netGex;
    if (prevStrike > 0 && (prevCum < 0 && cumGex >= 0 || prevCum > 0 && cumGex <= 0)) {
      const dist = Math.abs(s.strike - spotPrice);
      if (dist < bestFlipDist) {
        bestFlipDist = dist;
        const frac = Math.abs(prevCum) / (Math.abs(prevCum) + Math.abs(cumGex) || 1);
        gammaFlip = Number((prevStrike + (s.strike - prevStrike) * frac).toFixed(2));
      }
    }
    prevStrike = s.strike;
  }
  const matrixExps = availableExpirations.slice(0, 8);
  const strikeTotalsForMatrix = /* @__PURE__ */ new Map();
  const cellMap = /* @__PURE__ */ new Map();
  for (const c of parsed) {
    if (!matrixExps.includes(c.exp)) continue;
    if (Math.abs(c.strike - spotPrice) / spotPrice > (normalizedSym === "_SPX" || normalizedSym === "_NDX" ? 0.05 : 0.08)) {
      continue;
    }
    strikeTotalsForMatrix.set(c.strike, (strikeTotalsForMatrix.get(c.strike) ?? 0) + Math.abs(c.gexM));
    const key = `${c.strike}|${c.exp}`;
    const existing = cellMap.get(key) ?? { netGex: 0, callGex: 0, putGex: 0, callOi: 0, putOi: 0 };
    if (c.type === "CALL") {
      existing.callGex += c.gexM;
      existing.callOi += c.oi;
    } else {
      existing.putGex += c.gexM;
      existing.putOi += c.oi;
    }
    existing.netGex += c.gexM;
    cellMap.set(key, existing);
  }
  const matrixStrikeList = Array.from(strikeTotalsForMatrix.entries()).sort((a, b) => Math.abs(a[0] - spotPrice) - Math.abs(b[0] - spotPrice)).slice(0, 26).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([strike]) => strike).sort((a, b) => b - a);
  let maxAbsCellGex = 1;
  const matrixRows = matrixStrikeList.map((strike) => {
    const cells = {};
    let totalNetGex = 0;
    for (const exp of matrixExps) {
      const cell = cellMap.get(`${strike}|${exp}`);
      if (cell) {
        const rounded = {
          netGex: Number(cell.netGex.toFixed(1)),
          callGex: Number(cell.callGex.toFixed(1)),
          putGex: Number(cell.putGex.toFixed(1)),
          callOi: cell.callOi,
          putOi: cell.putOi
        };
        cells[exp] = rounded;
        totalNetGex += rounded.netGex;
        if (Math.abs(rounded.netGex) > maxAbsCellGex) {
          maxAbsCellGex = Math.abs(rounded.netGex);
        }
      }
    }
    return {
      strike,
      distancePct: Number(((strike - spotPrice) / spotPrice * 100).toFixed(2)),
      totalNetGex: Number(totalNetGex.toFixed(1)),
      cells
    };
  });
  const gexMatrix = {
    expirations: matrixExps.map((exp) => {
      const match = expirations.find((e) => e.expiration === exp);
      return {
        expiration: exp,
        dte: match?.dte ?? calcDte(exp),
        netGex: match?.netGex ?? 0
      };
    }),
    rows: matrixRows,
    maxAbsCellGex: Number(maxAbsCellGex.toFixed(1))
  };
  const hedgingLevels = [];
  const addedStrikes = /* @__PURE__ */ new Set();
  const makeLevel = (strike, role, netGex, callGex, putGex, polarity, hedgingBehavior) => {
    const key = `${role}-${strike}`;
    if (addedStrikes.has(key)) return;
    addedStrikes.add(key);
    hedgingLevels.push({
      strike,
      role,
      netGex: Number(netGex.toFixed(1)),
      callGex: Number(callGex.toFixed(1)),
      putGex: Number(putGex.toFixed(1)),
      distanceUsd: Number((strike - spotPrice).toFixed(2)),
      distancePct: Number(((strike - spotPrice) / spotPrice * 100).toFixed(2)),
      hedgingBehavior,
      polarity
    });
  };
  if (callWall !== null) {
    const cw = strikes.find((s) => s.strike === callWall);
    if (cw) {
      makeLevel(
        cw.strike,
        "Call Wall",
        cw.netGex,
        cw.callGex,
        cw.putGex,
        "positive",
        "Los dealers venden futuros/spot al subir hacia este strike para cubrir calls: suele frenar impulsos alcistas."
      );
    }
  }
  if (gammaFlip !== null) {
    makeLevel(
      gammaFlip,
      "Gamma Flip",
      0,
      0,
      0,
      "flip",
      "Frontera cr\xEDtica: por encima los creadores amortiguan rango (compran ca\xEDdas); por debajo cubren a favor de la tendencia."
    );
  }
  if (putWall !== null) {
    const pw = strikes.find((s) => s.strike === putWall);
    if (pw) {
      makeLevel(
        pw.strike,
        "Put Wall",
        pw.netGex,
        pw.callGex,
        pw.putGex,
        "negative",
        "Fuerte soporte estructural mientras se mantenga; perderlo obliga a ventas aceleradas de cobertura delta."
      );
    }
  }
  const topPos = [...strikes].filter((s) => s.netGex > 0 && s.strike !== callWall).sort((a, b) => b.netGex - a.netGex).slice(0, 2);
  for (const s of topPos) {
    makeLevel(
      s.strike,
      "Im\xE1n Gamma +",
      s.netGex,
      s.callGex,
      s.putGex,
      "positive",
      "Concentraci\xF3n secundaria de gamma larga: tiende a comprimir volatilidad intrad\xEDa y atraer el cierre."
    );
  }
  const topNeg = [...strikes].filter((s) => s.netGex < 0 && s.strike !== putWall).sort((a, b) => a.netGex - b.netGex).slice(0, 2);
  for (const s of topNeg) {
    makeLevel(
      s.strike,
      "Acelerador Gamma \u2212",
      s.netGex,
      s.callGex,
      s.putGex,
      "negative",
      "Zona de cobertura pro-c\xEDclica: si el spot atraviesa este nivel los dealers amplifican el desplazamiento."
    );
  }
  hedgingLevels.sort((a, b) => b.strike - a.strike);
  let maxPain = null;
  let minPainValue = Infinity;
  for (const cand of strikes) {
    let totalPain = 0;
    for (const s of strikes) {
      if (cand.strike > s.strike) {
        totalPain += (cand.strike - s.strike) * s.callOi * 100;
      } else if (cand.strike < s.strike) {
        totalPain += (s.strike - cand.strike) * s.putOi * 100;
      }
    }
    if (totalPain < minPainValue && totalPain > 0) {
      minPainValue = totalPain;
      maxPain = cand.strike;
    }
  }
  const unusualContracts = activeContracts.filter((c) => c.vol >= 200 && c.last >= 0.05).map((c) => {
    const volOiRatio = c.oi > 0 ? c.vol / c.oi : c.vol > 0 ? 10 : 0;
    return {
      contractSymbol: c.occ,
      type: c.type,
      strike: c.strike,
      expiration: c.exp,
      dte: c.dte,
      volume: c.vol,
      openInterest: c.oi,
      volOiRatio: Number(volOiRatio.toFixed(2)),
      lastPrice: Number(c.last.toFixed(2)),
      bid: Number(c.bid.toFixed(2)),
      ask: Number(c.ask.toFixed(2)),
      iv: Number((c.iv * 100).toFixed(1)),
      delta: Number(c.delta.toFixed(3)),
      gamma: Number(c.gamma.toFixed(4)),
      premiumUsd: Math.round(c.vol * c.last * 100),
      moneynessPct: Number(((c.strike - spotPrice) / spotPrice * 100).toFixed(2))
    };
  }).sort((a, b) => b.premiumUsd - a.premiumUsd).slice(0, 35);
  const netGexTotalM = totalCallGexM + totalPutGexM;
  const regime = netGexTotalM > 50 ? "Gamma Positiva" : netGexTotalM < -50 ? "Gamma Negativa" : "Neutral";
  const snapshot = {
    symbol: rawSym,
    resolvedSymbol: normalizedSym,
    spotPrice: Number(spotPrice.toFixed(2)),
    previousClose: Number(previousClose.toFixed(2)),
    changePercent: Number(changePercent.toFixed(2)),
    iv30: typeof d?.iv30 === "number" ? Number(d.iv30.toFixed(2)) : null,
    selectedExpiration,
    availableExpirations,
    updatedAt: Date.now(),
    source: "CBOE Delayed Quotes",
    summary: {
      netGexTotalM: Number(netGexTotalM.toFixed(1)),
      totalCallGexM: Number(totalCallGexM.toFixed(1)),
      totalPutGexM: Number(totalPutGexM.toFixed(1)),
      gammaFlip,
      callWall,
      putWall,
      maxPain,
      totalCallVol,
      totalPutVol,
      totalCallOi,
      totalPutOi,
      pcVolRatio: totalCallVol > 0 ? Number((totalPutVol / totalCallVol).toFixed(2)) : 0,
      pcOiRatio: totalCallOi > 0 ? Number((totalPutOi / totalCallOi).toFixed(2)) : 0,
      callPremiumM: Number((callPremiumUsd / 1e6).toFixed(2)),
      putPremiumM: Number((putPremiumUsd / 1e6).toFixed(2)),
      regime
    },
    strikes,
    expirations,
    gexMatrix,
    hedgingLevels,
    unusualContracts
  };
  res.json(snapshot);
});
function stripHtml(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 260);
}
function safeHttpUrl(raw) {
  if (typeof raw !== "string") return "#";
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
  } catch {
    return "#";
  }
  return "#";
}
var xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false
});
function oppositeDir(d) {
  if (d === "up") return "down";
  if (d === "down") return "up";
  return "mixed";
}
function buildAssetReaction(asset, bias, ctx) {
  const hawkishOrTight = bias === "Presi\xF3n tasas" || bias === "Alcista USD / Tipos";
  const riskOn = bias === "Alcista riesgo";
  const riskOff = bias === "Bajista riesgo";
  const mk = (direction, whatHappens) => ({
    asset,
    direction,
    ifOpposite: oppositeDir(direction),
    whatHappens
  });
  switch (asset) {
    case "DXY":
      if (hawkishOrTight) return mk("up", "Se fortalece el d\xF3lar al subir tipos reales en EE. UU.; si se modera el tono, cae.");
      if (riskOn) return mk("down", "Pierde fuerza al mejorar el apetito por riesgo y descontarse m\xE1s liquidez global.");
      if (riskOff) return mk("up", "Act\xFAa como refugio de liquidez global; si cede el estr\xE9s, devuelve la subida.");
      return mk("mixed", "Reacciona al diferencial de tipos frente a EUR/JPY; sube con datos duros en EE. UU.");
    case "US10Y":
      if (hawkishOrTight) return mk("up", "Sube el rendimiento exigido por el mercado; presiona valoraciones de bolsa growth.");
      if (riskOn) return mk("down", "Cede rentabilidad al descontarse recortes de tipos o menor presi\xF3n inflacionaria.");
      if (riskOff) return mk("down", "Baja el rendimiento por compras defensivas de deuda p\xFAblica estadounidense.");
      return mk("mixed", "Oscila entre expectativas de inflaci\xF3n y demanda de refugio en deuda.");
    case "TLT":
      if (hawkishOrTight) return mk("down", "Cae el precio del bono largo porque suben las rentabilidades (relaci\xF3n inversa).");
      if (riskOn) return mk("up", "Sube si la liquidez viene acompa\xF1ada de menores expectativas de tipos largos.");
      if (riskOff) return mk("up", "Sube por rotaci\xF3n de dinero hacia bonos del Tesoro como refugio seguro.");
      return mk("mixed", "Sensible a la duraci\xF3n: sube si caen las yields y baja si repunta la inflaci\xF3n.");
    case "SPY":
      if (hawkishOrTight) return mk("down", "Presi\xF3n en m\xFAltiplos del S&P 500 por coste de capital m\xE1s alto y d\xF3lar fuerte.");
      if (riskOn) return mk("up", "Favorece subidas en bolsa por mejores condiciones financieras y m\xE1s liquidez.");
      if (riskOff) return mk("down", "Ventas por reducci\xF3n de riesgo y temor a desaceleraci\xF3n de beneficios.");
      return mk("mixed", "Depende de si el mercado prioriza crecimiento econ\xF3mico o presi\xF3n en tipos.");
    case "QQQ":
      if (hawkishOrTight) return mk("down", "Tecnolog\xEDa es muy sensible a tipos altos: se comprimen los m\xFAltiplos de crecimiento.");
      if (riskOn) return mk("up", "Lidera rebotes cuando bajan los tipos reales y aumenta la liquidez.");
      if (riskOff) return mk("down", "Sufre ventas en episodios de aversi\xF3n al riesgo y aumento de volatilidad.");
      return mk("mixed", "Sigue de cerca la direcci\xF3n del US10Y: alivio en bonos suele impulsarlo.");
    case "Oro":
      if (hawkishOrTight) return mk("down", "Tipos reales m\xE1s altos y d\xF3lar fuerte suelen frenarlo a corto plazo.");
      if (riskOn) return mk("up", "Se beneficia de m\xE1s liquidez y un d\xF3lar m\xE1s d\xE9bil.");
      if (riskOff || ctx.hasGeo) return mk("up", "Demanda fuerte como activo refugio ante riesgo geopol\xEDtico o recesi\xF3n.");
      return mk("mixed", "Sube si cae el d\xF3lar o escala el miedo; cede si repuntan los tipos reales.");
    case "VIX":
      if (riskOff || ctx.hasGeo) return mk("up", "Sube la volatilidad impl\xEDcita porque aumenta la demanda de puts de cobertura.");
      if (riskOn) return mk("down", "Cae la volatilidad al relajarse la presi\xF3n y reducirse la demanda de seguros.");
      if (hawkishOrTight) return mk("up", "Repunta si la tensi\xF3n en bonos obliga a cubrir carteras de renta variable.");
      return mk("mixed", "Vigilar si cruza al alza niveles clave: confirma presi\xF3n sobre la bolsa.");
    case "EUR/USD":
      if (ctx.hasEcb && hawkishOrTight) return mk("up", "Se aprecia el euro si el BCE suena m\xE1s duro que la Fed o frena recortes.");
      if (ctx.hasEcb && riskOn) return mk("down", "Cede el euro si el BCE se\xF1ala recortes m\xE1s r\xE1pidos o tono m\xE1s flexible.");
      if (hawkishOrTight || riskOff) return mk("down", "Sufre ante un d\xF3lar fuerte o tensi\xF3n financiera global.");
      if (riskOn) return mk("up", "Sube cuando cede el d\xF3lar y mejora el ciclo econ\xF3mico europeo.");
      return mk("mixed", "Mide el pulso directo entre pol\xEDtica del BCE y pol\xEDtica de la Reserva Federal.");
    case "DAX":
    case "Euro Stoxx 50":
      if (hawkishOrTight) return mk("down", "Tipos altos y menor liquidez frenan a la industria y exportadoras europeas.");
      if (riskOn) return mk("up", "Impulsa sectores c\xEDclicos europeos, banca e industriales.");
      if (riskOff) return mk("down", "Presi\xF3n vendedora en c\xEDclicos europeos ante riesgo de frenazo.");
      return mk("mixed", "Muy ligado al euro, energ\xEDa y evoluci\xF3n de los rendimientos del Bund.");
    case "Bund 10A":
      if (hawkishOrTight) return mk("up", "Sube la rentabilidad del bono alem\xE1n por expectativas de tipos altos en la Eurozona.");
      if (riskOff || riskOn) return mk("down", "Baja la rentabilidad por compras defensivas o expectativa de recortes del BCE.");
      return mk("mixed", "Referencia de tipos en Europa; cuando su TIR sube, suele caer el precio del bono.");
    case "USD/JPY":
      if (ctx.hasBoj && hawkishOrTight) return mk("down", "El yen se fortalece (baja el par) si el BoJ endurece tipos o reduce compras.");
      if (riskOff) return mk("down", "El yen sube como divisa refugio al deshacerse posiciones de carry trade.");
      if (hawkishOrTight) return mk("up", "Sube el par si se ampl\xEDa el diferencial de tipos a favor de EE. UU.");
      return mk("mixed", "Crucial para vigilar el cierre de carry trade y la liquidez global en d\xF3lares.");
    case "Nikkei 225":
      if (riskOff || ctx.hasBoj && hawkishOrTight) {
        return mk("down", "Un yen m\xE1s fuerte perjudica a exportadoras japonesas y frena al Nikkei.");
      }
      if (riskOn) return mk("up", "Favorece a exportadoras y tecnol\xF3gicas japonesas con volatilidad baja.");
      return mk("mixed", "Se mueve de forma inversa al yen y en l\xEDnea con el Nasdaq.");
    case "JGB 10A":
      if (hawkishOrTight) return mk("up", "Sube la TIR japonesa si el BoJ permite normalizar tipos.");
      if (riskOff) return mk("down", "Baja la TIR por demanda de refugio dom\xE9stico.");
      return mk("mixed", "Term\xF3metro de si el Banco de Jap\xF3n contin\xFAa retirando est\xEDmulos.");
    case "GBP/USD":
      if (ctx.hasBoe && hawkishOrTight) return mk("up", "La libra sube si el BoE mantiene tipos restrictivos por inflaci\xF3n persistente.");
      if (riskOn) return mk("up", "Apoya a la libra frente al d\xF3lar por mejor apetito de riesgo.");
      if (riskOff || hawkishOrTight) return mk("down", "Cede la libra frente al d\xF3lar en entornos de tensi\xF3n o tipos altos en EE. UU.");
      return mk("mixed", "Sigue la diferencia de expectativas entre BoE y Fed.");
    case "FTSE 100":
      if (ctx.hasOil && !riskOff) return mk("up", "Alto peso de energ\xEDa y materias primas suele sostener al \xEDndice.");
      if (riskOff) return mk("down", "Presi\xF3n en banca y c\xEDclicos pese al car\xE1cter defensivo relativo.");
      return mk("mixed", "Una libra m\xE1s d\xE9bil suele amortiguar ca\xEDdas de multinacionales brit\xE1nicas.");
    case "Gilt 10A":
      if (hawkishOrTight) return mk("up", "Sube el rendimiento del bono brit\xE1nico ante presi\xF3n fiscal o de inflaci\xF3n.");
      return mk("down", "Cede rentabilidad si el mercado anticipa recortes del Banco de Inglaterra.");
    case "USD/CHF":
    case "EUR/CHF":
      if (riskOff) return mk("down", "El franco suizo se aprecia como refugio cl\xE1sico y hace bajar el par.");
      if (ctx.hasSnb && hawkishOrTight) return mk("down", "Un SNB menos flexible fortalece al franco suizo.");
      if (riskOn) return mk("up", "Flujos salen del franco refugio hacia activos de mayor rendimiento.");
      return mk("mixed", "Sensible al estr\xE9s europeo y a intervenciones del SNB.");
    case "SMI":
      if (riskOff) return mk("down", "Sufre menos que otros \xEDndices por peso defensivo, pero baja con estr\xE9s amplio.");
      if (riskOn) return mk("up", "Acompa\xF1a el avance global aunque suele quedar algo atr\xE1s de tecnol\xF3gicas.");
      return mk("mixed", "Influido por el tipo de cambio del franco y farmac\xE9uticas.");
    case "USD/CAD":
      if (ctx.hasBoc && hawkishOrTight) return mk("down", "El d\xF3lar canadiense se fortalece si el BoC se mantiene firme.");
      if (ctx.hasOil && !riskOff) return mk("down", "Petr\xF3leo al alza apoya a Canad\xE1 (CAD fuerte, baja USD/CAD).");
      if (riskOff || hawkishOrTight) return mk("up", "El USD se impone al CAD si cae el crudo o sube la aversi\xF3n al riesgo.");
      return mk("mixed", "Atento a la combinaci\xF3n de petr\xF3leo WTI y diferencial Fed\u2013BoC.");
    case "TSX":
      if (ctx.hasOil && !riskOff) return mk("up", "Fuerte peso en energ\xEDa y materiales impulsa al \xEDndice canadiense.");
      if (riskOff) return mk("down", "Cae por presi\xF3n en banca y materias primas.");
      return mk("mixed", "Ligado al precio del crudo, oro y bancos canadienses.");
    case "AUD/USD":
      if (ctx.hasChina && riskOn) return mk("up", "Est\xEDmulos en China impulsan exportaciones australianas y al AUD.");
      if (ctx.hasRba && hawkishOrTight) return mk("up", "Un RBA duro sostiene al d\xF3lar australiano.");
      if (riskOff) return mk("down", "Divisa proc\xEDclica: suele caer cuando empeora el sentimiento global.");
      return mk("mixed", "Proxy l\xEDquido de ciclo chino y materias primas industriales.");
    case "ASX 200":
      if (riskOn || ctx.hasChina) return mk("up", "Favorece a mineras y bancos australianos.");
      if (riskOff) return mk("down", "Cae por exposici\xF3n a materias primas y riesgo asi\xE1tico.");
      return mk("mixed", "Depende del pulso del mineral de hierro, cobre y bancos locales.");
    case "NZD/USD":
      if (ctx.hasRbnz && hawkishOrTight) return mk("up", "Un RBNZ restrictivo sostiene al d\xF3lar neozeland\xE9s.");
      if (riskOff) return mk("down", "Cae en aversiones al riesgo por su perfil de beta alta.");
      if (riskOn) return mk("up", "Sube cuando entra apetito por divisas c\xEDclicas y carry.");
      return mk("mixed", "Sensible a China, l\xE1cteos y expectativas de tipos del RBNZ.");
    case "NZ50":
      if (hawkishOrTight) return mk("down", "Tipos altos encarecen financiaci\xF3n y presionan al \xEDndice neozeland\xE9s.");
      return mk("up", "Alivio en tipos impulsa valores de dividendo y mercado local.");
    case "USD/CNY":
      if (ctx.hasChina && riskOn) return mk("down", "M\xE1s confianza y est\xEDmulo en China tienden a apoyar al yuan (baja USD/CNY).");
      if (hawkishOrTight || riskOff) return mk("up", "Presi\xF3n de salida de capitales debilita al yuan frente al d\xF3lar.");
      return mk("mixed", "Vigilado de cerca por la fijaci\xF3n diaria del PBoC.");
    case "Cobre":
      if (riskOn || ctx.hasChina && !riskOff) return mk("up", "Sube si mejora la expectativa industrial global o hay est\xEDmulo en China.");
      if (riskOff) return mk("down", "Retrocede por temor a menor actividad manufacturera.");
      return mk("mixed", "Bar\xF3metro r\xE1pido de crecimiento global y ciclo industrial.");
    case "FXI/Shangh\xE1i":
      if (ctx.hasChina && riskOn) return mk("up", "Est\xEDmulos fiscales o monetarios revalorizan bolsa china.");
      if (riskOff || ctx.hasGeo) return mk("down", "Aranceles o tensi\xF3n geopol\xEDtica frenan entradas en acciones chinas.");
      return mk("mixed", "Responde sobre todo a se\xF1ales concretas de liquidez del PBoC.");
    case "WTI":
    case "WTI (CL=F)":
      if (ctx.hasGeo) return mk("up", "Riesgo de interrupci\xF3n de suministro eleva la prima geopol\xEDtica del crudo.");
      if (riskOn) return mk("up", "Mejor expectativa de demanda global sostiene el precio del barril.");
      if (riskOff) return mk("down", "Temor a recesi\xF3n reduce la demanda esperada de energ\xEDa.");
      return mk("mixed", "A su vez, subidas bruscas del crudo reavivan el miedo inflacionario.");
    case "XLE":
      if (ctx.hasOil && !riskOff) return mk("up", "Petroleras y refiner\xEDas capturan mayores m\xE1rgenes con el crudo al alza.");
      if (riskOff) return mk("down", "Sufre ventas si el mercado descuenta menor demanda energ\xE9tica.");
      return mk("mixed", "Cobertura parcial cuando la inflaci\xF3n energ\xE9tica presiona al Nasdaq.");
    case "BTC-USD":
    case "ETH-USD":
      if (riskOn) return mk("up", "Activos muy sensibles a liquidez global: aceleran con condiciones financieras holgadas.");
      if (riskOff || hawkishOrTight) return mk("down", "Sufren cuando se drena liquidez, sube el DXY o aumenta la volatilidad.");
      return mk("mixed", "Act\xFAa como term\xF3metro r\xE1pido de liquidez neta y apetito especulativo.");
    case "XLF":
    case "KRE":
      if (ctx.hasBank && riskOff) return mk("down", "Temor a cr\xE9dito o liquidez golpea directamente a bancos regionales y grandes.");
      if (riskOn) return mk("up", "Mejora del cr\xE9dito y curva normalizada favorecen m\xE1rgenes bancarios.");
      return mk("mixed", "Siguen la pendiente 10A\u22122A y la evoluci\xF3n de los diferenciales de cr\xE9dito.");
    case "HYG":
      if (riskOff || ctx.hasBank) return mk("down", "Se ampl\xEDan spreads de cr\xE9dito: los inversores exigen m\xE1s prima y cae el bono basura.");
      if (riskOn) return mk("up", "Se comprimen spreads y entra dinero en cr\xE9dito de mayor rendimiento.");
      return mk("mixed", "Alerta temprana muy fiable antes de movimientos fuertes en bolsa.");
    case "SOFR":
      if (ctx.hasBank || hawkishOrTight) return mk("up", "Tensiones en liquidez repo empujan arriba el coste de financiaci\xF3n nocturno.");
      return mk("mixed", "Debe mantenerse cerca de IORB; saltos bruscos delatan fricci\xF3n en reservas.");
    case "IWM":
      if (hawkishOrTight || riskOff) return mk("down", "Las peque\xF1as empresas dependen m\xE1s de cr\xE9dito caro y ciclo dom\xE9stico.");
      if (riskOn) return mk("up", "Se beneficia fuerte si bajan tipos y se reactiva la liquidez.");
      return mk("mixed", "Muy sensible al coste real de financiaci\xF3n y al cr\xE9dito HY.");
    default:
      if (riskOn) return mk("up", "Favorecido en un entorno de mayor liquidez y apetito por riesgo.");
      if (riskOff || hawkishOrTight) return mk("down", "Presionado si aumentan los tipos reales o cae el apetito por riesgo.");
      return mk("mixed", "Seguir reacci\xF3n conjunta de DXY y US10Y tras el titular.");
  }
}
function classifyNewsImpact(title, summary, sourceName) {
  const txt = `${title} ${summary} ${sourceName}`.toLowerCase();
  const assets = /* @__PURE__ */ new Set();
  const add = (...list) => list.forEach((a) => assets.add(a));
  const ctx = {
    hasFed: /federal reserve|\bfed\b|fomc|powell|reserva federal|treasury|tesoro/.test(txt),
    hasEcb: /\becb\b|\bbce\b|lagarde|eurozona|eurozone|bund|germany|alemania/.test(txt),
    hasBoj: /\bboj\b|japan|japón|japon|yen|ueda|nikkei|jgb/.test(txt),
    hasBoe: /\bboe\b|uk\b|britain|reino unido|bailey|gilt|sterling|libra/.test(txt),
    hasSnb: /\bsnb\b|switzerland|suiza|franc|franco|smi/.test(txt),
    hasBoc: /\bboc\b|canada|canadá|loonie|tsx/.test(txt),
    hasRba: /\brba\b|australia|aussie|asx/.test(txt),
    hasRbnz: /\brbnz\b|new zealand|nueva zelanda|kiwi/.test(txt),
    hasChina: /china|pboc|yuan|cny|cnh|shanghai|hang seng|beijing|estímulo/.test(txt),
    hasGeo: /tariff|arancel|trade war|sanction|geopolit|war|middle east|iran|israel|ukraine/.test(txt),
    hasOil: /oil|crude|petróleo|opec|energy|gas|brent|wti/.test(txt),
    hasCrypto: /bitcoin|crypto|cripto|btc|ethereum/.test(txt),
    hasBank: /bank|banco|credit|crédito|liquidity|liquidez|repo|sofr/.test(txt)
  };
  if (ctx.hasFed) add("DXY", "US10Y", "TLT", "SPY", "QQQ", "Oro");
  if (ctx.hasEcb) add("EUR/USD", "DAX", "Euro Stoxx 50", "Bund 10A");
  if (ctx.hasBoj) add("USD/JPY", "Nikkei 225", "JGB 10A", "Oro");
  if (ctx.hasBoe) add("GBP/USD", "FTSE 100", "Gilt 10A");
  if (ctx.hasSnb) add("USD/CHF", "EUR/CHF", "SMI");
  if (ctx.hasBoc) add("USD/CAD", "TSX", "WTI");
  if (ctx.hasRba) add("AUD/USD", "ASX 200", "Cobre");
  if (ctx.hasRbnz) add("NZD/USD", "NZ50");
  if (ctx.hasChina) add("USD/CNY", "AUD/USD", "Cobre", "FXI/Shangh\xE1i");
  if (ctx.hasGeo) add("Oro", "DXY", "WTI", "VIX", "SPY");
  if (ctx.hasOil) add("WTI (CL=F)", "XLE", "USD/CAD", "US10Y");
  if (ctx.hasCrypto) add("BTC-USD", "ETH-USD", "QQQ");
  if (ctx.hasBank) add("XLF", "KRE", "HYG", "SOFR", "SPY");
  let bias = "Mixto";
  let meaning = "Titular con potencial de mover expectativas de tipos, divisas y prima de riesgo seg\xFAn c\xF3mo lo interprete el mercado de bonos.";
  let upImpact = "Si endurece tipos o eleva riesgo: DXY/VIX \u2191 \xB7 TLT y QQQ \u2193";
  let downImpact = "Si relaja tipos o mejora liquidez: SPY/QQQ/Oro \u2191 \xB7 DXY \u2193";
  if (/inflation|ipc|\bcpi\b|pce|yield|bonos|rates|tipos|hawkish|hike|subida|tariff|arancel/.test(txt)) {
    bias = "Presi\xF3n tasas";
    meaning = "Impacta directamente el descuento de tipos de inter\xE9s, los bonos soberanos y el coste de financiaci\xF3n global.";
    upImpact = "Lectura m\xE1s caliente / hawkish: Yields \u2191 \xB7 Divisa local \u2191 \xB7 QQQ/TLT/Oro presi\xF3n bajista";
    downImpact = "Lectura m\xE1s fr\xEDa / alivio: Yields \u2193 \xB7 TLT, QQQ, SPY y Oro \u2191";
    if (assets.size === 0) add("US10Y", "TLT", "DXY", "QQQ", "Oro");
  } else if (/cut|recorte|dovish|stimulus|estímulo|easing|qe|liquidez|liquidity/.test(txt)) {
    bias = "Alcista riesgo";
    meaning = "Sugiere condiciones financieras m\xE1s holgadas o apoyo de liquidez, favorable para m\xFAltiplos de renta variable y activos reales.";
    upImpact = "Confirmaci\xF3n de recortes o est\xEDmulo: SPY/QQQ/BTC \u2191 \xB7 Oro \u2191 \xB7 Yields \u2193 \xB7 Divisa local \u2193";
    downImpact = "Retraso o decepci\xF3n: Yields \u2191 \xB7 DXY \u2191 \xB7 retroceso en bolsa y metales";
    if (assets.size === 0) add("SPY", "QQQ", "BTC-USD", "Oro", "TLT");
  } else if (/recession|recesión|slowdown|layoff|unemployment|paro|default|crisis|war|guerra|selloff/.test(txt)) {
    bias = "Bajista riesgo";
    meaning = "Eleva la demanda de activos refugio y cobertura de volatilidad; el mercado vigila si fuerza recortes de bancos centrales.";
    upImpact = "Si escala el estr\xE9s: VIX \u2191 \xB7 Oro/JPY/CHF/USD \u2191 \xB7 Bonos largos \u2191 \xB7 HYG/IWM/SPY \u2193";
    downImpact = "Si se modera el temor: VIX \u2193 \xB7 rebote en SPY, IWM y cr\xE9dito HYG";
    if (assets.size === 0) add("VIX", "Oro", "DXY", "HYG", "SPY");
  } else if (/dollar|dólar|dxy|treasury|tesoro|debt|deuda|deficit|déficit/.test(txt)) {
    bias = "Alcista USD / Tipos";
    meaning = "Afecta la liquidez global en d\xF3lares y la prima de plazo que exigen los inversores en la curva de deuda soberana.";
    upImpact = "USD o yields m\xE1s altos: EUR/USD, Oro y materias primas presionadas \xB7 QQQ sensible";
    downImpact = "USD y yields cediendo: alivio global para Oro, BTC, emergentes y bolsa";
    if (assets.size === 0) add("DXY", "US10Y", "Oro", "EUR/USD");
  }
  if (assets.size === 0) {
    add("SPY", "DXY", "US10Y", "Oro");
  }
  const affectedAssets = Array.from(assets).slice(0, 6);
  const assetReactions = affectedAssets.map((a) => buildAssetReaction(a, bias, ctx));
  return {
    affectedAssets,
    bias,
    meaning,
    upImpact,
    downImpact,
    assetReactions
  };
}
async function fetchRssItems(url, sourceName, category, maxItems = 10) {
  try {
    const resp = await fetchWithTimeout(url, { headers: { Accept: "application/rss+xml, application/xml, text/xml" } }, 8e3);
    if (!resp.ok) return [];
    const xml = await resp.text();
    const doc = xmlParser.parse(xml);
    const rawList = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
    const items = Array.isArray(rawList) ? rawList : [rawList];
    return items.slice(0, maxItems).map((item, idx) => {
      const obj = item;
      const title = stripHtml(typeof obj.title === "object" ? obj.title["#text"] : obj.title);
      let linkVal = obj.link;
      if (typeof linkVal === "object" && linkVal !== null) {
        linkVal = linkVal["@_href"] ?? "";
      }
      const link = safeHttpUrl(linkVal);
      const pubRaw = String(obj.pubDate ?? obj.updated ?? obj.published ?? "");
      const parsedTs = Date.parse(pubRaw);
      const timestamp = Number.isFinite(parsedTs) ? parsedTs : Date.now() - idx * 6e4;
      const summary = stripHtml(obj.description ?? obj.summary ?? "");
      return {
        id: `${sourceName}-${idx}-${timestamp}`,
        title,
        source: sourceName,
        category,
        link,
        pubDate: new Date(timestamp).toISOString(),
        timestamp,
        summary,
        impact: classifyNewsImpact(title, summary, sourceName)
      };
    }).filter((i) => i.title.length > 3);
  } catch {
    return [];
  }
}
app.get("/api/calendar", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "macro:calendar";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  try {
    const resp = await fetchWithTimeout(
      "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
      { headers: { Accept: "application/json" } },
      8e3
    );
    if (!resp.ok) throw new Error(`Calendar HTTP ${resp.status}`);
    const rows = await resp.json();
    const events = rows.filter((r) => r.title && r.date).map((r, i) => {
      const imp = String(r.impact ?? "Low");
      const impact = imp === "High" || imp === "Medium" || imp === "Holiday" ? imp : "Low";
      return {
        id: `${r.country ?? "GLB"}-${i}-${r.date}`,
        title: String(r.title).trim(),
        country: String(r.country ?? "").trim(),
        date: String(r.date).trim(),
        impact,
        forecast: String(r.forecast ?? "").trim(),
        previous: String(r.previous ?? "").trim(),
        actual: r.actual ? String(r.actual).trim() : void 0
      };
    }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const payload = { events, updatedAt: Date.now() };
    setCached(cacheKey, payload, 10 * 6e4);
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Error cargando calendario macro." });
  }
});
app.get("/api/news", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "macro:news";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const [fed, ecb, macroEn, macroEs, globalCB] = await Promise.all([
    fetchRssItems("https://www.federalreserve.gov/feeds/press_all.xml", "Reserva Federal", "Bancos Centrales", 8),
    fetchRssItems("https://www.ecb.europa.eu/rss/press.html", "BCE", "Bancos Centrales", 8),
    fetchRssItems(
      "https://news.google.com/rss/search?q=Treasury+yields+OR+Federal+Reserve+OR+inflation+OR+Powell+OR+tariffs&hl=en-US&gl=US&ceid=US:en",
      "Pulso Macro US",
      "Pol\xEDtica",
      12
    ),
    fetchRssItems(
      "https://news.google.com/rss/search?q=Reserva+Federal+OR+BCE+OR+inflaci%C3%B3n+OR+tipos+de+inter%C3%A9s+OR+bonos&hl=es&gl=ES&ceid=ES:es",
      "Mercados ES",
      "Macro",
      10
    ),
    fetchRssItems(
      "https://news.google.com/rss/search?q=Bank+of+Japan+OR+Bank+of+England+OR+SNB+OR+Bank+of+Canada+OR+RBA+OR+RBNZ+OR+PBOC&hl=en-US&gl=US&ceid=US:en",
      "Bancos G10/CN",
      "Bancos Centrales",
      10
    )
  ]);
  const seen = /* @__PURE__ */ new Set();
  const items = [...fed, ...ecb, ...globalCB, ...macroEs, ...macroEn].filter((i) => {
    const k = i.title.toLowerCase().slice(0, 48);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => b.timestamp - a.timestamp).slice(0, 44);
  const payload = { items, updatedAt: Date.now() };
  setCached(cacheKey, payload, 5 * 6e4);
  res.json(payload);
});
var DARKPOOL_UNIVERSE = [
  { symbol: "SPY", label: "S&P 500 ETF" },
  { symbol: "QQQ", label: "Nasdaq 100 ETF" },
  { symbol: "IWM", label: "Russell 2000 ETF" },
  { symbol: "DIA", label: "Dow Jones ETF" },
  { symbol: "TLT", label: "Tesoro +20A" },
  { symbol: "HYG", label: "High Yield Corp" },
  { symbol: "GLD", label: "Oro ETF" },
  { symbol: "NVDA", label: "Nvidia" },
  { symbol: "AAPL", label: "Apple" },
  { symbol: "MSFT", label: "Microsoft" },
  { symbol: "TSLA", label: "Tesla" },
  { symbol: "META", label: "Meta" },
  { symbol: "AMZN", label: "Amazon" },
  { symbol: "XLK", label: "Tecnolog\xEDa" },
  { symbol: "XLF", label: "Financiero" },
  { symbol: "XLE", label: "Energ\xEDa" },
  { symbol: "XLV", label: "Salud" }
];
var DARKPOOL_SET = new Set(DARKPOOL_UNIVERSE.map((d) => d.symbol));
function getRecentWeekdayStrings(count = 10) {
  const out = [];
  const d = /* @__PURE__ */ new Date();
  while (out.length < count) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const dd = String(d.getUTCDate()).padStart(2, "0");
      out.push(`${y}${m}${dd}`);
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}
async function fetchFinraDay(yyyymmdd) {
  const key = `finra:cnms:${yyyymmdd}`;
  const cached = getCached(key);
  if (cached) return cached;
  const url = `https://cdn.finra.org/equity/regsho/daily/CNMSshvol${yyyymmdd}.txt`;
  try {
    const resp = await fetchWithTimeout(url, { headers: { Accept: "text/plain" } }, 8e3, false);
    if (!resp.ok) return null;
    const text = await resp.text();
    const map = /* @__PURE__ */ new Map();
    const lines = text.split("\n");
    const fmtDate = `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split("|");
      if (parts.length < 5) continue;
      const sym = parts[1].trim().toUpperCase();
      if (!DARKPOOL_SET.has(sym)) continue;
      const shortVolume = Number(parts[2]);
      const shortExemptVolume = Number(parts[3]);
      const totalVolume = Number(parts[4]);
      if (!Number.isFinite(totalVolume) || totalVolume <= 0) continue;
      map.set(sym, { date: fmtDate, symbol: sym, shortVolume, shortExemptVolume, totalVolume });
    }
    if (map.size > 0) {
      setCached(key, map, 60 * 6e4);
      return map;
    }
    return null;
  } catch {
    return null;
  }
}
async function computeVolumeProfile(symbol) {
  try {
    const res = await fetchYahooChart(symbol, "1mo", "60m");
    const q = res?.indicators?.quote?.[0];
    const highs = q?.high ?? [];
    const lows = q?.low ?? [];
    const closes = q?.close ?? [];
    const vols = q?.volume ?? [];
    let minP = Infinity;
    let maxP = -Infinity;
    let totalVol = 0;
    const bars = [];
    for (let i = 0; i < closes.length; i++) {
      const c = closes[i];
      const v = vols[i];
      if (typeof c !== "number" || typeof v !== "number" || !Number.isFinite(c) || v <= 0) continue;
      const h = typeof highs[i] === "number" ? highs[i] : c;
      const l = typeof lows[i] === "number" ? lows[i] : c;
      const typical = (h + l + c) / 3;
      if (typical < minP) minP = typical;
      if (typical > maxP) maxP = typical;
      totalVol += v;
      bars.push({ typical, vol: v });
    }
    const spotPrice = typeof res?.meta?.regularMarketPrice === "number" ? Number(res.meta.regularMarketPrice.toFixed(2)) : closes.filter((x) => typeof x === "number").pop() ?? null;
    if (bars.length < 5 || totalVol <= 0 || !spotPrice || maxP <= minP) {
      return { spotPrice, pocPrice: null, keyVolumeNodes: [] };
    }
    const bins = 24;
    const step = (maxP - minP) / bins;
    const hist = new Array(bins).fill(0);
    for (const b of bars) {
      const idx = Math.min(bins - 1, Math.max(0, Math.floor((b.typical - minP) / step)));
      hist[idx] += b.vol;
    }
    const ranked = hist.map((vol, i) => ({
      price: Number((minP + (i + 0.5) * step).toFixed(2)),
      volumeSharePct: Number((vol / totalVol * 100).toFixed(1)),
      distancePct: Number(((minP + (i + 0.5) * step - spotPrice) / spotPrice * 100).toFixed(2))
    })).sort((a, b) => b.volumeSharePct - a.volumeSharePct).slice(0, 4);
    return {
      spotPrice,
      pocPrice: ranked[0]?.price ?? null,
      keyVolumeNodes: ranked
    };
  } catch {
    return { spotPrice: null, pocPrice: null, keyVolumeNodes: [] };
  }
}
app.get("/api/darkpool", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "darkpool:snapshot";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  try {
    const candidateDates = getRecentWeekdayStrings(10);
    const dayResults = await runWithConcurrency(candidateDates, 4, (d) => fetchFinraDay(d));
    const validDays = dayResults.filter((m) => m !== null && m.size > 0).slice(0, 5).reverse();
    if (validDays.length === 0) {
      res.status(502).json({ error: "FINRA RegSHO no devolvi\xF3 archivos recientes." });
      return;
    }
    const datesFetched = validDays.map((m) => Array.from(m.values())[0].date);
    const latestDate = datesFetched[datesFetched.length - 1];
    const profiles = await runWithConcurrency(
      DARKPOOL_UNIVERSE,
      6,
      (item) => computeVolumeProfile(item.symbol)
    );
    const tickers = DARKPOOL_UNIVERSE.map((item, idx) => {
      const history = [];
      for (const dayMap of validDays) {
        const rec = dayMap.get(item.symbol);
        if (rec) {
          history.push({
            date: rec.date,
            shortRatioPct: Number((rec.shortVolume / rec.totalVolume * 100).toFixed(2)),
            shortVolume: Math.round(rec.shortVolume),
            totalVolume: Math.round(rec.totalVolume)
          });
        }
      }
      const latestRec = validDays[validDays.length - 1].get(item.symbol);
      const latestHist = history[history.length - 1];
      const prevHist = history.length >= 2 ? history[history.length - 2] : null;
      const avg5d = history.length > 0 ? Number((history.reduce((acc, h) => acc + h.shortRatioPct, 0) / history.length).toFixed(2)) : 0;
      const prof = profiles[idx];
      return {
        symbol: item.symbol,
        label: item.label,
        date: latestHist?.date ?? latestDate,
        shortVolume: Math.round(latestRec?.shortVolume ?? 0),
        shortExemptVolume: Math.round(latestRec?.shortExemptVolume ?? 0),
        totalVolume: Math.round(latestRec?.totalVolume ?? 0),
        shortRatioPct: latestHist?.shortRatioPct ?? 0,
        prevShortRatioPct: prevHist?.shortRatioPct ?? null,
        shortRatioDeltaPct: latestHist && prevHist ? Number((latestHist.shortRatioPct - prevHist.shortRatioPct).toFixed(2)) : null,
        avg5dShortRatioPct: avg5d,
        history,
        pocPrice: prof.pocPrice,
        keyVolumeNodes: prof.keyVolumeNodes,
        spotPrice: prof.spotPrice
      };
    }).filter((t) => t.totalVolume > 0);
    const snapshot = {
      updatedAt: Date.now(),
      latestDate,
      datesFetched,
      source: "FINRA RegSHO (CNMS) + Perfil de Volumen 1M",
      tickers
    };
    setCached(cacheKey, snapshot, 10 * 6e4);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Error consultando FINRA Dark Pool." });
  }
});
var SECTOR_ETFS = [
  { symbol: "XLK", sector: "Tecnolog\xEDa", group: "C\xEDclico" },
  { symbol: "XLF", sector: "Financiero", group: "C\xEDclico" },
  { symbol: "XLI", sector: "Industrial", group: "C\xEDclico" },
  { symbol: "XLY", sector: "Consumo Discrecional", group: "C\xEDclico" },
  { symbol: "XLE", sector: "Energ\xEDa", group: "C\xEDclico" },
  { symbol: "XLV", sector: "Salud", group: "Defensivo" },
  { symbol: "XLP", sector: "Consumo B\xE1sico", group: "Defensivo" },
  { symbol: "XLU", sector: "Utilities", group: "Defensivo" }
];
async function fetchSectorOptionSummary(meta) {
  try {
    const url = `https://cdn.cboe.com/api/global/delayed_quotes/options/${meta.symbol}.json`;
    const resp = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: "application/json",
          Referer: "https://www.cboe.com/",
          Origin: "https://www.cboe.com"
        }
      },
      1e4
    );
    if (!resp.ok) return null;
    const payload = await resp.json();
    const d = payload.data;
    const spot = Number(d?.current_price ?? 0);
    if (spot <= 0 || !d?.options?.length) return null;
    let callPrem = 0, putPrem = 0, callVol = 0, putVol = 0, netGexM = 0;
    const callByStrike = /* @__PURE__ */ new Map();
    const putByStrike = /* @__PURE__ */ new Map();
    for (const row of d.options) {
      const info = parseOccSymbol(row.option);
      if (!info) continue;
      if (calcDte(info.exp) > 60) continue;
      const vol = Number(row.volume ?? 0);
      const oi = Number(row.open_interest ?? 0);
      const gamma = Number(row.gamma ?? 0);
      const bid = Number(row.bid ?? 0);
      const ask = Number(row.ask ?? 0);
      const last = Number(row.last_trade_price ?? 0) || (bid > 0 && ask > 0 ? (bid + ask) / 2 : 0);
      const prem = vol * last * 100;
      const gexM = (info.type === "CALL" ? 1 : -1) * oi * gamma * 100 * spot * spot * 0.01 / 1e6;
      netGexM += gexM;
      if (info.type === "CALL") {
        callPrem += prem;
        callVol += vol;
        callByStrike.set(info.strike, (callByStrike.get(info.strike) ?? 0) + gexM);
      } else {
        putPrem += prem;
        putVol += vol;
        putByStrike.set(info.strike, (putByStrike.get(info.strike) ?? 0) + gexM);
      }
    }
    const callWall = Array.from(callByStrike.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const putWall = Array.from(putByStrike.entries()).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
    const totalPrem = callPrem + putPrem;
    const netFlowM = (callPrem - putPrem) / 1e6;
    const skewPct = totalPrem > 0 ? (callPrem - putPrem) / totalPrem * 100 : 0;
    return {
      symbol: meta.symbol,
      sector: meta.sector,
      group: meta.group,
      spotPrice: Number(spot.toFixed(2)),
      changePercent: Number((d.price_change_percent ?? 0).toFixed(2)),
      iv30: typeof d.iv30 === "number" ? Number(d.iv30.toFixed(2)) : null,
      callPremiumM: Number((callPrem / 1e6).toFixed(2)),
      putPremiumM: Number((putPrem / 1e6).toFixed(2)),
      netFlowM: Number(netFlowM.toFixed(2)),
      flowSkewPct: Number(skewPct.toFixed(1)),
      pcVolRatio: callVol > 0 ? Number((putVol / callVol).toFixed(2)) : 0,
      netGexM: Number(netGexM.toFixed(1)),
      callWall,
      putWall
    };
  } catch {
    return null;
  }
}
app.get("/api/sector-flow", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "options:sector-flow";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const results = await runWithConcurrency(SECTOR_ETFS, 4, fetchSectorOptionSummary);
  const sectors = results.filter((r) => r !== null).sort((a, b) => b.flowSkewPct - a.flowSkewPct);
  const cyclicalNetFlowM = Number(
    sectors.filter((s) => s.group === "C\xEDclico").reduce((acc, s) => acc + s.netFlowM, 0).toFixed(2)
  );
  const defensiveNetFlowM = Number(
    sectors.filter((s) => s.group === "Defensivo").reduce((acc, s) => acc + s.netFlowM, 0).toFixed(2)
  );
  const diff = cyclicalNetFlowM - defensiveNetFlowM;
  const rotationBias = diff > 5 ? "Rotaci\xF3n a C\xEDclicos" : diff < -5 ? "Rotaci\xF3n a Defensivos" : "Equilibrado";
  const snapshot = {
    updatedAt: Date.now(),
    source: "CBOE Delayed Quotes (8 ETFs Sectoriales SPDR)",
    cyclicalNetFlowM,
    defensiveNetFlowM,
    rotationBias,
    sectors
  };
  if (sectors.length > 0) {
    setCached(cacheKey, snapshot, 3 * 6e4);
  }
  res.json(snapshot);
});
var RADAR_WB_COUNTRIES = "USA;EMU;DEU;CAN;CHN;JPN;CHE;NZL;AUS;GBR";
function clampScore(val, min, max, invert = false) {
  const norm = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
  return Math.round((invert ? 1 - norm : norm) * 100);
}
async function fetchWorldBankIndicator(indicator, minYear = 2020) {
  const key = `wb10:${indicator}:${minYear}`;
  const cached = getCached(key);
  if (cached) return cached;
  const out = /* @__PURE__ */ new Map();
  try {
    const url = `https://api.worldbank.org/v2/country/${RADAR_WB_COUNTRIES}/indicator/${encodeURIComponent(indicator)}?format=json&mrnev=1&per_page=100`;
    const resp = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, 1e4, false);
    if (!resp.ok) return out;
    const json = await resp.json();
    const rows = Array.isArray(json[1]) ? json[1] : [];
    for (const r of rows) {
      const yearNum = Number.parseInt(String(r.date ?? "0"), 10);
      if (r.countryiso3code && typeof r.value === "number" && Number.isFinite(r.value) && (!Number.isFinite(yearNum) || yearNum >= minYear)) {
        out.set(r.countryiso3code, { value: r.value, date: String(r.date ?? "") });
      }
    }
    if (out.size > 0) setCached(key, out, 60 * 6e4);
  } catch {
  }
  return out;
}
async function fetch6mReturn(symbol) {
  try {
    const res = await fetchYahooChart(symbol, "6mo", "1d");
    const closes = (res?.indicators?.quote?.[0]?.close ?? []).filter(
      (x) => typeof x === "number" && Number.isFinite(x) && x > 0
    );
    if (closes.length < 2) return null;
    const first = closes[0];
    const last = closes[closes.length - 1];
    return Number(((last - first) / first * 100).toFixed(2));
  } catch {
    return null;
  }
}
app.get("/api/radar", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "macro:global-radar:v2";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  const now = /* @__PURE__ */ new Date();
  const start2y = isoDaysAgo(now, 740);
  const safeFredLatest = async (id) => {
    try {
      const series = await fetchFredSeries(id, start2y);
      return getLatest(series);
    } catch {
      return null;
    }
  };
  const [
    gdpMap,
    cpiMap,
    uemMap,
    cabMap,
    fiscalMap,
    debtMap,
    expMap,
    consMap,
    savMap,
    m2Map
  ] = await Promise.all([
    fetchWorldBankIndicator("NY.GDP.MKTP.KD.ZG", 2021),
    fetchWorldBankIndicator("FP.CPI.TOTL.ZG", 2021),
    fetchWorldBankIndicator("SL.UEM.TOTL.ZS", 2021),
    fetchWorldBankIndicator("BN.CAB.XOKA.GD.ZS", 2021),
    fetchWorldBankIndicator("GC.NLD.TOTL.GD.ZS", 2020),
    fetchWorldBankIndicator("GC.DOD.TOTL.GD.ZS", 2020),
    fetchWorldBankIndicator("NE.EXP.GNFS.ZS", 2021),
    fetchWorldBankIndicator("NE.CON.PRVT.ZS", 2021),
    fetchWorldBankIndicator("NY.GNS.ICTR.ZS", 2021),
    fetchWorldBankIndicator("FM.LBL.BMNY.ZG", 2020)
  ]);
  const fredIds = [
    // Policy / Overnight (0..8)
    "EFFR",
    "ECBDFR",
    "IRSTCI01CAM156N",
    "IRSTCI01CNM156N",
    "IRSTCI01JPM156N",
    "IRSTCI01CHM156N",
    "IRSTCI01NZM156N",
    "IRSTCI01AUM156N",
    "IRSTCI01GBM156N",
    // 10Y Sovereign Yields (9..17)
    "DGS10",
    "IRLTLT01EZM156N",
    "IRLTLT01DEM156N",
    "IRLTLT01CAM156N",
    "IRLTLT01JPM156N",
    "IRLTLT01CHM156N",
    "IRLTLT01NZM156N",
    "IRLTLT01AUM156N",
    "IRLTLT01GBM156N",
    // 3M Interbank / T-Bill (18..27)
    "DGS3MO",
    "IR3TIB01EZM156N",
    "IR3TIB01DEM156N",
    "IR3TIB01CAM156N",
    "IR3TIB01CNM156N",
    "IR3TIB01JPM156N",
    "IR3TIB01CHM156N",
    "IR3TIB01NZM156N",
    "IR3TIB01AUM156N",
    "IR3TIB01GBM156N"
  ];
  const fredVals = await runWithConcurrency(fredIds, 6, safeFredLatest);
  const [
    effrP,
    ecbP,
    canRateP,
    chnRateP,
    jpnRateP,
    cheRateP,
    nzlRateP,
    ausRateP,
    gbrRateP,
    us10P,
    eu10P,
    de10P,
    ca10P,
    jp10P,
    ch10P,
    nz10P,
    au10P,
    gb10P,
    us3mP,
    eu3mP,
    de3mP,
    ca3mP,
    cn3mP,
    jp3mP,
    ch3mP,
    nz3mP,
    au3mP,
    gb3mP
  ] = fredVals;
  const [
    spx6m,
    eu6m,
    de6m,
    ca6m,
    cn6m,
    jp6m,
    ch6m,
    nz6m,
    au6m,
    gb6m,
    dxy6m,
    eur6m,
    cadUsd6m,
    cnyUsd6m,
    jpyUsd6m,
    chfUsd6m,
    nzd6m,
    aud6m,
    gbp6m
  ] = await Promise.all([
    fetch6mReturn("^GSPC"),
    fetch6mReturn("^STOXX50E"),
    fetch6mReturn("^GDAXI"),
    fetch6mReturn("^GSPTSE"),
    fetch6mReturn("000001.SS"),
    fetch6mReturn("^N225"),
    fetch6mReturn("^SSMI"),
    fetch6mReturn("^NZ50"),
    fetch6mReturn("^AXJO"),
    fetch6mReturn("^FTSE"),
    fetch6mReturn("DX-Y.NYB"),
    fetch6mReturn("EURUSD=X"),
    fetch6mReturn("CAD=X"),
    fetch6mReturn("CNY=X"),
    fetch6mReturn("USDJPY=X"),
    fetch6mReturn("CHF=X"),
    fetch6mReturn("NZDUSD=X"),
    fetch6mReturn("AUDUSD=X"),
    fetch6mReturn("GBPUSD=X")
  ]);
  const invertPct = (v) => v !== null ? Number((-v).toFixed(2)) : null;
  const pickFreshestRate = (primary, fallback) => {
    if (primary && fallback) {
      const py = Number.parseInt(primary.date.slice(0, 4), 10);
      const fy = Number.parseInt(fallback.date.slice(0, 4), 10);
      if (fy > py + 1) return fallback;
    }
    return primary ?? fallback;
  };
  const defs = [
    {
      code: "USA",
      name: "Estados Unidos",
      shortName: "EE. UU.",
      color: "#3B82F6",
      currency: "USD",
      centralBank: "Fed",
      equityIndex: "S&P 500",
      policyRate: effrP,
      rate3m: us3mP,
      yield10y: us10P,
      equity6m: spx6m,
      fx6m: dxy6m
    },
    {
      code: "EMU",
      name: "Zona Euro",
      shortName: "Zona Euro",
      color: "#10B981",
      currency: "EUR",
      centralBank: "BCE",
      equityIndex: "Euro Stoxx 50",
      policyRate: ecbP,
      rate3m: eu3mP,
      yield10y: eu10P,
      equity6m: eu6m,
      fx6m: eur6m
    },
    {
      code: "DEU",
      name: "Alemania",
      shortName: "Alemania",
      color: "#14B8A6",
      currency: "EUR",
      centralBank: "BCE",
      equityIndex: "DAX 40",
      policyRate: ecbP,
      rate3m: de3mP,
      yield10y: de10P,
      equity6m: de6m,
      fx6m: eur6m
    },
    {
      code: "CAN",
      name: "Canad\xE1",
      shortName: "Canad\xE1",
      color: "#F97316",
      currency: "CAD",
      centralBank: "BoC",
      equityIndex: "TSX Composite",
      policyRate: canRateP,
      rate3m: ca3mP,
      yield10y: ca10P,
      equity6m: ca6m,
      fx6m: invertPct(cadUsd6m)
    },
    {
      code: "CHN",
      name: "China",
      shortName: "China",
      color: "#EF4444",
      currency: "CNY",
      centralBank: "PBoC",
      equityIndex: "Shangh\xE1i Comp.",
      policyRate: pickFreshestRate(chnRateP, cn3mP),
      rate3m: cn3mP,
      yield10y: null,
      equity6m: cn6m,
      fx6m: invertPct(cnyUsd6m)
    },
    {
      code: "JPN",
      name: "Jap\xF3n",
      shortName: "Jap\xF3n",
      color: "#F59E0B",
      currency: "JPY",
      centralBank: "BoJ",
      equityIndex: "Nikkei 225",
      policyRate: jpnRateP,
      rate3m: jp3mP,
      yield10y: jp10P,
      equity6m: jp6m,
      fx6m: invertPct(jpyUsd6m)
    },
    {
      code: "CHE",
      name: "Suiza",
      shortName: "Suiza",
      color: "#EC4899",
      currency: "CHF",
      centralBank: "SNB",
      equityIndex: "SMI",
      policyRate: cheRateP,
      rate3m: ch3mP,
      yield10y: ch10P,
      equity6m: ch6m,
      fx6m: invertPct(chfUsd6m)
    },
    {
      code: "NZL",
      name: "Nueva Zelanda",
      shortName: "N. Zelanda",
      color: "#06B6D4",
      currency: "NZD",
      centralBank: "RBNZ",
      equityIndex: "NZX 50",
      policyRate: pickFreshestRate(nzlRateP, nz3mP),
      rate3m: nz3mP,
      yield10y: nz10P,
      equity6m: nz6m,
      fx6m: nzd6m
    },
    {
      code: "AUS",
      name: "Australia",
      shortName: "Australia",
      color: "#84CC16",
      currency: "AUD",
      centralBank: "RBA",
      equityIndex: "ASX 200",
      policyRate: ausRateP,
      rate3m: au3mP,
      yield10y: au10P,
      equity6m: au6m,
      fx6m: aud6m
    },
    {
      code: "GBR",
      name: "Reino Unido",
      shortName: "Reino Unido",
      color: "#8B5CF6",
      currency: "GBP",
      centralBank: "BoE",
      equityIndex: "FTSE 100",
      policyRate: gbrRateP,
      rate3m: gb3mP,
      yield10y: gb10P,
      equity6m: gb6m,
      fx6m: gbp6m
    }
  ];
  const economies = defs.map((def) => {
    const gdp = gdpMap.get(def.code);
    const cpi = cpiMap.get(def.code);
    const uem = uemMap.get(def.code);
    const cab = cabMap.get(def.code);
    const fisc = fiscalMap.get(def.code);
    const debt = debtMap.get(def.code);
    const exp = expMap.get(def.code);
    const cons = consMap.get(def.code);
    const sav = savMap.get(def.code);
    const m2 = m2Map.get(def.code);
    const policyVal = def.policyRate?.value ?? null;
    const r3mVal = def.rate3m?.value ?? null;
    const y10Val = def.yield10y?.value ?? null;
    const inflVal = cpi?.value ?? null;
    const realExPost = policyVal !== null && inflVal !== null ? Number((policyVal - inflVal).toFixed(2)) : null;
    const slope10y3m = y10Val !== null && r3mVal !== null ? Number((y10Val - r3mVal).toFixed(2)) : null;
    const crecimiento = gdp ? clampScore(gdp.value, -0.5, 5.5, false) : 50;
    const inflacion = inflVal !== null ? clampScore(Math.abs(inflVal - 2), 0, 3.5, true) : 50;
    const empleo = uem ? clampScore(uem.value, 2, 8.5, true) : 50;
    const exterior = cab ? clampScore(cab.value, -5, 6, false) : 50;
    const bolsa6m = def.equity6m !== null ? clampScore(def.equity6m, -15, 20, false) : 50;
    const liquidezM2 = m2 ? clampScore(m2.value, -1, 8, false) : 50;
    const restriccion = policyVal !== null ? clampScore(policyVal, -0.5, 5.5, false) : 50;
    const tipoReal = realExPost !== null ? clampScore(realExPost, -2.5, 3, false) : 50;
    const coste10a = y10Val !== null ? clampScore(y10Val, 0.3, 5.5, false) : 50;
    const margenRecorte = policyVal !== null ? clampScore(policyVal, -0.5, 5.5, false) : 50;
    const disciplinaFiscal = fisc ? clampScore(fisc.value, -7, 2, false) : 50;
    const divisa6m = def.fx6m !== null ? clampScore(def.fx6m, -10, 10, false) : 50;
    return {
      code: def.code,
      name: def.name,
      shortName: def.shortName,
      color: def.color,
      currency: def.currency,
      centralBank: def.centralBank,
      equityIndex: def.equityIndex,
      raw: {
        gdpGrowth: gdp ? Number(gdp.value.toFixed(2)) : null,
        gdpDate: gdp?.date ?? "",
        inflation: inflVal !== null ? Number(inflVal.toFixed(2)) : null,
        inflationDate: cpi?.date ?? "",
        unemployment: uem ? Number(uem.value.toFixed(2)) : null,
        unemploymentDate: uem?.date ?? "",
        currentAccountPctGdp: cab ? Number(cab.value.toFixed(2)) : null,
        currentAccountDate: cab?.date ?? "",
        fiscalBalancePctGdp: fisc ? Number(fisc.value.toFixed(2)) : null,
        fiscalDate: fisc?.date ?? "",
        debtPctGdp: debt ? Number(debt.value.toFixed(1)) : null,
        debtDate: debt?.date ?? "",
        exportsPctGdp: exp ? Number(exp.value.toFixed(1)) : null,
        exportsDate: exp?.date ?? "",
        consumptionPctGdp: cons ? Number(cons.value.toFixed(1)) : null,
        consumptionDate: cons?.date ?? "",
        savingsPctGdp: sav ? Number(sav.value.toFixed(1)) : null,
        savingsDate: sav?.date ?? "",
        moneySupplyGrowth: m2 ? Number(m2.value.toFixed(2)) : null,
        moneySupplyDate: m2?.date ?? "",
        policyRate: policyVal !== null ? Number(policyVal.toFixed(2)) : null,
        policyRateDate: def.policyRate?.date ?? "",
        rate3m: r3mVal !== null ? Number(r3mVal.toFixed(2)) : null,
        rate3mDate: def.rate3m?.date ?? "",
        yield10y: y10Val !== null ? Number(y10Val.toFixed(2)) : null,
        yield10yDate: def.yield10y?.date ?? "",
        slope10y3m,
        realRateExPost: realExPost,
        equityReturn6m: def.equity6m,
        fxReturn6m: def.fx6m
      },
      macroScores: {
        crecimiento,
        inflacion,
        empleo,
        exterior,
        bolsa6m,
        liquidezM2
      },
      policyScores: {
        restriccion,
        tipoReal,
        coste10a,
        margenRecorte,
        disciplinaFiscal,
        divisa6m
      }
    };
  });
  const snapshot = {
    updatedAt: Date.now(),
    sources: [
      "Banco Mundial (10 indicadores anuales, \u22652020)",
      "FRED (tipos oficiales, 3M, 10A y pendiente 10A\u22123M)",
      "Yahoo Finance (bolsa y FX 6M)"
    ],
    economies
  };
  setCached(cacheKey, snapshot, 20 * 6e4);
  res.json(snapshot);
});
var MONEY_FLOW_SECTORS = [
  {
    etf: "XLK",
    name: "Tecnolog\xEDa",
    group: "C\xEDclico",
    stocks: ["AAPL", "MSFT", "NVDA", "AVGO", "AMD", "INTC", "MU", "SMCI", "QCOM", "ADBE", "PLTR", "ORCL", "CRM", "TSM", "ASML", "AMAT", "LRCX", "NOW", "CRWD", "PANW"]
  },
  {
    etf: "XLC",
    name: "Comunicaci\xF3n",
    group: "C\xEDclico",
    stocks: ["GOOGL", "META", "NFLX", "DIS", "T", "VZ", "TMUS", "CMCSA"]
  },
  {
    etf: "XLY",
    name: "Consumo Discrecional",
    group: "C\xEDclico",
    stocks: ["AMZN", "TSLA", "SBUX", "HD", "NKE", "MCD", "UBER", "BABA", "BKNG", "ABNB", "GM", "LOW"]
  },
  {
    etf: "XLP",
    name: "Consumo B\xE1sico",
    group: "Defensivo",
    stocks: ["COST", "PEP", "WMT", "KO", "PG", "TGT", "PM", "MDLZ"]
  },
  {
    etf: "XLF",
    name: "Finanzas",
    group: "C\xEDclico",
    stocks: ["JPM", "BAC", "GS", "MS", "WFC", "C", "V", "COIN", "HOOD", "MSTR", "MA", "PYPL", "AXP", "SCHW"]
  },
  {
    etf: "XLV",
    name: "Salud",
    group: "Defensivo",
    stocks: ["LLY", "UNH", "JNJ", "PFE", "MRK", "ABBV", "AMGN", "GILD", "VRTX", "MRNA", "ISRG"]
  },
  {
    etf: "XLE",
    name: "Energ\xEDa",
    group: "Mixto",
    stocks: ["XOM", "CVX", "OXY", "SLB", "COP", "EOG", "MPC", "LNG"]
  },
  {
    etf: "XLI",
    name: "Industria y Defensa",
    group: "C\xEDclico",
    stocks: ["BA", "LMT", "RTX", "NOC", "CAT", "GE", "RKLB", "GD", "LHX", "HON", "DE", "UNP", "DAL", "UAL"]
  },
  {
    etf: "XLB",
    name: "Materiales y Oro",
    group: "C\xEDclico",
    stocks: ["NEM", "FCX", "B", "LIN", "AA", "NUE", "AEM"]
  },
  {
    etf: "XLU",
    name: "El\xE9ctricas y Energ\xEDa Nuclear",
    group: "Defensivo",
    stocks: ["NEE", "VST", "CEG", "SO", "DUK"]
  },
  {
    etf: "XLRE",
    name: "Inmobiliario (REITs)",
    group: "Defensivo",
    stocks: ["AMT", "PLD", "O"]
  }
];
function classifyQuadrant(rs20, rs5) {
  if (rs20 >= 0 && rs5 >= 0) return "Liderando";
  if (rs20 < 0 && rs5 >= 0) return "Mejorando";
  if (rs20 >= 0 && rs5 < 0) return "Debilitando";
  return "Rezagado";
}
async function fetchSymbolFlow(symbol) {
  try {
    const res = await fetchYahooChart(symbol, "1mo", "1d");
    const q = res?.indicators?.quote?.[0];
    if (!q) return null;
    const closesRaw = q.close ?? [];
    const highsRaw = q.high ?? [];
    const lowsRaw = q.low ?? [];
    const volsRaw = q.volume ?? [];
    const bars = [];
    for (let i = 0; i < closesRaw.length; i++) {
      const c = closesRaw[i];
      if (typeof c !== "number" || !Number.isFinite(c) || c <= 0) continue;
      const h = typeof highsRaw[i] === "number" && Number.isFinite(highsRaw[i]) ? highsRaw[i] : c;
      const l = typeof lowsRaw[i] === "number" && Number.isFinite(lowsRaw[i]) ? lowsRaw[i] : c;
      const v = typeof volsRaw[i] === "number" && Number.isFinite(volsRaw[i]) ? volsRaw[i] : 0;
      bars.push({ h, l, c, v });
    }
    if (bars.length < 3) return null;
    const last = bars[bars.length - 1];
    const prev1 = bars[bars.length - 2];
    const prev5 = bars[Math.max(0, bars.length - 6)];
    const first = bars[0];
    const chg1dPct = prev1.c > 0 ? (last.c - prev1.c) / prev1.c * 100 : 0;
    const chg5dPct = prev5.c > 0 ? (last.c - prev5.c) / prev5.c * 100 : 0;
    const chg20dPct = first.c > 0 ? (last.c - first.c) / first.c * 100 : 0;
    let mfvSum = 0;
    let volSum = 0;
    for (const b of bars.slice(-20)) {
      const range = b.h - b.l;
      const mfm = range > 0 ? (b.c - b.l - (b.h - b.c)) / range : 0;
      mfvSum += mfm * b.v;
      volSum += b.v;
    }
    const cmf20 = volSum > 0 ? Math.max(-1, Math.min(1, mfvSum / volSum)) : 0;
    const avgVol = bars.length > 1 ? bars.slice(0, -1).reduce((s, b) => s + b.v, 0) / (bars.length - 1) : last.v;
    const relVolume = avgVol > 0 ? last.v / avgVol : 1;
    const dollarVolumeM = last.c * last.v / 1e6;
    return {
      price: Number(last.c.toFixed(2)),
      chg1dPct: Number(chg1dPct.toFixed(2)),
      chg5dPct: Number(chg5dPct.toFixed(2)),
      chg20dPct: Number(chg20dPct.toFixed(2)),
      dollarVolumeM: Number(dollarVolumeM.toFixed(1)),
      relVolume: Number(relVolume.toFixed(2)),
      cmf20: Number(cmf20.toFixed(3)),
      sparkline: bars.slice(-10).map((b) => Number(b.c.toFixed(2)))
    };
  } catch {
    return null;
  }
}
app.get("/api/money-flow", async (req, res) => {
  const force = req.query.refresh === "1";
  const cacheKey = "market:money-flow:v1";
  if (!force) {
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }
  try {
    const allSymbols = /* @__PURE__ */ new Set(["SPY"]);
    for (const s of MONEY_FLOW_SECTORS) {
      allSymbols.add(s.etf);
      for (const st of s.stocks) allSymbols.add(st);
    }
    const symList = Array.from(allSymbols);
    const metricsList = await runWithConcurrency(symList, 14, fetchSymbolFlow);
    const bySym = /* @__PURE__ */ new Map();
    symList.forEach((sym, idx) => {
      const m = metricsList[idx];
      if (m) bySym.set(sym, m);
    });
    const spy = bySym.get("SPY");
    const spyChg1d = spy?.chg1dPct ?? 0;
    const spyChg5d = spy?.chg5dPct ?? 0;
    const spyChg20d = spy?.chg20dPct ?? 0;
    const allStocks = [];
    let totalDollarVolM = 0;
    const sectors = MONEY_FLOW_SECTORS.map((def) => {
      const etfM = bySym.get(def.etf);
      const stocks = [];
      let sumStockDollarVolM = 0;
      let up1d = 0;
      let up5d = 0;
      let up20d = 0;
      for (const ticker of def.stocks) {
        const m = bySym.get(ticker);
        if (!m) continue;
        const rs52 = Number((m.chg5dPct - spyChg5d).toFixed(2));
        const rs202 = Number((m.chg20dPct - spyChg20d).toFixed(2));
        const stObj = {
          symbol: ticker,
          sectorEtf: def.etf,
          sectorName: def.name,
          price: m.price,
          chg1dPct: m.chg1dPct,
          chg5dPct: m.chg5dPct,
          chg20dPct: m.chg20dPct,
          rsVsSpy5d: rs52,
          rsVsSpy20d: rs202,
          dollarVolumeM: m.dollarVolumeM,
          relVolume: m.relVolume,
          cmf20: m.cmf20,
          quadrant: classifyQuadrant(rs202, rs52),
          sparkline: m.sparkline
        };
        stocks.push(stObj);
        allStocks.push(stObj);
        sumStockDollarVolM += m.dollarVolumeM;
        if (m.chg1dPct >= 0) up1d++;
        if (m.chg5dPct >= 0) up5d++;
        if (m.chg20dPct >= 0) up20d++;
      }
      totalDollarVolM += sumStockDollarVolM + (etfM?.dollarVolumeM ?? 0);
      stocks.sort((a, b) => b.chg1dPct - a.chg1dPct);
      const n = stocks.length || 1;
      const rs1 = etfM ? Number((etfM.chg1dPct - spyChg1d).toFixed(2)) : 0;
      const rs5 = etfM ? Number((etfM.chg5dPct - spyChg5d).toFixed(2)) : 0;
      const rs20 = etfM ? Number((etfM.chg20dPct - spyChg20d).toFixed(2)) : 0;
      return {
        etf: def.etf,
        name: def.name,
        group: def.group,
        price: etfM?.price ?? 0,
        chg1dPct: etfM?.chg1dPct ?? 0,
        chg5dPct: etfM?.chg5dPct ?? 0,
        chg20dPct: etfM?.chg20dPct ?? 0,
        rsVsSpy1d: rs1,
        rsVsSpy5d: rs5,
        rsVsSpy20d: rs20,
        dollarVolumeM: etfM?.dollarVolumeM ?? 0,
        totalStocksDollarVolM: Number(sumStockDollarVolM.toFixed(0)),
        relVolume: etfM?.relVolume ?? 1,
        cmf20: etfM?.cmf20 ?? 0,
        quadrant: classifyQuadrant(rs20, rs5),
        breadth1dPct: Math.round(up1d / n * 100),
        breadth5dPct: Math.round(up5d / n * 100),
        breadth20dPct: Math.round(up20d / n * 100),
        stockCount: stocks.length,
        topGainer: stocks.length > 0 ? { symbol: stocks[0].symbol, chg1dPct: stocks[0].chg1dPct } : null,
        topLaggard: stocks.length > 0 ? { symbol: stocks[stocks.length - 1].symbol, chg1dPct: stocks[stocks.length - 1].chg1dPct } : null,
        sparkline: etfM?.sparkline ?? [],
        stocks
      };
    });
    const cyc = sectors.filter((s) => s.group === "C\xEDclico");
    const defS = sectors.filter((s) => s.group === "Defensivo");
    const cycAvg5 = cyc.reduce((a, s) => a + s.chg5dPct, 0) / (cyc.length || 1);
    const defAvg5 = defS.reduce((a, s) => a + s.chg5dPct, 0) / (defS.length || 1);
    const spread5 = Number((cycAvg5 - defAvg5).toFixed(2));
    const regime = spread5 >= 0.6 ? "Risk-On (C\xEDclicos / Growth)" : spread5 <= -0.6 ? "Risk-Off (Defensivos / Valor)" : "Rotaci\xF3n Mixta";
    const nAll = allStocks.length || 1;
    const broadBreadth1dPct = Math.round(allStocks.filter((s) => s.chg1dPct >= 0).length / nAll * 100);
    const broadBreadth5dPct = Math.round(allStocks.filter((s) => s.chg5dPct >= 0).length / nAll * 100);
    const broadBreadth20dPct = Math.round(allStocks.filter((s) => s.chg20dPct >= 0).length / nAll * 100);
    const topAccumulation = [...allStocks].sort((a, b) => b.cmf20 * 12 + b.rsVsSpy5d - (a.cmf20 * 12 + a.rsVsSpy5d)).slice(0, 10);
    const topDistribution = [...allStocks].sort((a, b) => a.cmf20 * 12 + a.rsVsSpy5d - (b.cmf20 * 12 + b.rsVsSpy5d)).slice(0, 10);
    const unusualVolume = [...allStocks].sort((a, b) => b.relVolume - a.relVolume).slice(0, 10);
    const snapshot = {
      updatedAt: Date.now(),
      spyChg1d,
      spyChg5d,
      spyChg20d,
      cyclicalVsDefensive5dSpread: spread5,
      regime,
      broadBreadth1dPct,
      broadBreadth5dPct,
      broadBreadth20dPct,
      totalTrackedStocks: allStocks.length,
      totalDollarVolumeB: Number((totalDollarVolM / 1e3).toFixed(1)),
      sectors: sectors.sort((a, b) => b.rsVsSpy5d - a.rsVsSpy5d),
      topAccumulation,
      topDistribution,
      unusualVolume
    };
    setCached(cacheKey, snapshot, 3 * 6e4);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Error calculando flujo de dinero." });
  }
});
async function startServer() {
  if (process.env.NODE_ENV === "production") {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Cauce terminal server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
