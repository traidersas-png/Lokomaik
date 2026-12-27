import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { XMLParser } from 'fast-xml-parser';
import { GoogleGenAI } from '@google/genai';
import type {
  AnalyticsAssetStat,
  AnalyticsSnapshot,
  AssetCategory,
  AssetReaction,
  BondEtfRow,
  BondsComparisonSnapshot,
  CalendarEvent,
  ChartCandle,
  ChartResponse,
  CompareAssetSummary,
  CompareSnapshot,
  CryptoOnchainSnapshot,
  DarkPoolSnapshot,
  DarkPoolTickerRow,
  DealerHedgingLevel,
  EconomyRadarProfile,
  ExpirationSummary,
  FredPoint,
  GexMatrix,
  GexMatrixCell,
  GexMatrixRow,
  GlobalRadarSnapshot,
  LiquidityAlertItem,
  LiquidityFlowPoint,
  LiquiditySnapshot,
  MarketQuote,
  MoneyFlowSector,
  MoneyFlowSnapshot,
  MoneyFlowStock,
  NewsImpact,
  NewsItem,
  OptionsFlowSnapshot,
  RrgQuadrant,
  SectorFlowSnapshot,
  SectorOptionsFlowRow,
  StrikeExposure,
  UnusualContract,
  YieldCurvePoint,
} from './src/types/terminal.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '512kb' }));
const PORT = Number(process.env.PORT) || 3000;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Strict input validation helpers
const SYMBOL_RE = /^[A-Za-z0-9._=\-^]{1,16}$/;
const ALLOWED_RANGES: Record<string, string[]> = {
  '1d': ['1m', '2m', '5m', '15m', '30m', '60m', '1h'],
  '5d': ['1m', '2m', '5m', '15m', '30m', '60m', '1h', '4h'],
  '1mo': ['5m', '15m', '30m', '60m', '1h', '4h', '1d'],
  '3mo': ['60m', '1h', '4h', '1d'],
  '6mo': ['60m', '1h', '4h', '1d', '1wk'],
  ytd: ['60m', '1h', '4h', '1d', '1wk'],
  '1y': ['60m', '1h', '4h', '1d', '1wk', '1mo'],
  '2y': ['60m', '1h', '4h', '1d', '1wk', '1mo'],
  '5y': ['1d', '1wk', '1mo'],
  '10y': ['1wk', '1mo'],
  max: ['1wk', '1mo'],
};

function resampleCandles4h(candles: ChartCandle[]): ChartCandle[] {
  if (candles.length === 0) return [];
  const BUCKET_SEC = 4 * 3600;
  const buckets = new Map<number, ChartCandle>();
  for (const c of candles) {
    const key = Math.floor(c.time / BUCKET_SEC) * BUCKET_SEC;
    const prev = buckets.get(key);
    if (!prev) {
      const dt = new Date(key * 1000);
      buckets.set(key, {
        ...c,
        time: key,
        date: dt.toISOString(),
        label: dt.toLocaleString('es-ES', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      prev.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// In-memory TTL cache
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000,
  useBrowserUa = true
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const baseHeaders: Record<string, string> = useBrowserUa ? { 'User-Agent': BROWSER_UA } : {};
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...baseHeaders,
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(id);
  }
}

// Tracked global multi-market instruments
interface InstrumentMeta {
  symbol: string;
  label: string;
  shortName: string;
  category: AssetCategory;
  decimals: number;
  unit?: string;
}

const INSTRUMENTS: InstrumentMeta[] = [
  // Índices y Futuros
  { symbol: '^GSPC', label: 'S&P 500', shortName: 'SPX', category: 'indices', decimals: 2 },
  { symbol: '^NDX', label: 'Nasdaq 100', shortName: 'NDX', category: 'indices', decimals: 2 },
  { symbol: '^DJI', label: 'Dow Jones 30', shortName: 'DJI', category: 'indices', decimals: 0 },
  { symbol: '^RUT', label: 'Russell 2000', shortName: 'RUT', category: 'indices', decimals: 2 },
  { symbol: 'ES=F', label: 'Futuro S&P 500', shortName: 'ES', category: 'indices', decimals: 2 },
  { symbol: 'NQ=F', label: 'Futuro Nasdaq', shortName: 'NQ', category: 'indices', decimals: 2 },
  { symbol: '^STOXX50E', label: 'Euro Stoxx 50', shortName: 'SX5E', category: 'indices', decimals: 2 },
  { symbol: '^N225', label: 'Nikkei 225', shortName: 'N225', category: 'indices', decimals: 0 },

  // Volatilidad
  { symbol: '^VIX', label: 'CBOE VIX', shortName: 'VIX', category: 'volatilidad', decimals: 2 },
  { symbol: '^VIX9D', label: 'VIX 9 Días', shortName: 'VIX9D', category: 'volatilidad', decimals: 2 },
  { symbol: '^VVIX', label: 'Vol de Vol (VVIX)', shortName: 'VVIX', category: 'volatilidad', decimals: 2 },
  { symbol: '^MOVE', label: 'MOVE Bonos', shortName: 'MOVE', category: 'volatilidad', decimals: 2 },

  // Tipos (Yields USA)
  { symbol: '^IRX', label: 'Bono USA 3M', shortName: 'US3M', category: 'tipos', decimals: 3, unit: '%' },
  { symbol: '^FVX', label: 'Bono USA 5A', shortName: 'US5Y', category: 'tipos', decimals: 3, unit: '%' },
  { symbol: '^TNX', label: 'Bono USA 10A', shortName: 'US10Y', category: 'tipos', decimals: 3, unit: '%' },
  { symbol: '^TYX', label: 'Bono USA 30A', shortName: 'US30Y', category: 'tipos', decimals: 3, unit: '%' },

  // Crédito & Liquidez ETFs
  { symbol: 'HYG', label: 'High Yield Corp', shortName: 'HYG', category: 'credito', decimals: 2 },
  { symbol: 'LQD', label: 'Inv. Grade Corp', shortName: 'LQD', category: 'credito', decimals: 2 },
  { symbol: 'TLT', label: 'Tesoro +20A', shortName: 'TLT', category: 'credito', decimals: 2 },
  { symbol: 'IEF', label: 'Tesoro 7-10A', shortName: 'IEF', category: 'credito', decimals: 2 },
  { symbol: 'SHY', label: 'Tesoro 1-3A', shortName: 'SHY', category: 'credito', decimals: 2 },

  // Divisas
  { symbol: 'DX-Y.NYB', label: 'Índice Dólar', shortName: 'DXY', category: 'divisas', decimals: 2 },
  { symbol: 'EURUSD=X', label: 'Euro / Dólar', shortName: 'EUR/USD', category: 'divisas', decimals: 4 },
  { symbol: 'USDJPY=X', label: 'Dólar / Yen', shortName: 'USD/JPY', category: 'divisas', decimals: 2 },
  { symbol: 'GBPUSD=X', label: 'Libra / Dólar', shortName: 'GBP/USD', category: 'divisas', decimals: 4 },
  { symbol: 'USDCHF=X', label: 'Dólar / Franco', shortName: 'USD/CHF', category: 'divisas', decimals: 4 },
  { symbol: 'USDCNH=X', label: 'Dólar / Yuan Offshore', shortName: 'USD/CNH', category: 'divisas', decimals: 4 },

  // Materias primas
  { symbol: 'GC=F', label: 'Oro', shortName: 'XAU', category: 'materias', decimals: 2 },
  { symbol: 'SI=F', label: 'Plata', shortName: 'XAG', category: 'materias', decimals: 2 },
  { symbol: 'CL=F', label: 'Petróleo WTI', shortName: 'WTI', category: 'materias', decimals: 2 },
  { symbol: 'HG=F', label: 'Cobre', shortName: 'HG', category: 'materias', decimals: 3 },
  { symbol: 'NG=F', label: 'Gas Natural', shortName: 'NG', category: 'materias', decimals: 3 },

  // Cripto
  { symbol: 'BTC-USD', label: 'Bitcoin', shortName: 'BTC', category: 'cripto', decimals: 0 },
  { symbol: 'ETH-USD', label: 'Ethereum', shortName: 'ETH', category: 'cripto', decimals: 2 },
  { symbol: 'SOL-USD', label: 'Solana', shortName: 'SOL', category: 'cripto', decimals: 2 },
];

const INSTRUMENT_MAP = new Map(INSTRUMENTS.map((i) => [i.symbol.toUpperCase(), i]));

const OPTIONS_UNIVERSE: Array<{ category: string; items: Array<{ symbol: string; name: string }> }> = [
  {
    category: 'Índices y Volatilidad',
    items: [
      { symbol: 'SPY', name: 'SPDR S&P 500 ETF' },
      { symbol: 'QQQ', name: 'Invesco Nasdaq 100 ETF' },
      { symbol: 'IWM', name: 'iShares Russell 2000 ETF' },
      { symbol: 'DIA', name: 'SPDR Dow Jones ETF' },
      { symbol: 'SPX', name: 'Índice S&P 500' },
      { symbol: 'NDX', name: 'Índice Nasdaq 100' },
      { symbol: 'RUT', name: 'Índice Russell 2000' },
      { symbol: 'VIX', name: 'Índice Volatilidad VIX' },
    ],
  },
  {
    category: 'Big Tech e IA',
    items: [
      { symbol: 'NVDA', name: 'Nvidia' },
      { symbol: 'AAPL', name: 'Apple' },
      { symbol: 'MSFT', name: 'Microsoft' },
      { symbol: 'AMZN', name: 'Amazon' },
      { symbol: 'GOOGL', name: 'Alphabet (Google)' },
      { symbol: 'META', name: 'Meta Platforms' },
      { symbol: 'TSLA', name: 'Tesla' },
      { symbol: 'PLTR', name: 'Palantir' },
      { symbol: 'ORCL', name: 'Oracle' },
      { symbol: 'CRM', name: 'Salesforce' },
      { symbol: 'NFLX', name: 'Netflix' },
    ],
  },
  {
    category: 'Semiconductores',
    items: [
      { symbol: 'SMH', name: 'VanEck Semiconductor ETF' },
      { symbol: 'SOXX', name: 'iShares Semiconductor ETF' },
      { symbol: 'AMD', name: 'AMD' },
      { symbol: 'AVGO', name: 'Broadcom' },
      { symbol: 'MU', name: 'Micron' },
      { symbol: 'ARM', name: 'Arm Holdings' },
      { symbol: 'INTC', name: 'Intel' },
      { symbol: 'TSM', name: 'TSMC' },
      { symbol: 'ASML', name: 'ASML' },
      { symbol: 'QCOM', name: 'Qualcomm' },
    ],
  },
  {
    category: 'Finanzas y Cripto ETFs',
    items: [
      { symbol: 'JPM', name: 'JPMorgan Chase' },
      { symbol: 'BAC', name: 'Bank of America' },
      { symbol: 'GS', name: 'Goldman Sachs' },
      { symbol: 'V', name: 'Visa' },
      { symbol: 'MA', name: 'Mastercard' },
      { symbol: 'BRK-B', name: 'Berkshire Hathaway B' },
      { symbol: 'COIN', name: 'Coinbase' },
      { symbol: 'MSTR', name: 'MicroStrategy' },
      { symbol: 'IBIT', name: 'iShares Bitcoin Trust' },
      { symbol: 'ETHA', name: 'iShares Ethereum Trust' },
    ],
  },
  {
    category: 'Energía, Salud y Consumo',
    items: [
      { symbol: 'XOM', name: 'ExxonMobil' },
      { symbol: 'CVX', name: 'Chevron' },
      { symbol: 'USO', name: 'US Oil Fund' },
      { symbol: 'UNG', name: 'US Natural Gas Fund' },
      { symbol: 'LLY', name: 'Eli Lilly' },
      { symbol: 'UNH', name: 'UnitedHealth' },
      { symbol: 'JNJ', name: 'Johnson & Johnson' },
      { symbol: 'XBI', name: 'SPDR Biotech ETF' },
      { symbol: 'WMT', name: 'Walmart' },
      { symbol: 'COST', name: 'Costco' },
      { symbol: 'DIS', name: 'Walt Disney' },
      { symbol: 'BA', name: 'Boeing' },
      { symbol: 'CAT', name: 'Caterpillar' },
    ],
  },
  {
    category: 'Bonos, Divisas y Materias',
    items: [
      { symbol: 'TLT', name: 'Tesoro USA 20+ Años' },
      { symbol: 'IEF', name: 'Tesoro USA 7-10 Años' },
      { symbol: 'SHY', name: 'Tesoro USA 1-3 Años' },
      { symbol: 'HYG', name: 'High Yield Corporate' },
      { symbol: 'LQD', name: 'Investment Grade Corp.' },
      { symbol: 'GLD', name: 'Oro (SPDR Gold)' },
      { symbol: 'SLV', name: 'Plata (iShares Silver)' },
      { symbol: 'GDX', name: 'Mineras de Oro ETF' },
      { symbol: 'COPX', name: 'Mineras de Cobre ETF' },
      { symbol: 'URA', name: 'Uranio (Global X)' },
      { symbol: 'UUP', name: 'Dólar Index ETF' },
      { symbol: 'FXE', name: 'Euro ETF' },
      { symbol: 'FXY', name: 'Yen Japonés ETF' },
    ],
  },
  {
    category: 'Sectores USA y Global',
    items: [
      { symbol: 'XLK', name: 'Tecnología' },
      { symbol: 'XLC', name: 'Comunicación' },
      { symbol: 'XLF', name: 'Financiero' },
      { symbol: 'XLE', name: 'Energía' },
      { symbol: 'XLV', name: 'Salud' },
      { symbol: 'XLY', name: 'Consumo Discrecional' },
      { symbol: 'XLP', name: 'Consumo Básico' },
      { symbol: 'XLI', name: 'Industrial' },
      { symbol: 'XLB', name: 'Materiales' },
      { symbol: 'XLU', name: 'Utilities' },
      { symbol: 'XLRE', name: 'Inmobiliario' },
      { symbol: 'EEM', name: 'Mercados Emergentes' },
      { symbol: 'FXI', name: 'China Large-Cap' },
      { symbol: 'EWZ', name: 'Brasil ETF' },
      { symbol: 'EFA', name: 'Europa/Asia Desarrollados' },
      { symbol: 'BABA', name: 'Alibaba' },
    ],
  },
];

const OPTIONS_INDEX_ALIAS: Record<string, string> = {
  SPX: '_SPX',
  '^GSPC': '_SPX',
  NDX: '_NDX',
  '^NDX': '_NDX',
  VIX: '_VIX',
  '^VIX': '_VIX',
  RUT: '_RUT',
  '^RUT': '_RUT',
  DJI: '_DJI',
  '^DJI': '_DJI',
  OEX: '_OEX',
};
const VALID_CBOE_SYMBOL_RE = /^[_A-Z0-9.\-^]{1,12}$/;

// Fetch single Yahoo Finance v8 chart response
interface YahooChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  currency?: string;
  shortName?: string;
  longName?: string;
  symbol?: string;
}

interface YahooChartResult {
  meta?: YahooChartMeta;
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
}

async function fetchYahooChart(
  symbol: string,
  range: string,
  interval: string
): Promise<YahooChartResult | null> {
  const encoded = encodeURIComponent(symbol);
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&includePrePost=false`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8000);
  if (!resp.ok) {
    throw new Error(`Yahoo HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as { chart?: { result?: YahooChartResult[] } };
  return json?.chart?.result?.[0] ?? null;
}

async function fetchQuoteForMeta(meta: InstrumentMeta): Promise<MarketQuote> {
  try {
    const result = await fetchYahooChart(meta.symbol, '5d', '1h');
    const m = result?.meta;
    const closesRaw = result?.indicators?.quote?.[0]?.close ?? [];
    const sparkline = closesRaw
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .slice(-28);

    const price =
      typeof m?.regularMarketPrice === 'number'
        ? m.regularMarketPrice
        : sparkline[sparkline.length - 1] ?? 0;
    const prev =
      typeof m?.chartPreviousClose === 'number'
        ? m.chartPreviousClose
        : typeof m?.previousClose === 'number'
          ? m.previousClose
          : sparkline[0] ?? price;

    // For 1-day delta when using 5d chart, compare against last session close when available
    const ts = result?.timestamp ?? [];
    let prevDayClose = prev;
    if (ts.length > 1 && closesRaw.length === ts.length) {
      const lastDay = new Date(ts[ts.length - 1] * 1000).toISOString().slice(0, 10);
      for (let i = ts.length - 1; i >= 0; i--) {
        const d = new Date(ts[i] * 1000).toISOString().slice(0, 10);
        const c = closesRaw[i];
        if (d !== lastDay && typeof c === 'number' && Number.isFinite(c)) {
          prevDayClose = c;
          break;
        }
      }
    }

    const change = price - prevDayClose;
    const changePercent = prevDayClose > 0 ? (change / prevDayClose) * 100 : 0;

    return {
      symbol: meta.symbol,
      label: meta.label,
      shortName: meta.shortName,
      category: meta.category,
      price,
      previousClose: prevDayClose,
      change,
      changePercent,
      dayHigh: typeof m?.regularMarketDayHigh === 'number' ? m.regularMarketDayHigh : undefined,
      dayLow: typeof m?.regularMarketDayLow === 'number' ? m.regularMarketDayLow : undefined,
      currency: m?.currency,
      unit: meta.unit,
      sparkline,
      updatedAt: Date.now(),
      decimals: meta.decimals,
      source: 'Yahoo Finance',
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
      source: 'Yahoo Finance',
      error: err instanceof Error ? err.message : 'Error de red',
    };
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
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

// Compute SMA helper
function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    out.push(i >= period - 1 ? Number((sum / period).toFixed(4)) : null);
  }
  return out;
}

// API 1: Multi-market quotes
app.get('/api/markets', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'markets:all';
  if (!force) {
    const cached = getCached<{ quotes: MarketQuote[]; updatedAt: number }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const quotes = await runWithConcurrency(INSTRUMENTS, 8, fetchQuoteForMeta);
    const payload = { quotes, updatedAt: Date.now() };
    setCached(cacheKey, payload, 15_000);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudieron obtener cotizaciones.' });
  }
});

// Single custom symbol quote (for user watchlist symbols outside default list)
app.get('/api/quote', async (req: Request, res: Response) => {
  const rawSym = String(req.query.symbol ?? '').trim().toUpperCase();
  if (!SYMBOL_RE.test(rawSym)) {
    res.status(400).json({ error: 'Símbolo no válido.' });
    return;
  }

  const cacheKey = `quote:${rawSym}`;
  const cached = getCached<MarketQuote>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const known = INSTRUMENT_MAP.get(rawSym);
  const meta: InstrumentMeta = known ?? {
    symbol: rawSym,
    label: rawSym,
    shortName: rawSym,
    category: 'indices',
    decimals: 2,
  };
  const q = await fetchQuoteForMeta(meta);
  if (q.price > 0) {
    setCached(cacheKey, q, 15_000);
  }
  res.json(q);
});

// API 2: Historical chart with SMAs
app.get('/api/chart', async (req: Request, res: Response) => {
  const rawSym = String(req.query.symbol ?? '^GSPC').trim().toUpperCase();
  const range = String(req.query.range ?? '3mo').trim().toLowerCase();
  const requestedInterval = String(req.query.interval ?? '').trim().toLowerCase();

  if (!SYMBOL_RE.test(rawSym)) {
    res.status(400).json({ error: 'Símbolo no válido.' });
    return;
  }
  const allowedIntervals = ALLOWED_RANGES[range];
  if (!allowedIntervals) {
    res.status(400).json({ error: 'Rango no válido.' });
    return;
  }
  const normalizedReqInterval = requestedInterval === '1h' ? '60m' : requestedInterval;
  const interval = allowedIntervals.includes(normalizedReqInterval)
    ? normalizedReqInterval
    : allowedIntervals.includes(requestedInterval)
      ? requestedInterval === '1h'
        ? '60m'
        : requestedInterval
      : allowedIntervals[allowedIntervals.length - 1];
  const yahooInterval = interval === '4h' ? '60m' : interval;

  const cacheKey = `chart:${rawSym}:${range}:${interval}`;
  const cached = getCached<ChartResponse>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const result = await fetchYahooChart(rawSym, range, yahooInterval);
    if (!result) {
      res.status(404).json({ error: 'No hay datos para este símbolo.' });
      return;
    }

    const ts = result.timestamp ?? [];
    const q = result.indicators?.quote?.[0] ?? {};
    const opens = q.open ?? [];
    const highs = q.high ?? [];
    const lows = q.low ?? [];
    const closes = q.close ?? [];
    const volumes = q.volume ?? [];

    const isIntraday =
      range === '1d' ||
      range === '5d' ||
      interval.endsWith('m') ||
      interval.endsWith('h');

    // Deduplicate & strictly sort timestamps ascending (required by lightweight-charts)
    const byTime = new Map<number, ChartCandle>();
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      const c = closes[i];
      if (typeof t !== 'number' || !Number.isFinite(t)) continue;
      if (typeof c !== 'number' || !Number.isFinite(c)) continue;
      const dt = new Date(t * 1000);
      const label = isIntraday
        ? dt.toLocaleString('es-ES', {
            month: range === '1d' ? undefined : 'short',
            day: range === '1d' ? undefined : '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })
        : dt.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'short',
            year: range === '5y' || range === '10y' || range === 'max' || range === '2y' ? '2-digit' : undefined,
          });
      const o = typeof opens[i] === 'number' && Number.isFinite(opens[i]) ? Number(opens[i]) : c;
      const h = typeof highs[i] === 'number' && Number.isFinite(highs[i]) ? Number(highs[i]) : c;
      const l = typeof lows[i] === 'number' && Number.isFinite(lows[i]) ? Number(lows[i]) : c;
      byTime.set(t, {
        time: t,
        label,
        date: dt.toISOString(),
        open: o,
        high: Math.max(h, o, c),
        low: Math.min(l, o, c),
        close: c,
        volume: typeof volumes[i] === 'number' && Number.isFinite(volumes[i]) ? Number(volumes[i]) : 0,
      });
    }

    let candlesRaw = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    if (interval === '4h') {
      candlesRaw = resampleCandles4h(candlesRaw);
    }

    const closeVals = candlesRaw.map((c) => c.close);
    const sma20 = computeSMA(closeVals, 20);
    const sma50 = computeSMA(closeVals, 50);
    const sma200 = computeSMA(closeVals, 200);

    const candles = candlesRaw.map((c, idx) => ({
      ...c,
      sma20: sma20[idx],
      sma50: sma50[idx],
      sma200: sma200[idx],
    }));

    const price =
      typeof result.meta?.regularMarketPrice === 'number'
        ? result.meta.regularMarketPrice
        : candles[candles.length - 1]?.close ?? 0;
    const previousClose =
      typeof result.meta?.chartPreviousClose === 'number'
        ? result.meta.chartPreviousClose
        : candles[0]?.open ?? price;
    const change = price - previousClose;
    const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;

    const known = INSTRUMENT_MAP.get(rawSym);
    const payload: ChartResponse = {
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
      updatedAt: Date.now(),
    };

    const ttl = range === '1d' || range === '5d' ? 20_000 : 60_000;
    setCached(cacheKey, payload, ttl);
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Error consultando histórico.' });
  }
});

// FRED CSV fetcher with per-series cache and bounded timeout
async function fetchFredSeries(seriesId: string, cosd?: string): Promise<FredPoint[]> {
  const safeId = seriesId.replace(/[^A-Z0-9_]/g, '');
  const cacheKey = `fred:${safeId}:${cosd ?? 'all'}`;
  const cached = getCached<FredPoint[]>(cacheKey);
  if (cached && cached.length > 0) return cached;

  const qs = cosd && DATE_RE.test(cosd) ? `&cosd=${cosd}` : '';
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${safeId}${qs}`;
  const resp = await fetchWithTimeout(url, { headers: { Accept: 'text/csv' } }, 10000, false);
  if (!resp.ok) {
    throw new Error(`FRED ${safeId} HTTP ${resp.status}`);
  }
  const text = await resp.text();
  const lines = text.trim().split('\n');
  const points: FredPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, valStr] = lines[i].split(',');
    if (!date || !valStr || valStr === '.') continue;
    const value = Number(valStr);
    if (!Number.isFinite(value)) continue;
    points.push({ date: date.trim(), value });
  }
  if (points.length > 0) {
    setCached(cacheKey, points, 10 * 60_000);
  }
  return points;
}

function getLatest(series: FredPoint[]): FredPoint | null {
  return series.length > 0 ? series[series.length - 1] : null;
}

function getValueNDaysAgo(series: FredPoint[], targetDateStr: string): number | null {
  if (series.length === 0) return null;
  let best: number | null = null;
  for (const p of series) {
    if (p.date <= targetDateStr) {
      best = p.value;
    } else {
      break;
    }
  }
  return best ?? series[0].value;
}

function isoDaysAgo(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

// Fetch latest official daily TGA from US Treasury Fiscal Data API
async function fetchTreasuryTga(): Promise<{ valueBillions: number; date: string; prevWeekBillions: number | null } | null> {
  try {
    const url =
      'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance?filter=account_type:eq:Treasury%20General%20Account%20(TGA)%20Closing%20Balance&sort=-record_date&page[size]=10';
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 8000);
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      data?: Array<{ record_date?: string; close_today_bal?: string; open_today_bal?: string }>;
    };
    const rows = (json.data ?? []).filter((r) => r.close_today_bal && r.close_today_bal !== 'null');
    if (rows.length === 0) return null;
    const latest = rows[0];
    const valueMillions = Number(latest.close_today_bal);
    if (!Number.isFinite(valueMillions)) return null;
    const older = rows[Math.min(4, rows.length - 1)];
    const olderVal = older?.close_today_bal ? Number(older.close_today_bal) / 1000 : null;
    return {
      valueBillions: valueMillions / 1000,
      date: latest.record_date ?? '',
      prevWeekBillions: olderVal !== null && Number.isFinite(olderVal) ? olderVal : null,
    };
  } catch {
    return null;
  }
}

// API 3: Global Liquidity & System Plumbing
app.get('/api/liquidity', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'liquidity:snapshot';
  if (!force) {
    const cached = getCached<LiquiditySnapshot>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  const now = new Date();
  const start2y = isoDaysAgo(now, 740);
  const errors: string[] = [];

  const safeFred = async (id: string, start: string): Promise<FredPoint[]> => {
    try {
      return await fetchFredSeries(id, start);
    } catch (e) {
      errors.push(`${id}: ${e instanceof Error ? e.message : 'error'}`);
      return [];
    }
  };

  try {
    const fredSpecs: Array<{ id: string; start: string }> = [
      { id: 'WALCL', start: start2y },
      { id: 'WTREGEN', start: start2y },
      { id: 'RRPONTSYD', start: start2y },
      { id: 'SOFR', start: isoDaysAgo(now, 180) },
      { id: 'EFFR', start: isoDaysAgo(now, 180) },
      { id: 'IORB', start: isoDaysAgo(now, 180) },
      { id: 'BAMLH0A0HYM2', start: isoDaysAgo(now, 380) },
      { id: 'T10Y2Y', start: isoDaysAgo(now, 380) },
      { id: 'T10Y3M', start: isoDaysAgo(now, 380) },
      { id: 'T10YIE', start: isoDaysAgo(now, 380) },
      { id: 'DFII10', start: isoDaysAgo(now, 380) },
      { id: 'DGS3MO', start: isoDaysAgo(now, 400) },
      { id: 'DGS2', start: isoDaysAgo(now, 400) },
      { id: 'DGS5', start: isoDaysAgo(now, 400) },
      { id: 'DGS10', start: isoDaysAgo(now, 400) },
      { id: 'DGS30', start: isoDaysAgo(now, 400) },
      { id: 'NFCI', start: isoDaysAgo(now, 380) },
      { id: 'M2SL', start: isoDaysAgo(now, 800) },
    ];

    const [fredResults, treasuryTga, spxChart] = await Promise.all([
      runWithConcurrency(fredSpecs, 4, (spec) => safeFred(spec.id, spec.start)),
      fetchTreasuryTga(),
      fetchYahooChart('^GSPC', '2y', '1wk').catch(() => null),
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
      m2,
    ] = fredResults;

    // Build SPX weekly map
    const spxByDate: FredPoint[] = [];
    if (spxChart?.timestamp && spxChart.indicators?.quote?.[0]?.close) {
      const closes = spxChart.indicators.quote[0].close;
      for (let i = 0; i < spxChart.timestamp.length; i++) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c)) {
          spxByDate.push({
            date: new Date(spxChart.timestamp[i] * 1000).toISOString().slice(0, 10),
            value: c,
          });
        }
      }
    }

    // Build weekly Net Liquidity series anchored on WALCL release dates
    const netLiquidityHistory = walcl.map((w) => {
      const walclB = w.value / 1000; // millions -> billions
      const tgaM = getValueNDaysAgo(wtregen, w.date) ?? 0;
      const tgaB = tgaM / 1000; // WTREGEN is in millions
      const rrpB = getValueNDaysAgo(rrp, w.date) ?? 0; // RRPONTSYD is already in billions
      const net = walclB - tgaB - rrpB;
      const spxVal = getValueNDaysAgo(spxByDate, w.date);
      return {
        date: w.date,
        netLiquidity: Number(net.toFixed(1)),
        walcl: Number(walclB.toFixed(1)),
        tga: Number(tgaB.toFixed(1)),
        rrp: Number(rrpB.toFixed(1)),
        spx: spxVal !== null ? Number(spxVal.toFixed(1)) : null,
      };
    });

    const lastNL = netLiquidityHistory[netLiquidityHistory.length - 1];
    const prev1wNL = netLiquidityHistory[Math.max(0, netLiquidityHistory.length - 2)];
    const prev4wNL = netLiquidityHistory[Math.max(0, netLiquidityHistory.length - 5)];

    // Daily TGA from Treasury Fiscal Data API if fresher than FRED weekly
    const latestFredTga = getLatest(wtregen);
    const tgaBillions = treasuryTga
      ? treasuryTga.valueBillions
      : (latestFredTga?.value ?? 0) / 1000;
    const tgaDate = treasuryTga?.date || latestFredTga?.date || '';
    const tgaChg1w =
      treasuryTga?.prevWeekBillions !== null && treasuryTga?.prevWeekBillions !== undefined
        ? treasuryTga.valueBillions - treasuryTga.prevWeekBillions
        : lastNL && prev1wNL
          ? lastNL.tga - prev1wNL.tga
          : 0;

    const latestRrp = getLatest(rrp);
    const latestSofr = getLatest(sofr);
    const latestEffr = getLatest(effr);
    const latestIorb = getLatest(iorb);
    const sofrIorbSpreadBps =
      latestSofr && latestIorb ? Math.round((latestSofr.value - latestIorb.value) * 100) : null;

    const latestHyOas = getLatest(hyOas);
    const hyOas1m = getValueNDaysAgo(hyOas, isoDaysAgo(now, 32));
    const latestT10y2y = getLatest(t10y2y);
    const latestT10y3m = getLatest(t10y3m);
    const latestT10yie = getLatest(t10yie);
    const latestDfii10 = getLatest(dfii10);
    const latestNfci = getLatest(nfci);
    const latestM2 = getLatest(m2);
    const m2OneYearAgo = getValueNDaysAgo(m2, isoDaysAgo(now, 370));
    const m2YoY =
      latestM2 && m2OneYearAgo && m2OneYearAgo > 0
        ? ((latestM2.value - m2OneYearAgo) / m2OneYearAgo) * 100
        : null;

    // Funding history (last ~60 business days)
    const fundingHistory = sofr.slice(-65).map((s) => ({
      date: s.date,
      sofr: s.value,
      effr: getValueNDaysAgo(effr, s.date),
      iorb: getValueNDaysAgo(iorb, s.date),
    }));

    // Credit & Real Rate history (sampled weekly/bi-daily for fast rendering)
    const creditStep = Math.max(1, Math.floor(hyOas.length / 80));
    const creditHistory = hyOas
      .filter((_, i) => i % creditStep === 0 || i === hyOas.length - 1)
      .map((p) => ({
        date: p.date,
        hyOas: p.value,
        nfci: getValueNDaysAgo(nfci, p.date),
        dfii10: getValueNDaysAgo(dfii10, p.date),
        t10yie: getValueNDaysAgo(t10yie, p.date),
      }));

    // Yield curve comparison
    const d1m = isoDaysAgo(now, 32);
    const d3m = isoDaysAgo(now, 95);
    const d1y = isoDaysAgo(now, 370);
    const curveDefs: Array<{ tenor: string; months: number; series: FredPoint[] }> = [
      { tenor: '3M', months: 3, series: dgs3mo },
      { tenor: '2A', months: 24, series: dgs2 },
      { tenor: '5A', months: 60, series: dgs5 },
      { tenor: '10A', months: 120, series: dgs10 },
      { tenor: '30A', months: 360, series: dgs30 },
    ];
    const yieldCurve: YieldCurvePoint[] = curveDefs
      .filter((d) => d.series.length > 0)
      .map((d) => ({
        tenor: d.tenor,
        months: d.months,
        current: getLatest(d.series)!.value,
        prev1m: getValueNDaysAgo(d.series, d1m),
        prev3m: getValueNDaysAgo(d.series, d3m),
        prev1y: getValueNDaysAgo(d.series, d1y),
      }));

    // Compute weekly flow impulse deltas (last 28 weeks) and rolling z-scores
    const allWeeklyFlows: LiquidityFlowPoint[] = [];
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
        rrpImpact,
      });
    }
    const weeklyFlows = allWeeklyFlows.slice(-28);

    const calcZScore = (arr: number[]): number | null => {
      if (arr.length < 12) return null;
      const latest = arr[arr.length - 1];
      const hist = arr.slice(0, -1);
      const mean = hist.reduce((a, b) => a + b, 0) / hist.length;
      const variance = hist.reduce((a, b) => a + (b - mean) ** 2, 0) / hist.length;
      const std = Math.sqrt(variance);
      if (std < 0.001) return 0;
      return Number(((latest - mean) / std).toFixed(2));
    };

    const netLiqZ = calcZScore(allWeeklyFlows.map((f) => f.deltaNet));
    const walclZ = calcZScore(allWeeklyFlows.map((f) => f.deltaWalcl));
    const tgaZ = calcZScore(allWeeklyFlows.map((f) => -f.tgaImpact)); // raw +dTGA
    const rrpZ = calcZScore(allWeeklyFlows.map((f) => -f.rrpImpact)); // raw +dRRP

    const walclChg1w = lastNL && prev1wNL ? Number((lastNL.walcl - prev1wNL.walcl).toFixed(1)) : 0;
    const tgaChg4w = lastNL && prev4wNL ? Number((lastNL.tga - prev4wNL.tga).toFixed(1)) : 0;
    const rrpChg1w = lastNL && prev1wNL ? Number((lastNL.rrp - prev1wNL.rrp).toFixed(1)) : 0;
    const netLiquidityChg1w =
      lastNL && prev1wNL ? Number((lastNL.netLiquidity - prev1wNL.netLiquidity).toFixed(1)) : 0;
    const netLiquidityChg4w =
      lastNL && prev4wNL ? Number((lastNL.netLiquidity - prev4wNL.netLiquidity).toFixed(1)) : 0;
    const tgaChg1wVal = Number(tgaChg1w.toFixed(1));
    const rrpChg4wVal = lastNL && prev4wNL ? Number((lastNL.rrp - prev4wNL.rrp).toFixed(1)) : 0;

    // Objective liquidity shock alerts
    const alerts: LiquidityAlertItem[] = [];
    const latestDate = lastNL?.date ?? tgaDate;

    if (Math.abs(netLiquidityChg1w) >= 40 || (netLiqZ !== null && Math.abs(netLiqZ) >= 1.4)) {
      const injecting = netLiquidityChg1w > 0;
      alerts.push({
        id: 'net-liq-1w',
        metric: 'netLiquidity',
        label: 'Liquidez Neta Fed',
        severity: Math.abs(netLiquidityChg1w) >= 80 || (netLiqZ !== null && Math.abs(netLiqZ) >= 2) ? 'critical' : 'warning',
        direction: injecting ? 'inyeccion' : 'drenaje',
        valueFormatted: `$${(lastNL?.netLiquidity ?? 0).toFixed(1)}B`,
        changeFormatted: `${netLiquidityChg1w >= 0 ? '+' : ''}${netLiquidityChg1w.toFixed(1)}B (1s)`,
        zScore: netLiqZ,
        message: injecting
          ? 'Inyección neta relevante hacia reservas del sistema en la última semana.'
          : 'Drenaje neto relevante de liquidez bancaria en la última semana.',
        date: latestDate,
      });
    }

    if (Math.abs(tgaChg1wVal) >= 30 || (tgaZ !== null && Math.abs(tgaZ) >= 1.4)) {
      const draining = tgaChg1wVal > 0;
      alerts.push({
        id: 'tga-1w',
        metric: 'tga',
        label: 'Cuenta del Tesoro (TGA)',
        severity: Math.abs(tgaChg1wVal) >= 65 || (tgaZ !== null && Math.abs(tgaZ) >= 2) ? 'critical' : 'warning',
        direction: draining ? 'drenaje' : 'inyeccion',
        valueFormatted: `$${tgaBillions.toFixed(1)}B`,
        changeFormatted: `${tgaChg1wVal >= 0 ? '+' : ''}${tgaChg1wVal.toFixed(1)}B (1s)`,
        zScore: tgaZ,
        message: draining
          ? 'Subida brusca de la TGA: el Tesoro absorbe reservas (posible emisión/impuestos).'
          : 'Caída brusca de la TGA: el Tesoro inyecta gasto neto en el sistema bancario.',
        date: tgaDate || latestDate,
      });
    }

    const rrpLevel = latestRrp?.value ?? 0;
    if (rrpLevel < 30 || Math.abs(rrpChg1w) >= 20 || (rrpZ !== null && Math.abs(rrpZ) >= 1.5)) {
      alerts.push({
        id: 'rrp-status',
        metric: 'rrp',
        label: 'Reverse Repo (ON RRP)',
        severity: rrpLevel < 15 ? 'warning' : 'info',
        direction: rrpChg1w <= 0 ? 'inyeccion' : 'drenaje',
        valueFormatted: `$${rrpLevel.toFixed(1)}B`,
        changeFormatted: `${rrpChg1w >= 0 ? '+' : ''}${rrpChg1w.toFixed(1)}B (1s)`,
        zScore: rrpZ,
        message:
          rrpLevel < 30
            ? 'Colchón ON RRP prácticamente agotado: futuras subidas de TGA drenan directo reservas bancarias.'
            : rrpChg1w < 0
              ? 'Salida rápida de fondos desde ON RRP hacia letras o reservas.'
              : 'Aumento brusco de liquidez aparcada en la ventanilla ON RRP.',
        date: latestRrp?.date ?? latestDate,
      });
    }

    if (sofrIorbSpreadBps !== null && sofrIorbSpreadBps >= 3) {
      alerts.push({
        id: 'sofr-stress',
        metric: 'sofrSpread',
        label: 'Spread SOFR − IORB',
        severity: sofrIorbSpreadBps >= 6 ? 'critical' : 'warning',
        direction: 'tension',
        valueFormatted: `${sofrIorbSpreadBps > 0 ? '+' : ''}${sofrIorbSpreadBps} pb`,
        changeFormatted: `SOFR ${latestSofr?.value.toFixed(2)}% vs IORB ${latestIorb?.value.toFixed(2)}%`,
        zScore: null,
        message: 'La financiación repo supera el techo IORB: señal temprana de fricción en reservas.',
        date: latestSofr?.date ?? latestDate,
      });
    }

    if (latestHyOas && hyOas1m !== null && latestHyOas.value - hyOas1m >= 0.25) {
      const diff = latestHyOas.value - hyOas1m;
      alerts.push({
        id: 'hy-oas-widen',
        metric: 'hyOas',
        label: 'Spread Crédito HY OAS',
        severity: diff >= 0.5 ? 'critical' : 'warning',
        direction: 'tension',
        valueFormatted: `${latestHyOas.value.toFixed(2)}%`,
        changeFormatted: `+${(diff * 100).toFixed(0)} pb (1m)`,
        zScore: null,
        message: 'Ampliación rápida del diferencial High Yield: deterioro en condiciones crediticias.',
        date: latestHyOas.date,
      });
    }

    const snapshot: LiquiditySnapshot = {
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
        hyOasChg1m:
          latestHyOas && hyOas1m !== null ? Number((latestHyOas.value - hyOas1m).toFixed(2)) : null,
        t10y2y: latestT10y2y?.value ?? null,
        t10y3m: latestT10y3m?.value ?? null,
        t10yie: latestT10yie?.value ?? null,
        dfii10: latestDfii10?.value ?? null,
        nfci: latestNfci?.value ?? null,
        m2: latestM2 ? Number(latestM2.value.toFixed(0)) : null,
        m2YoY: m2YoY !== null ? Number(m2YoY.toFixed(2)) : null,
      },
      zScores: {
        netLiquidity1w: netLiqZ,
        walcl1w: walclZ,
        tga1w: tgaZ,
        rrp1w: rrpZ,
      },
      netLiquidityHistory,
      weeklyFlows,
      fundingHistory,
      creditHistory,
      yieldCurve,
      alerts,
      errors,
    };

    if (snapshot.summary.netLiquidity > 0) {
      setCached(cacheKey, snapshot, 3 * 60_000);
    }
    if (snapshot.summary.netLiquidity === 0 && snapshot.yieldCurve.length === 0) {
      res.status(502).json({ error: 'FRED no respondió temporalmente. Intenta actualizar de nuevo.' });
      return;
    }
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Error al consultar datos de liquidez.' });
  }
});

// CBOE Options Flow & GEX parser
interface CboeOptionRow {
  option: string;
  bid?: number;
  ask?: number;
  iv?: number;
  open_interest?: number;
  volume?: number;
  delta?: number;
  gamma?: number;
  vega?: number;
  theta?: number;
  last_trade_price?: number;
}

interface CboeOptionsPayload {
  data?: {
    symbol?: string;
    current_price?: number;
    prev_day_close?: number;
    price_change_percent?: number;
    iv30?: number;
    options?: CboeOptionRow[];
  };
}

// Parse OCC option symbol like SPY261228C00595000 or SPXW261228P06000000
const OCC_RE = /^([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;

function parseOccSymbol(occ: string): { exp: string; type: 'CALL' | 'PUT'; strike: number } | null {
  const m = OCC_RE.exec(occ);
  if (!m) return null;
  const yy = m[2];
  const mm = m[3];
  const dd = m[4];
  const type = m[5] === 'C' ? 'CALL' : 'PUT';
  const strike = Number(m[6]) / 1000;
  return { exp: `20${yy}-${mm}-${dd}`, type, strike };
}

function calcDte(expDate: string): number {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const exp = new Date(`${expDate}T00:00:00Z`);
  return Math.max(0, Math.round((exp.getTime() - today.getTime()) / 86_400_000));
}

app.get('/api/options/universe', (_req: Request, res: Response) => {
  res.json({ groups: OPTIONS_UNIVERSE });
});

app.get('/api/options', async (req: Request, res: Response) => {
  const rawSym = String(req.query.symbol ?? 'SPY').trim().toUpperCase();
  const reqExp = String(req.query.expiration ?? 'ALL').trim().toUpperCase();

  if (!VALID_CBOE_SYMBOL_RE.test(rawSym)) {
    res.status(400).json({ error: 'Símbolo de opciones no válido.' });
    return;
  }

  const normalizedSym =
    OPTIONS_INDEX_ALIAS[rawSym] ??
    rawSym.replace(/^\^/, '_').replace(/\.([A-Z])$/, '-$1');

  if (reqExp !== 'ALL' && !DATE_RE.test(reqExp)) {
    res.status(400).json({ error: 'Fecha de vencimiento no válida.' });
    return;
  }

  const rawCacheKey = `cboe:raw:${normalizedSym}`;
  let rawData = getCached<CboeOptionsPayload>(rawCacheKey);

  if (!rawData || req.query.refresh === '1') {
    try {
      const url = `https://cdn.cboe.com/api/global/delayed_quotes/options/${encodeURIComponent(normalizedSym)}.json`;
      const resp = await fetchWithTimeout(
        url,
        {
          headers: {
            Accept: 'application/json',
            Referer: 'https://www.cboe.com/',
            Origin: 'https://www.cboe.com',
          },
        },
        12000
      );
      if (resp.status === 404 || resp.status === 403) {
        res.status(404).json({
          error: `No hay cadena de opciones disponible en CBOE para "${rawSym}". Prueba con un ticker o ETF estadounidense (ej. AAPL, NVDA, AMD, SPY, TLT, VIX, SMH, IBIT).`,
        });
        return;
      }
      if (!resp.ok) {
        throw new Error(`CBOE HTTP ${resp.status}`);
      }
      rawData = (await resp.json()) as CboeOptionsPayload;
      setCached(rawCacheKey, rawData, 45_000);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'No se pudo obtener la cadena de opciones de CBOE.',
      });
      return;
    }
  }

  const d = rawData.data;
  const spotPrice = Number(d?.current_price ?? 0);
  const previousClose = Number(d?.prev_day_close ?? spotPrice);
  const changePercent = Number(
    d?.price_change_percent ?? (previousClose > 0 ? ((spotPrice - previousClose) / previousClose) * 100 : 0)
  );
  const rawOptions = d?.options ?? [];

  if (spotPrice <= 0 || rawOptions.length === 0) {
    res.status(404).json({ error: 'Cadena de opciones vacía para este activo.' });
    return;
  }

  // Parse all contracts
  interface ParsedContract {
    occ: string;
    exp: string;
    dte: number;
    type: 'CALL' | 'PUT';
    strike: number;
    vol: number;
    oi: number;
    bid: number;
    ask: number;
    last: number;
    iv: number;
    delta: number;
    gamma: number;
    gexM: number; // $M per 1% spot move
  }

  const parsed: ParsedContract[] = [];
  const expSet = new Set<string>();

  for (const row of rawOptions) {
    const info = parseOccSymbol(row.option);
    if (!info) continue;
    const dte = calcDte(info.exp);
    // Focus on active horizon up to 120 DTE for expiration selector sanity
    if (dte > 180) continue;
    const oi = Number(row.open_interest ?? 0);
    const vol = Number(row.volume ?? 0);
    const gamma = Number(row.gamma ?? 0);
    const delta = Number(row.delta ?? 0);
    const iv = Number(row.iv ?? 0);
    const bid = Number(row.bid ?? 0);
    const ask = Number(row.ask ?? 0);
    const last = Number(row.last_trade_price ?? 0) || (bid > 0 && ask > 0 ? (bid + ask) / 2 : 0);

    // Standard institutional GEX formula ($ per 1% spot move):
    // GEX = OI * Gamma * 100 * Spot^2 * 0.01  (calls +, puts - from dealer perspective assuming dealer short calls / long puts — or standard spotgamma sign)
    const sign = info.type === 'CALL' ? 1 : -1;
    const gexUsd = sign * oi * gamma * 100 * spotPrice * spotPrice * 0.01;
    const gexM = gexUsd / 1_000_000;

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
      gexM,
    });
  }

  const availableExpirations = Array.from(expSet).sort().slice(0, 14);
  const selectedExpiration =
    reqExp !== 'ALL' && availableExpirations.includes(reqExp) ? reqExp : 'ALL';

  // Build expiration term structure across near-term expirations
  const expBuckets = new Map<string, ParsedContract[]>();
  for (const c of parsed) {
    if (!availableExpirations.includes(c.exp)) continue;
    const list = expBuckets.get(c.exp) ?? [];
    list.push(c);
    expBuckets.set(c.exp, list);
  }

  const expirations: ExpirationSummary[] = availableExpirations.map((exp) => {
    const list = expBuckets.get(exp) ?? [];
    let callVol = 0,
      putVol = 0,
      callOi = 0,
      putOi = 0,
      netGex = 0;
    let atmIvSum = 0,
      atmIvCount = 0;
    for (const c of list) {
      if (c.type === 'CALL') {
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
      atmIv: atmIvCount > 0 ? Number(((atmIvSum / atmIvCount) * 100).toFixed(2)) : null,
      netGex: Number(netGex.toFixed(2)),
    };
  });

  // Filter for selected expiration (if ALL, aggregate nearest 45 DTE for crisp actionable intraday/swing GEX)
  const activeContracts =
    selectedExpiration === 'ALL'
      ? parsed.filter((c) => c.dte <= 60)
      : parsed.filter((c) => c.exp === selectedExpiration);

  // Aggregate by strike
  const strikeMap = new Map<
    number,
    {
      callGex: number;
      putGex: number;
      callOi: number;
      putOi: number;
      callVol: number;
      putVol: number;
      callIvSum: number;
      callIvN: number;
      putIvSum: number;
      putIvN: number;
    }
  >();

  let totalCallGexM = 0,
    totalPutGexM = 0,
    totalCallVol = 0,
    totalPutVol = 0,
    totalCallOi = 0,
    totalPutOi = 0,
    callPremiumUsd = 0,
    putPremiumUsd = 0;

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
      putIvN: 0,
    };

    if (c.type === 'CALL') {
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

  // Keep strikes within ±12% of spot for clear GEX visual profile (or ±15% for single exp)
  const pctBand = normalizedSym === '_SPX' || normalizedSym === '_NDX' ? 0.08 : 0.12;
  const allStrikesSorted = Array.from(strikeMap.entries())
    .sort((a, b) => a[0] - b[0]);

  let runningCumGex = 0;
  const strikes: StrikeExposure[] = allStrikesSorted
    .filter(([strike]) => Math.abs(strike - spotPrice) / spotPrice <= pctBand)
    .map(([strike, b]) => {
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
        avgCallIv: b.callIvN > 0 ? Number(((b.callIvSum / b.callIvN) * 100).toFixed(1)) : null,
        avgPutIv: b.putIvN > 0 ? Number(((b.putIvSum / b.putIvN) * 100).toFixed(1)) : null,
      };
    });

  // Compute Call Wall (max positive call GEX/OI), Put Wall (max negative put GEX/OI)
  let callWall: number | null = null;
  let maxCallGex = -Infinity;
  let putWall: number | null = null;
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

  // Approximate Gamma Flip (strike where cumulative Net GEX crosses zero near spot)
  let gammaFlip: number | null = null;
  let cumGex = 0;
  let prevCum = 0;
  let prevStrike = 0;
  let bestFlipDist = Infinity;
  for (const s of strikes) {
    prevCum = cumGex;
    cumGex += s.netGex;
    if (prevStrike > 0 && ((prevCum < 0 && cumGex >= 0) || (prevCum > 0 && cumGex <= 0))) {
      const dist = Math.abs(s.strike - spotPrice);
      if (dist < bestFlipDist) {
        bestFlipDist = dist;
        const frac = Math.abs(prevCum) / (Math.abs(prevCum) + Math.abs(cumGex) || 1);
        gammaFlip = Number((prevStrike + (s.strike - prevStrike) * frac).toFixed(2));
      }
    }
    prevStrike = s.strike;
  }

  // Build Strike × Expiration GEX Matrix (nearest 8 expirations, up to 24 strikes centered on Spot)
  const matrixExps = availableExpirations.slice(0, 8);
  const strikeTotalsForMatrix = new Map<number, number>();
  const cellMap = new Map<string, GexMatrixCell>();

  for (const c of parsed) {
    if (!matrixExps.includes(c.exp)) continue;
    if (Math.abs(c.strike - spotPrice) / spotPrice > (normalizedSym === '_SPX' || normalizedSym === '_NDX' ? 0.05 : 0.08)) {
      continue;
    }
    strikeTotalsForMatrix.set(c.strike, (strikeTotalsForMatrix.get(c.strike) ?? 0) + Math.abs(c.gexM));
    const key = `${c.strike}|${c.exp}`;
    const existing = cellMap.get(key) ?? { netGex: 0, callGex: 0, putGex: 0, callOi: 0, putOi: 0 };
    if (c.type === 'CALL') {
      existing.callGex += c.gexM;
      existing.callOi += c.oi;
    } else {
      existing.putGex += c.gexM;
      existing.putOi += c.oi;
    }
    existing.netGex += c.gexM;
    cellMap.set(key, existing);
  }

  // Pick top 22 strikes closest/most active around Spot, sorted descending (classic ladder view)
  const matrixStrikeList = Array.from(strikeTotalsForMatrix.entries())
    .sort((a, b) => Math.abs(a[0] - spotPrice) - Math.abs(b[0] - spotPrice))
    .slice(0, 26)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([strike]) => strike)
    .sort((a, b) => b - a);

  let maxAbsCellGex = 1;
  const matrixRows: GexMatrixRow[] = matrixStrikeList.map((strike) => {
    const cells: Record<string, GexMatrixCell> = {};
    let totalNetGex = 0;
    for (const exp of matrixExps) {
      const cell = cellMap.get(`${strike}|${exp}`);
      if (cell) {
        const rounded: GexMatrixCell = {
          netGex: Number(cell.netGex.toFixed(1)),
          callGex: Number(cell.callGex.toFixed(1)),
          putGex: Number(cell.putGex.toFixed(1)),
          callOi: cell.callOi,
          putOi: cell.putOi,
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
      distancePct: Number((((strike - spotPrice) / spotPrice) * 100).toFixed(2)),
      totalNetGex: Number(totalNetGex.toFixed(1)),
      cells,
    };
  });

  const gexMatrix: GexMatrix = {
    expirations: matrixExps.map((exp) => {
      const match = expirations.find((e) => e.expiration === exp);
      return {
        expiration: exp,
        dte: match?.dte ?? calcDte(exp),
        netGex: match?.netGex ?? 0,
      };
    }),
    rows: matrixRows,
    maxAbsCellGex: Number(maxAbsCellGex.toFixed(1)),
  };

  // Build Dealer Hedging Key Levels
  const hedgingLevels: DealerHedgingLevel[] = [];
  const addedStrikes = new Set<string>();
  const makeLevel = (
    strike: number,
    role: DealerHedgingLevel['role'],
    netGex: number,
    callGex: number,
    putGex: number,
    polarity: DealerHedgingLevel['polarity'],
    hedgingBehavior: string
  ) => {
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
      distancePct: Number((((strike - spotPrice) / spotPrice) * 100).toFixed(2)),
      hedgingBehavior,
      polarity,
    });
  };

  if (callWall !== null) {
    const cw = strikes.find((s) => s.strike === callWall);
    if (cw) {
      makeLevel(
        cw.strike,
        'Call Wall',
        cw.netGex,
        cw.callGex,
        cw.putGex,
        'positive',
        'Los dealers venden futuros/spot al subir hacia este strike para cubrir calls: suele frenar impulsos alcistas.'
      );
    }
  }
  if (gammaFlip !== null) {
    makeLevel(
      gammaFlip,
      'Gamma Flip',
      0,
      0,
      0,
      'flip',
      'Frontera crítica: por encima los creadores amortiguan rango (compran caídas); por debajo cubren a favor de la tendencia.'
    );
  }
  if (putWall !== null) {
    const pw = strikes.find((s) => s.strike === putWall);
    if (pw) {
      makeLevel(
        pw.strike,
        'Put Wall',
        pw.netGex,
        pw.callGex,
        pw.putGex,
        'negative',
        'Fuerte soporte estructural mientras se mantenga; perderlo obliga a ventas aceleradas de cobertura delta.'
      );
    }
  }

  // Add top 2 additional magnetic positive strikes & top 2 negative acceleration strikes
  const topPos = [...strikes]
    .filter((s) => s.netGex > 0 && s.strike !== callWall)
    .sort((a, b) => b.netGex - a.netGex)
    .slice(0, 2);
  for (const s of topPos) {
    makeLevel(
      s.strike,
      'Imán Gamma +',
      s.netGex,
      s.callGex,
      s.putGex,
      'positive',
      'Concentración secundaria de gamma larga: tiende a comprimir volatilidad intradía y atraer el cierre.'
    );
  }

  const topNeg = [...strikes]
    .filter((s) => s.netGex < 0 && s.strike !== putWall)
    .sort((a, b) => a.netGex - b.netGex)
    .slice(0, 2);
  for (const s of topNeg) {
    makeLevel(
      s.strike,
      'Acelerador Gamma −',
      s.netGex,
      s.callGex,
      s.putGex,
      'negative',
      'Zona de cobertura pro-cíclica: si el spot atraviesa este nivel los dealers amplifican el desplazamiento.'
    );
  }

  hedgingLevels.sort((a, b) => b.strike - a.strike);

  // Compute Max Pain across visible strikes
  let maxPain: number | null = null;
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

  // Unusual contracts ranked by volume & premium (Vol/OI >= 1.2 or high premium)
  const unusualContracts: UnusualContract[] = activeContracts
    .filter((c) => c.vol >= 200 && c.last >= 0.05)
    .map((c) => {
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
        moneynessPct: Number((((c.strike - spotPrice) / spotPrice) * 100).toFixed(2)),
      };
    })
    .sort((a, b) => b.premiumUsd - a.premiumUsd)
    .slice(0, 35);

  const netGexTotalM = totalCallGexM + totalPutGexM;
  const regime =
    netGexTotalM > 50 ? 'Gamma Positiva' : netGexTotalM < -50 ? 'Gamma Negativa' : 'Neutral';

  const snapshot: OptionsFlowSnapshot = {
    symbol: rawSym,
    resolvedSymbol: normalizedSym,
    spotPrice: Number(spotPrice.toFixed(2)),
    previousClose: Number(previousClose.toFixed(2)),
    changePercent: Number(changePercent.toFixed(2)),
    iv30: typeof d?.iv30 === 'number' ? Number(d.iv30.toFixed(2)) : null,
    selectedExpiration,
    availableExpirations,
    updatedAt: Date.now(),
    source: 'CBOE Delayed Quotes',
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
      callPremiumM: Number((callPremiumUsd / 1_000_000).toFixed(2)),
      putPremiumM: Number((putPremiumUsd / 1_000_000).toFixed(2)),
      regime,
    },
    strikes,
    expirations,
    gexMatrix,
    hedgingLevels,
    unusualContracts,
  };

  res.json(snapshot);
});

// Safe plain text sanitizer for RSS XML fields
function stripHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '#';
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return '#';
  }
  return '#';
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: false,
});

function oppositeDir(d: AssetReaction['direction']): AssetReaction['direction'] {
  if (d === 'up') return 'down';
  if (d === 'down') return 'up';
  return 'mixed';
}

function buildAssetReaction(
  asset: string,
  bias: NewsImpact['bias'],
  ctx: {
    hasFed: boolean;
    hasEcb: boolean;
    hasBoj: boolean;
    hasBoe: boolean;
    hasSnb: boolean;
    hasBoc: boolean;
    hasRba: boolean;
    hasRbnz: boolean;
    hasChina: boolean;
    hasOil: boolean;
    hasGeo: boolean;
    hasBank: boolean;
  }
): AssetReaction {
  const hawkishOrTight = bias === 'Presión tasas' || bias === 'Alcista USD / Tipos';
  const riskOn = bias === 'Alcista riesgo';
  const riskOff = bias === 'Bajista riesgo';

  const mk = (direction: AssetReaction['direction'], whatHappens: string): AssetReaction => ({
    asset,
    direction,
    ifOpposite: oppositeDir(direction),
    whatHappens,
  });

  switch (asset) {
    case 'DXY':
      if (hawkishOrTight) return mk('up', 'Se fortalece el dólar al subir tipos reales en EE. UU.; si se modera el tono, cae.');
      if (riskOn) return mk('down', 'Pierde fuerza al mejorar el apetito por riesgo y descontarse más liquidez global.');
      if (riskOff) return mk('up', 'Actúa como refugio de liquidez global; si cede el estrés, devuelve la subida.');
      return mk('mixed', 'Reacciona al diferencial de tipos frente a EUR/JPY; sube con datos duros en EE. UU.');

    case 'US10Y':
      if (hawkishOrTight) return mk('up', 'Sube el rendimiento exigido por el mercado; presiona valoraciones de bolsa growth.');
      if (riskOn) return mk('down', 'Cede rentabilidad al descontarse recortes de tipos o menor presión inflacionaria.');
      if (riskOff) return mk('down', 'Baja el rendimiento por compras defensivas de deuda pública estadounidense.');
      return mk('mixed', 'Oscila entre expectativas de inflación y demanda de refugio en deuda.');

    case 'TLT':
      if (hawkishOrTight) return mk('down', 'Cae el precio del bono largo porque suben las rentabilidades (relación inversa).');
      if (riskOn) return mk('up', 'Sube si la liquidez viene acompañada de menores expectativas de tipos largos.');
      if (riskOff) return mk('up', 'Sube por rotación de dinero hacia bonos del Tesoro como refugio seguro.');
      return mk('mixed', 'Sensible a la duración: sube si caen las yields y baja si repunta la inflación.');

    case 'SPY':
      if (hawkishOrTight) return mk('down', 'Presión en múltiplos del S&P 500 por coste de capital más alto y dólar fuerte.');
      if (riskOn) return mk('up', 'Favorece subidas en bolsa por mejores condiciones financieras y más liquidez.');
      if (riskOff) return mk('down', 'Ventas por reducción de riesgo y temor a desaceleración de beneficios.');
      return mk('mixed', 'Depende de si el mercado prioriza crecimiento económico o presión en tipos.');

    case 'QQQ':
      if (hawkishOrTight) return mk('down', 'Tecnología es muy sensible a tipos altos: se comprimen los múltiplos de crecimiento.');
      if (riskOn) return mk('up', 'Lidera rebotes cuando bajan los tipos reales y aumenta la liquidez.');
      if (riskOff) return mk('down', 'Sufre ventas en episodios de aversión al riesgo y aumento de volatilidad.');
      return mk('mixed', 'Sigue de cerca la dirección del US10Y: alivio en bonos suele impulsarlo.');

    case 'Oro':
      if (hawkishOrTight) return mk('down', 'Tipos reales más altos y dólar fuerte suelen frenarlo a corto plazo.');
      if (riskOn) return mk('up', 'Se beneficia de más liquidez y un dólar más débil.');
      if (riskOff || ctx.hasGeo) return mk('up', 'Demanda fuerte como activo refugio ante riesgo geopolítico o recesión.');
      return mk('mixed', 'Sube si cae el dólar o escala el miedo; cede si repuntan los tipos reales.');

    case 'VIX':
      if (riskOff || ctx.hasGeo) return mk('up', 'Sube la volatilidad implícita porque aumenta la demanda de puts de cobertura.');
      if (riskOn) return mk('down', 'Cae la volatilidad al relajarse la presión y reducirse la demanda de seguros.');
      if (hawkishOrTight) return mk('up', 'Repunta si la tensión en bonos obliga a cubrir carteras de renta variable.');
      return mk('mixed', 'Vigilar si cruza al alza niveles clave: confirma presión sobre la bolsa.');

    case 'EUR/USD':
      if (ctx.hasEcb && hawkishOrTight) return mk('up', 'Se aprecia el euro si el BCE suena más duro que la Fed o frena recortes.');
      if (ctx.hasEcb && riskOn) return mk('down', 'Cede el euro si el BCE señala recortes más rápidos o tono más flexible.');
      if (hawkishOrTight || riskOff) return mk('down', 'Sufre ante un dólar fuerte o tensión financiera global.');
      if (riskOn) return mk('up', 'Sube cuando cede el dólar y mejora el ciclo económico europeo.');
      return mk('mixed', 'Mide el pulso directo entre política del BCE y política de la Reserva Federal.');

    case 'DAX':
    case 'Euro Stoxx 50':
      if (hawkishOrTight) return mk('down', 'Tipos altos y menor liquidez frenan a la industria y exportadoras europeas.');
      if (riskOn) return mk('up', 'Impulsa sectores cíclicos europeos, banca e industriales.');
      if (riskOff) return mk('down', 'Presión vendedora en cíclicos europeos ante riesgo de frenazo.');
      return mk('mixed', 'Muy ligado al euro, energía y evolución de los rendimientos del Bund.');

    case 'Bund 10A':
      if (hawkishOrTight) return mk('up', 'Sube la rentabilidad del bono alemán por expectativas de tipos altos en la Eurozona.');
      if (riskOff || riskOn) return mk('down', 'Baja la rentabilidad por compras defensivas o expectativa de recortes del BCE.');
      return mk('mixed', 'Referencia de tipos en Europa; cuando su TIR sube, suele caer el precio del bono.');

    case 'USD/JPY':
      if (ctx.hasBoj && hawkishOrTight) return mk('down', 'El yen se fortalece (baja el par) si el BoJ endurece tipos o reduce compras.');
      if (riskOff) return mk('down', 'El yen sube como divisa refugio al deshacerse posiciones de carry trade.');
      if (hawkishOrTight) return mk('up', 'Sube el par si se amplía el diferencial de tipos a favor de EE. UU.');
      return mk('mixed', 'Crucial para vigilar el cierre de carry trade y la liquidez global en dólares.');

    case 'Nikkei 225':
      if (riskOff || (ctx.hasBoj && hawkishOrTight)) {
        return mk('down', 'Un yen más fuerte perjudica a exportadoras japonesas y frena al Nikkei.');
      }
      if (riskOn) return mk('up', 'Favorece a exportadoras y tecnológicas japonesas con volatilidad baja.');
      return mk('mixed', 'Se mueve de forma inversa al yen y en línea con el Nasdaq.');

    case 'JGB 10A':
      if (hawkishOrTight) return mk('up', 'Sube la TIR japonesa si el BoJ permite normalizar tipos.');
      if (riskOff) return mk('down', 'Baja la TIR por demanda de refugio doméstico.');
      return mk('mixed', 'Termómetro de si el Banco de Japón continúa retirando estímulos.');

    case 'GBP/USD':
      if (ctx.hasBoe && hawkishOrTight) return mk('up', 'La libra sube si el BoE mantiene tipos restrictivos por inflación persistente.');
      if (riskOn) return mk('up', 'Apoya a la libra frente al dólar por mejor apetito de riesgo.');
      if (riskOff || hawkishOrTight) return mk('down', 'Cede la libra frente al dólar en entornos de tensión o tipos altos en EE. UU.');
      return mk('mixed', 'Sigue la diferencia de expectativas entre BoE y Fed.');

    case 'FTSE 100':
      if (ctx.hasOil && !riskOff) return mk('up', 'Alto peso de energía y materias primas suele sostener al índice.');
      if (riskOff) return mk('down', 'Presión en banca y cíclicos pese al carácter defensivo relativo.');
      return mk('mixed', 'Una libra más débil suele amortiguar caídas de multinacionales británicas.');

    case 'Gilt 10A':
      if (hawkishOrTight) return mk('up', 'Sube el rendimiento del bono británico ante presión fiscal o de inflación.');
      return mk('down', 'Cede rentabilidad si el mercado anticipa recortes del Banco de Inglaterra.');

    case 'USD/CHF':
    case 'EUR/CHF':
      if (riskOff) return mk('down', 'El franco suizo se aprecia como refugio clásico y hace bajar el par.');
      if (ctx.hasSnb && hawkishOrTight) return mk('down', 'Un SNB menos flexible fortalece al franco suizo.');
      if (riskOn) return mk('up', 'Flujos salen del franco refugio hacia activos de mayor rendimiento.');
      return mk('mixed', 'Sensible al estrés europeo y a intervenciones del SNB.');

    case 'SMI':
      if (riskOff) return mk('down', 'Sufre menos que otros índices por peso defensivo, pero baja con estrés amplio.');
      if (riskOn) return mk('up', 'Acompaña el avance global aunque suele quedar algo atrás de tecnológicas.');
      return mk('mixed', 'Influido por el tipo de cambio del franco y farmacéuticas.');

    case 'USD/CAD':
      if (ctx.hasBoc && hawkishOrTight) return mk('down', 'El dólar canadiense se fortalece si el BoC se mantiene firme.');
      if (ctx.hasOil && !riskOff) return mk('down', 'Petróleo al alza apoya a Canadá (CAD fuerte, baja USD/CAD).');
      if (riskOff || hawkishOrTight) return mk('up', 'El USD se impone al CAD si cae el crudo o sube la aversión al riesgo.');
      return mk('mixed', 'Atento a la combinación de petróleo WTI y diferencial Fed–BoC.');

    case 'TSX':
      if (ctx.hasOil && !riskOff) return mk('up', 'Fuerte peso en energía y materiales impulsa al índice canadiense.');
      if (riskOff) return mk('down', 'Cae por presión en banca y materias primas.');
      return mk('mixed', 'Ligado al precio del crudo, oro y bancos canadienses.');

    case 'AUD/USD':
      if (ctx.hasChina && riskOn) return mk('up', 'Estímulos en China impulsan exportaciones australianas y al AUD.');
      if (ctx.hasRba && hawkishOrTight) return mk('up', 'Un RBA duro sostiene al dólar australiano.');
      if (riskOff) return mk('down', 'Divisa procíclica: suele caer cuando empeora el sentimiento global.');
      return mk('mixed', 'Proxy líquido de ciclo chino y materias primas industriales.');

    case 'ASX 200':
      if (riskOn || ctx.hasChina) return mk('up', 'Favorece a mineras y bancos australianos.');
      if (riskOff) return mk('down', 'Cae por exposición a materias primas y riesgo asiático.');
      return mk('mixed', 'Depende del pulso del mineral de hierro, cobre y bancos locales.');

    case 'NZD/USD':
      if (ctx.hasRbnz && hawkishOrTight) return mk('up', 'Un RBNZ restrictivo sostiene al dólar neozelandés.');
      if (riskOff) return mk('down', 'Cae en aversiones al riesgo por su perfil de beta alta.');
      if (riskOn) return mk('up', 'Sube cuando entra apetito por divisas cíclicas y carry.');
      return mk('mixed', 'Sensible a China, lácteos y expectativas de tipos del RBNZ.');

    case 'NZ50':
      if (hawkishOrTight) return mk('down', 'Tipos altos encarecen financiación y presionan al índice neozelandés.');
      return mk('up', 'Alivio en tipos impulsa valores de dividendo y mercado local.');

    case 'USD/CNY':
      if (ctx.hasChina && riskOn) return mk('down', 'Más confianza y estímulo en China tienden a apoyar al yuan (baja USD/CNY).');
      if (hawkishOrTight || riskOff) return mk('up', 'Presión de salida de capitales debilita al yuan frente al dólar.');
      return mk('mixed', 'Vigilado de cerca por la fijación diaria del PBoC.');

    case 'Cobre':
      if (riskOn || (ctx.hasChina && !riskOff)) return mk('up', 'Sube si mejora la expectativa industrial global o hay estímulo en China.');
      if (riskOff) return mk('down', 'Retrocede por temor a menor actividad manufacturera.');
      return mk('mixed', 'Barómetro rápido de crecimiento global y ciclo industrial.');

    case 'FXI/Shanghái':
      if (ctx.hasChina && riskOn) return mk('up', 'Estímulos fiscales o monetarios revalorizan bolsa china.');
      if (riskOff || ctx.hasGeo) return mk('down', 'Aranceles o tensión geopolítica frenan entradas en acciones chinas.');
      return mk('mixed', 'Responde sobre todo a señales concretas de liquidez del PBoC.');

    case 'WTI':
    case 'WTI (CL=F)':
      if (ctx.hasGeo) return mk('up', 'Riesgo de interrupción de suministro eleva la prima geopolítica del crudo.');
      if (riskOn) return mk('up', 'Mejor expectativa de demanda global sostiene el precio del barril.');
      if (riskOff) return mk('down', 'Temor a recesión reduce la demanda esperada de energía.');
      return mk('mixed', 'A su vez, subidas bruscas del crudo reavivan el miedo inflacionario.');

    case 'XLE':
      if (ctx.hasOil && !riskOff) return mk('up', 'Petroleras y refinerías capturan mayores márgenes con el crudo al alza.');
      if (riskOff) return mk('down', 'Sufre ventas si el mercado descuenta menor demanda energética.');
      return mk('mixed', 'Cobertura parcial cuando la inflación energética presiona al Nasdaq.');

    case 'BTC-USD':
    case 'ETH-USD':
      if (riskOn) return mk('up', 'Activos muy sensibles a liquidez global: aceleran con condiciones financieras holgadas.');
      if (riskOff || hawkishOrTight) return mk('down', 'Sufren cuando se drena liquidez, sube el DXY o aumenta la volatilidad.');
      return mk('mixed', 'Actúa como termómetro rápido de liquidez neta y apetito especulativo.');

    case 'XLF':
    case 'KRE':
      if (ctx.hasBank && riskOff) return mk('down', 'Temor a crédito o liquidez golpea directamente a bancos regionales y grandes.');
      if (riskOn) return mk('up', 'Mejora del crédito y curva normalizada favorecen márgenes bancarios.');
      return mk('mixed', 'Siguen la pendiente 10A−2A y la evolución de los diferenciales de crédito.');

    case 'HYG':
      if (riskOff || ctx.hasBank) return mk('down', 'Se amplían spreads de crédito: los inversores exigen más prima y cae el bono basura.');
      if (riskOn) return mk('up', 'Se comprimen spreads y entra dinero en crédito de mayor rendimiento.');
      return mk('mixed', 'Alerta temprana muy fiable antes de movimientos fuertes en bolsa.');

    case 'SOFR':
      if (ctx.hasBank || hawkishOrTight) return mk('up', 'Tensiones en liquidez repo empujan arriba el coste de financiación nocturno.');
      return mk('mixed', 'Debe mantenerse cerca de IORB; saltos bruscos delatan fricción en reservas.');

    case 'IWM':
      if (hawkishOrTight || riskOff) return mk('down', 'Las pequeñas empresas dependen más de crédito caro y ciclo doméstico.');
      if (riskOn) return mk('up', 'Se beneficia fuerte si bajan tipos y se reactiva la liquidez.');
      return mk('mixed', 'Muy sensible al coste real de financiación y al crédito HY.');

    default:
      if (riskOn) return mk('up', 'Favorecido en un entorno de mayor liquidez y apetito por riesgo.');
      if (riskOff || hawkishOrTight) return mk('down', 'Presionado si aumentan los tipos reales o cae el apetito por riesgo.');
      return mk('mixed', 'Seguir reacción conjunta de DXY y US10Y tras el titular.');
  }
}

function classifyNewsImpact(title: string, summary: string, sourceName: string): NewsImpact {
  const txt = `${title} ${summary} ${sourceName}`.toLowerCase();
  const assets = new Set<string>();
  const add = (...list: string[]) => list.forEach((a) => assets.add(a));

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
    hasBank: /bank|banco|credit|crédito|liquidity|liquidez|repo|sofr/.test(txt),
  };

  if (ctx.hasFed) add('DXY', 'US10Y', 'TLT', 'SPY', 'QQQ', 'Oro');
  if (ctx.hasEcb) add('EUR/USD', 'DAX', 'Euro Stoxx 50', 'Bund 10A');
  if (ctx.hasBoj) add('USD/JPY', 'Nikkei 225', 'JGB 10A', 'Oro');
  if (ctx.hasBoe) add('GBP/USD', 'FTSE 100', 'Gilt 10A');
  if (ctx.hasSnb) add('USD/CHF', 'EUR/CHF', 'SMI');
  if (ctx.hasBoc) add('USD/CAD', 'TSX', 'WTI');
  if (ctx.hasRba) add('AUD/USD', 'ASX 200', 'Cobre');
  if (ctx.hasRbnz) add('NZD/USD', 'NZ50');
  if (ctx.hasChina) add('USD/CNY', 'AUD/USD', 'Cobre', 'FXI/Shanghái');
  if (ctx.hasGeo) add('Oro', 'DXY', 'WTI', 'VIX', 'SPY');
  if (ctx.hasOil) add('WTI (CL=F)', 'XLE', 'USD/CAD', 'US10Y');
  if (ctx.hasCrypto) add('BTC-USD', 'ETH-USD', 'QQQ');
  if (ctx.hasBank) add('XLF', 'KRE', 'HYG', 'SOFR', 'SPY');

  let bias: NewsImpact['bias'] = 'Mixto';
  let meaning =
    'Titular con potencial de mover expectativas de tipos, divisas y prima de riesgo según cómo lo interprete el mercado de bonos.';
  let upImpact = 'Si endurece tipos o eleva riesgo: DXY/VIX ↑ · TLT y QQQ ↓';
  let downImpact = 'Si relaja tipos o mejora liquidez: SPY/QQQ/Oro ↑ · DXY ↓';

  if (/inflation|ipc|\bcpi\b|pce|yield|bonos|rates|tipos|hawkish|hike|subida|tariff|arancel/.test(txt)) {
    bias = 'Presión tasas';
    meaning =
      'Impacta directamente el descuento de tipos de interés, los bonos soberanos y el coste de financiación global.';
    upImpact = 'Lectura más caliente / hawkish: Yields ↑ · Divisa local ↑ · QQQ/TLT/Oro presión bajista';
    downImpact = 'Lectura más fría / alivio: Yields ↓ · TLT, QQQ, SPY y Oro ↑';
    if (assets.size === 0) add('US10Y', 'TLT', 'DXY', 'QQQ', 'Oro');
  } else if (/cut|recorte|dovish|stimulus|estímulo|easing|qe|liquidez|liquidity/.test(txt)) {
    bias = 'Alcista riesgo';
    meaning =
      'Sugiere condiciones financieras más holgadas o apoyo de liquidez, favorable para múltiplos de renta variable y activos reales.';
    upImpact = 'Confirmación de recortes o estímulo: SPY/QQQ/BTC ↑ · Oro ↑ · Yields ↓ · Divisa local ↓';
    downImpact = 'Retraso o decepción: Yields ↑ · DXY ↑ · retroceso en bolsa y metales';
    if (assets.size === 0) add('SPY', 'QQQ', 'BTC-USD', 'Oro', 'TLT');
  } else if (/recession|recesión|slowdown|layoff|unemployment|paro|default|crisis|war|guerra|selloff/.test(txt)) {
    bias = 'Bajista riesgo';
    meaning =
      'Eleva la demanda de activos refugio y cobertura de volatilidad; el mercado vigila si fuerza recortes de bancos centrales.';
    upImpact = 'Si escala el estrés: VIX ↑ · Oro/JPY/CHF/USD ↑ · Bonos largos ↑ · HYG/IWM/SPY ↓';
    downImpact = 'Si se modera el temor: VIX ↓ · rebote en SPY, IWM y crédito HYG';
    if (assets.size === 0) add('VIX', 'Oro', 'DXY', 'HYG', 'SPY');
  } else if (/dollar|dólar|dxy|treasury|tesoro|debt|deuda|deficit|déficit/.test(txt)) {
    bias = 'Alcista USD / Tipos';
    meaning =
      'Afecta la liquidez global en dólares y la prima de plazo que exigen los inversores en la curva de deuda soberana.';
    upImpact = 'USD o yields más altos: EUR/USD, Oro y materias primas presionadas · QQQ sensible';
    downImpact = 'USD y yields cediendo: alivio global para Oro, BTC, emergentes y bolsa';
    if (assets.size === 0) add('DXY', 'US10Y', 'Oro', 'EUR/USD');
  }

  if (assets.size === 0) {
    add('SPY', 'DXY', 'US10Y', 'Oro');
  }

  const affectedAssets = Array.from(assets).slice(0, 6);
  const assetReactions = affectedAssets.map((a) => buildAssetReaction(a, bias, ctx));

  return {
    affectedAssets,
    bias,
    meaning,
    upImpact,
    downImpact,
    assetReactions,
  };
}

async function fetchRssItems(
  url: string,
  sourceName: string,
  category: NewsItem['category'],
  maxItems = 10
): Promise<NewsItem[]> {
  try {
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } }, 8000);
    if (!resp.ok) return [];
    const xml = await resp.text();
    const doc = xmlParser.parse(xml) as {
      rss?: { channel?: { item?: unknown } };
      feed?: { entry?: unknown };
    };

    const rawList = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
    const items = Array.isArray(rawList) ? rawList : [rawList];

    return items
      .slice(0, maxItems)
      .map((item, idx) => {
        const obj = item as Record<string, unknown>;
        const title = stripHtml(typeof obj.title === 'object' ? (obj.title as { '#text'?: string })['#text'] : obj.title);
        let linkVal = obj.link;
        if (typeof linkVal === 'object' && linkVal !== null) {
          linkVal = (linkVal as { '@_href'?: string })['@_href'] ?? '';
        }
        const link = safeHttpUrl(linkVal);
        const pubRaw = String(obj.pubDate ?? obj.updated ?? obj.published ?? '');
        const parsedTs = Date.parse(pubRaw);
        const timestamp = Number.isFinite(parsedTs) ? parsedTs : Date.now() - idx * 60_000;
        const summary = stripHtml(obj.description ?? obj.summary ?? '');
        return {
          id: `${sourceName}-${idx}-${timestamp}`,
          title,
          source: sourceName,
          category,
          link,
          pubDate: new Date(timestamp).toISOString(),
          timestamp,
          summary,
          impact: classifyNewsImpact(title, summary, sourceName),
        };
      })
      .filter((i) => i.title.length > 3);
  } catch {
    return [];
  }
}

// API 4: Macro Calendar (ForexFactory weekly JSON)
app.get('/api/calendar', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'macro:calendar';
  if (!force) {
    const cached = getCached<{ events: CalendarEvent[]; updatedAt: number }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const resp = await fetchWithTimeout(
      'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
      { headers: { Accept: 'application/json' } },
      8000
    );
    if (!resp.ok) throw new Error(`Calendar HTTP ${resp.status}`);
    const rows = (await resp.json()) as Array<{
      title?: string;
      country?: string;
      date?: string;
      impact?: string;
      forecast?: string;
      previous?: string;
      actual?: string;
    }>;

    const events: CalendarEvent[] = rows
      .filter((r) => r.title && r.date)
      .map((r, i) => {
        const imp = String(r.impact ?? 'Low');
        const impact: CalendarEvent['impact'] =
          imp === 'High' || imp === 'Medium' || imp === 'Holiday' ? imp : 'Low';
        return {
          id: `${r.country ?? 'GLB'}-${i}-${r.date}`,
          title: String(r.title).trim(),
          country: String(r.country ?? '').trim(),
          date: String(r.date).trim(),
          impact,
          forecast: String(r.forecast ?? '').trim(),
          previous: String(r.previous ?? '').trim(),
          actual: r.actual ? String(r.actual).trim() : undefined,
        };
      })
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

    const payload = { events, updatedAt: Date.now() };
    setCached(cacheKey, payload, 5 * 60_000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Error cargando calendario macro.' });
  }
});

// API 5: Central Bank & Macro News (100% castellano)
app.get('/api/news', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'macro:news:es';
  if (!force) {
    const cached = getCached<{ items: NewsItem[]; updatedAt: number }>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  const [cbEs, macroEs, policyEs, marketsEs, expansionEs, cincoDiasEs] = await Promise.all([
    fetchRssItems(
      'https://news.google.com/rss/search?q=%28%22Reserva+Federal%22+OR+%22BCE%22+OR+%22Banco+de+Jap%C3%B3n%22+OR+%22Banco+de+Inglaterra%22+OR+Powell+OR+Lagarde%29+%28tipos+OR+inter%C3%A9s+OR+inflaci%C3%B3n+OR+mercados+OR+bolsa+OR+bonos%29&hl=es&gl=ES&ceid=ES:es',
      'Bancos Centrales',
      'Bancos Centrales',
      12
    ),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%28inflaci%C3%B3n+OR+IPC+OR+%22tipos+de+inter%C3%A9s%22+OR+%22bonos+del+Tesoro%22+OR+empleo+OR+recesi%C3%B3n%29+%28EEUU+OR+%22Estados+Unidos%22+OR+eurozona+OR+Fed+OR+BCE+OR+mercado%29&hl=es&gl=ES&ceid=ES:es',
      'Macro ES',
      'Macro',
      12
    ),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%28aranceles+OR+%22pol%C3%ADtica+monetaria%22+OR+%22deuda+p%C3%BAblica%22+OR+%22d%C3%A9ficit+fiscal%22+OR+liquidez%29+%28econom%C3%ADa+OR+mercados+OR+bonos+OR+Trump+OR+EEUU+OR+China%29&hl=es&gl=ES&ceid=ES:es',
      'Política y Deuda',
      'Política',
      10
    ),
    fetchRssItems(
      'https://news.google.com/rss/search?q=%22Wall+Street%22+OR+%22S%26P+500%22+OR+Nasdaq+OR+%22petr%C3%B3leo+Brent%22+OR+%22precio+del+oro%22+OR+EUR%2FUSD+OR+%22tipo+de+cambio%22&hl=es&gl=ES&ceid=ES:es',
      'Mercados ES',
      'Mercados',
      12
    ),
    fetchRssItems('https://e00-expansion.uecdn.es/rss/mercados.xml', 'Expansión', 'Mercados', 12),
    fetchRssItems(
      'https://feeds.elpais.com/mrss-s/pages/ep/site/cincodias.elpais.com/portada',
      'Cinco Días',
      'Macro',
      10
    ),
  ]);

  const noiseRe =
    /\b(yincana|navidad|autobild|euro\s?[567]|fútbol|liga|real madrid|barça|película|serie|receta|horóscopo|lotería|sorteo|conciertos|moda|ciberataques|efectivo en casa|billetes nuevos)\b/i;

  const seen = new Set<string>();
  const items = [...cbEs, ...macroEs, ...policyEs, ...marketsEs, ...expansionEs, ...cincoDiasEs]
    .filter((i) => {
      if (noiseRe.test(i.title)) return false;
      const k = i.title.toLowerCase().slice(0, 48);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 48);

  const payload = { items, updatedAt: Date.now() };
  setCached(cacheKey, payload, 2 * 60_000);
  res.json(payload);
});

// API 6: Off-Exchange Dark Pool / FINRA RegSHO Daily Short Volume + 1M Volume Profile Nodes
const DARKPOOL_UNIVERSE: Array<{ symbol: string; label: string }> = [
  { symbol: 'SPY', label: 'S&P 500 ETF' },
  { symbol: 'QQQ', label: 'Nasdaq 100 ETF' },
  { symbol: 'IWM', label: 'Russell 2000 ETF' },
  { symbol: 'DIA', label: 'Dow Jones ETF' },
  { symbol: 'TLT', label: 'Tesoro +20A' },
  { symbol: 'HYG', label: 'High Yield Corp' },
  { symbol: 'GLD', label: 'Oro ETF' },
  { symbol: 'NVDA', label: 'Nvidia' },
  { symbol: 'AAPL', label: 'Apple' },
  { symbol: 'MSFT', label: 'Microsoft' },
  { symbol: 'TSLA', label: 'Tesla' },
  { symbol: 'META', label: 'Meta' },
  { symbol: 'AMZN', label: 'Amazon' },
  { symbol: 'XLK', label: 'Tecnología' },
  { symbol: 'XLF', label: 'Financiero' },
  { symbol: 'XLE', label: 'Energía' },
  { symbol: 'XLV', label: 'Salud' },
];

const DARKPOOL_SET = new Set(DARKPOOL_UNIVERSE.map((d) => d.symbol));

function getRecentWeekdayStrings(count = 10): string[] {
  const out: string[] = [];
  const d = new Date();
  while (out.length < count) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      out.push(`${y}${m}${dd}`);
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

interface FinraDailyRecord {
  date: string;
  symbol: string;
  shortVolume: number;
  shortExemptVolume: number;
  totalVolume: number;
}

async function fetchFinraDay(yyyymmdd: string): Promise<Map<string, FinraDailyRecord> | null> {
  const key = `finra:cnms:${yyyymmdd}`;
  const cached = getCached<Map<string, FinraDailyRecord>>(key);
  if (cached) return cached;

  const url = `https://cdn.finra.org/equity/regsho/daily/CNMSshvol${yyyymmdd}.txt`;
  try {
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'text/plain' } }, 8000, false);
    if (!resp.ok) return null;
    const text = await resp.text();
    const map = new Map<string, FinraDailyRecord>();
    const lines = text.split('\n');
    const fmtDate = `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split('|');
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
      setCached(key, map, 60 * 60_000);
      return map;
    }
    return null;
  } catch {
    return null;
  }
}

async function computeVolumeProfile(
  symbol: string
): Promise<{
  spotPrice: number | null;
  pocPrice: number | null;
  keyVolumeNodes: Array<{ price: number; volumeSharePct: number; distancePct: number }>;
}> {
  try {
    const res = await fetchYahooChart(symbol, '1mo', '60m');
    const q = res?.indicators?.quote?.[0];
    const highs = q?.high ?? [];
    const lows = q?.low ?? [];
    const closes = q?.close ?? [];
    const vols = q?.volume ?? [];

    let minP = Infinity;
    let maxP = -Infinity;
    let totalVol = 0;
    const bars: Array<{ typical: number; vol: number }> = [];

    for (let i = 0; i < closes.length; i++) {
      const c = closes[i];
      const v = vols[i];
      if (typeof c !== 'number' || typeof v !== 'number' || !Number.isFinite(c) || v <= 0) continue;
      const h = typeof highs[i] === 'number' ? highs[i]! : c;
      const l = typeof lows[i] === 'number' ? lows[i]! : c;
      const typical = (h + l + c) / 3;
      if (typical < minP) minP = typical;
      if (typical > maxP) maxP = typical;
      totalVol += v;
      bars.push({ typical, vol: v });
    }

    const spotPrice =
      typeof res?.meta?.regularMarketPrice === 'number'
        ? Number(res.meta.regularMarketPrice.toFixed(2))
        : closes.filter((x): x is number => typeof x === 'number').pop() ?? null;

    if (bars.length < 5 || totalVol <= 0 || !spotPrice || maxP <= minP) {
      return { spotPrice, pocPrice: null, keyVolumeNodes: [] };
    }

    const bins = 24;
    const step = (maxP - minP) / bins;
    const hist = new Array<number>(bins).fill(0);
    for (const b of bars) {
      const idx = Math.min(bins - 1, Math.max(0, Math.floor((b.typical - minP) / step)));
      hist[idx] += b.vol;
    }

    const ranked = hist
      .map((vol, i) => ({
        price: Number((minP + (i + 0.5) * step).toFixed(2)),
        volumeSharePct: Number(((vol / totalVol) * 100).toFixed(1)),
        distancePct: Number((((minP + (i + 0.5) * step - spotPrice) / spotPrice) * 100).toFixed(2)),
      }))
      .sort((a, b) => b.volumeSharePct - a.volumeSharePct)
      .slice(0, 4);

    return {
      spotPrice,
      pocPrice: ranked[0]?.price ?? null,
      keyVolumeNodes: ranked,
    };
  } catch {
    return { spotPrice: null, pocPrice: null, keyVolumeNodes: [] };
  }
}

app.get('/api/darkpool', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'darkpool:snapshot';
  if (!force) {
    const cached = getCached<DarkPoolSnapshot>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const candidateDates = getRecentWeekdayStrings(10);
    const dayResults = await runWithConcurrency(candidateDates, 4, (d) => fetchFinraDay(d));
    const validDays = dayResults
      .filter((m): m is Map<string, FinraDailyRecord> => m !== null && m.size > 0)
      .slice(0, 5)
      .reverse(); // chronological oldest -> newest

    if (validDays.length === 0) {
      res.status(502).json({ error: 'FINRA RegSHO no devolvió archivos recientes.' });
      return;
    }

    const datesFetched = validDays.map((m) => Array.from(m.values())[0].date);
    const latestDate = datesFetched[datesFetched.length - 1];

    const profiles = await runWithConcurrency(DARKPOOL_UNIVERSE, 6, (item) =>
      computeVolumeProfile(item.symbol)
    );

    const tickers: DarkPoolTickerRow[] = DARKPOOL_UNIVERSE.map((item, idx) => {
      const history: DarkPoolTickerRow['history'] = [];
      for (const dayMap of validDays) {
        const rec = dayMap.get(item.symbol);
        if (rec) {
          history.push({
            date: rec.date,
            shortRatioPct: Number(((rec.shortVolume / rec.totalVolume) * 100).toFixed(2)),
            shortVolume: Math.round(rec.shortVolume),
            totalVolume: Math.round(rec.totalVolume),
          });
        }
      }
      const latestRec = validDays[validDays.length - 1].get(item.symbol);
      const latestHist = history[history.length - 1];
      const prevHist = history.length >= 2 ? history[history.length - 2] : null;
      const avg5d =
        history.length > 0
          ? Number((history.reduce((acc, h) => acc + h.shortRatioPct, 0) / history.length).toFixed(2))
          : 0;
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
        shortRatioDeltaPct:
          latestHist && prevHist
            ? Number((latestHist.shortRatioPct - prevHist.shortRatioPct).toFixed(2))
            : null,
        avg5dShortRatioPct: avg5d,
        history,
        pocPrice: prof.pocPrice,
        keyVolumeNodes: prof.keyVolumeNodes,
        spotPrice: prof.spotPrice,
      };
    }).filter((t) => t.totalVolume > 0);

    const snapshot: DarkPoolSnapshot = {
      updatedAt: Date.now(),
      latestDate,
      datesFetched,
      source: 'FINRA RegSHO (CNMS) + Perfil de Volumen 1M',
      tickers,
    };

    setCached(cacheKey, snapshot, 5 * 60_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Error consultando FINRA Dark Pool.' });
  }
});

// API 7: Sector Options Rotation (inspired by offlit.io sector options skew briefing)
const SECTOR_ETFS: Array<{ symbol: string; sector: string; group: 'Cíclico' | 'Defensivo' }> = [
  { symbol: 'XLK', sector: 'Tecnología', group: 'Cíclico' },
  { symbol: 'XLF', sector: 'Financiero', group: 'Cíclico' },
  { symbol: 'XLI', sector: 'Industrial', group: 'Cíclico' },
  { symbol: 'XLY', sector: 'Consumo Discrecional', group: 'Cíclico' },
  { symbol: 'XLE', sector: 'Energía', group: 'Cíclico' },
  { symbol: 'XLV', sector: 'Salud', group: 'Defensivo' },
  { symbol: 'XLP', sector: 'Consumo Básico', group: 'Defensivo' },
  { symbol: 'XLU', sector: 'Utilities', group: 'Defensivo' },
];

async function fetchSectorOptionSummary(meta: {
  symbol: string;
  sector: string;
  group: 'Cíclico' | 'Defensivo';
}): Promise<SectorOptionsFlowRow | null> {
  try {
    const url = `https://cdn.cboe.com/api/global/delayed_quotes/options/${meta.symbol}.json`;
    const resp = await fetchWithTimeout(
      url,
      {
        headers: {
          Accept: 'application/json',
          Referer: 'https://www.cboe.com/',
          Origin: 'https://www.cboe.com',
        },
      },
      10000
    );
    if (!resp.ok) return null;
    const payload = (await resp.json()) as CboeOptionsPayload;
    const d = payload.data;
    const spot = Number(d?.current_price ?? 0);
    if (spot <= 0 || !d?.options?.length) return null;

    let callPrem = 0,
      putPrem = 0,
      callVol = 0,
      putVol = 0,
      netGexM = 0;
    const callByStrike = new Map<number, number>();
    const putByStrike = new Map<number, number>();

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
      const gexM = ((info.type === 'CALL' ? 1 : -1) * oi * gamma * 100 * spot * spot * 0.01) / 1_000_000;
      netGexM += gexM;

      if (info.type === 'CALL') {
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
    const netFlowM = (callPrem - putPrem) / 1_000_000;
    const skewPct = totalPrem > 0 ? ((callPrem - putPrem) / totalPrem) * 100 : 0;

    return {
      symbol: meta.symbol,
      sector: meta.sector,
      group: meta.group,
      spotPrice: Number(spot.toFixed(2)),
      changePercent: Number((d.price_change_percent ?? 0).toFixed(2)),
      iv30: typeof d.iv30 === 'number' ? Number(d.iv30.toFixed(2)) : null,
      callPremiumM: Number((callPrem / 1_000_000).toFixed(2)),
      putPremiumM: Number((putPrem / 1_000_000).toFixed(2)),
      netFlowM: Number(netFlowM.toFixed(2)),
      flowSkewPct: Number(skewPct.toFixed(1)),
      pcVolRatio: callVol > 0 ? Number((putVol / callVol).toFixed(2)) : 0,
      netGexM: Number(netGexM.toFixed(1)),
      callWall,
      putWall,
    };
  } catch {
    return null;
  }
}

app.get('/api/sector-flow', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'options:sector-flow';
  if (!force) {
    const cached = getCached<SectorFlowSnapshot>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  const results = await runWithConcurrency(SECTOR_ETFS, 4, fetchSectorOptionSummary);
  const sectors = results
    .filter((r): r is SectorOptionsFlowRow => r !== null)
    .sort((a, b) => b.flowSkewPct - a.flowSkewPct);

  const cyclicalNetFlowM = Number(
    sectors
      .filter((s) => s.group === 'Cíclico')
      .reduce((acc, s) => acc + s.netFlowM, 0)
      .toFixed(2)
  );
  const defensiveNetFlowM = Number(
    sectors
      .filter((s) => s.group === 'Defensivo')
      .reduce((acc, s) => acc + s.netFlowM, 0)
      .toFixed(2)
  );
  const diff = cyclicalNetFlowM - defensiveNetFlowM;
  const rotationBias: SectorFlowSnapshot['rotationBias'] =
    diff > 5 ? 'Rotación a Cíclicos' : diff < -5 ? 'Rotación a Defensivos' : 'Equilibrado';

  const snapshot: SectorFlowSnapshot = {
    updatedAt: Date.now(),
    source: 'CBOE Delayed Quotes (8 ETFs Sectoriales SPDR)',
    cyclicalNetFlowM,
    defensiveNetFlowM,
    rotationBias,
    sectors,
  };
  if (sectors.length > 0) {
    setCached(cacheKey, snapshot, 90_000);
  }
  res.json(snapshot);
});

// API 8: Global Macro & Policy Spider Radar — 10 Economies (World Bank + FRED + Yahoo 6M)
const RADAR_WB_COUNTRIES = 'USA;EMU;DEU;CAN;CHN;JPN;CHE;NZL;AUS;GBR';

function clampScore(val: number, min: number, max: number, invert = false): number {
  const norm = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
  return Math.round((invert ? 1 - norm : norm) * 100);
}

async function fetchWorldBankIndicator(
  indicator: string,
  minYear = 2020
): Promise<Map<string, { value: number; date: string }>> {
  const key = `wb10:${indicator}:${minYear}`;
  const cached = getCached<Map<string, { value: number; date: string }>>(key);
  if (cached) return cached;
  const out = new Map<string, { value: number; date: string }>();
  try {
    const url = `https://api.worldbank.org/v2/country/${RADAR_WB_COUNTRIES}/indicator/${encodeURIComponent(indicator)}?format=json&mrnev=1&per_page=100`;
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 10000, false);
    if (!resp.ok) return out;
    const json = (await resp.json()) as unknown[];
    const rows = Array.isArray(json[1])
      ? (json[1] as Array<{ countryiso3code?: string; value?: number | null; date?: string }>)
      : [];
    for (const r of rows) {
      const yearNum = Number.parseInt(String(r.date ?? '0'), 10);
      if (
        r.countryiso3code &&
        typeof r.value === 'number' &&
        Number.isFinite(r.value) &&
        (!Number.isFinite(yearNum) || yearNum >= minYear)
      ) {
        out.set(r.countryiso3code, { value: r.value, date: String(r.date ?? '') });
      }
    }
    if (out.size > 0) setCached(key, out, 60 * 60_000);
  } catch {
    // leave empty map
  }
  return out;
}

async function fetch6mReturn(symbol: string): Promise<number | null> {
  try {
    const res = await fetchYahooChart(symbol, '6mo', '1d');
    const closes = (res?.indicators?.quote?.[0]?.close ?? []).filter(
      (x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0
    );
    if (closes.length < 2) return null;
    const first = closes[0];
    const last = closes[closes.length - 1];
    return Number((((last - first) / first) * 100).toFixed(2));
  } catch {
    return null;
  }
}

app.get('/api/radar', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'macro:global-radar:v2';
  if (!force) {
    const cached = getCached<GlobalRadarSnapshot>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  const now = new Date();
  const start2y = isoDaysAgo(now, 740);

  const safeFredLatest = async (id: string): Promise<FredPoint | null> => {
    try {
      const series = await fetchFredSeries(id, start2y);
      return getLatest(series);
    } catch {
      return null;
    }
  };

  // 10 World Bank indicators across 10 economies (filter out stale pre-2020 values)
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
    m2Map,
  ] = await Promise.all([
    fetchWorldBankIndicator('NY.GDP.MKTP.KD.ZG', 2021),
    fetchWorldBankIndicator('FP.CPI.TOTL.ZG', 2021),
    fetchWorldBankIndicator('SL.UEM.TOTL.ZS', 2021),
    fetchWorldBankIndicator('BN.CAB.XOKA.GD.ZS', 2021),
    fetchWorldBankIndicator('GC.NLD.TOTL.GD.ZS', 2020),
    fetchWorldBankIndicator('GC.DOD.TOTL.GD.ZS', 2020),
    fetchWorldBankIndicator('NE.EXP.GNFS.ZS', 2021),
    fetchWorldBankIndicator('NE.CON.PRVT.ZS', 2021),
    fetchWorldBankIndicator('NY.GNS.ICTR.ZS', 2021),
    fetchWorldBankIndicator('FM.LBL.BMNY.ZG', 2020),
  ]);

  // 28 FRED series: policy/overnight + 10Y sovereign yields + 3M interbank/T-bill rates
  const fredIds = [
    // Policy / Overnight (0..8)
    'EFFR',
    'ECBDFR',
    'IRSTCI01CAM156N',
    'IRSTCI01CNM156N',
    'IRSTCI01JPM156N',
    'IRSTCI01CHM156N',
    'IRSTCI01NZM156N',
    'IRSTCI01AUM156N',
    'IRSTCI01GBM156N',
    // 10Y Sovereign Yields (9..17)
    'DGS10',
    'IRLTLT01EZM156N',
    'IRLTLT01DEM156N',
    'IRLTLT01CAM156N',
    'IRLTLT01JPM156N',
    'IRLTLT01CHM156N',
    'IRLTLT01NZM156N',
    'IRLTLT01AUM156N',
    'IRLTLT01GBM156N',
    // 3M Interbank / T-Bill (18..27)
    'DGS3MO',
    'IR3TIB01EZM156N',
    'IR3TIB01DEM156N',
    'IR3TIB01CAM156N',
    'IR3TIB01CNM156N',
    'IR3TIB01JPM156N',
    'IR3TIB01CHM156N',
    'IR3TIB01NZM156N',
    'IR3TIB01AUM156N',
    'IR3TIB01GBM156N',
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
    gb3mP,
  ] = fredVals;

  // Yahoo Finance 6M Equity & FX momentum (19 series)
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
    gbp6m,
  ] = await Promise.all([
    fetch6mReturn('^GSPC'),
    fetch6mReturn('^STOXX50E'),
    fetch6mReturn('^GDAXI'),
    fetch6mReturn('^GSPTSE'),
    fetch6mReturn('000001.SS'),
    fetch6mReturn('^N225'),
    fetch6mReturn('^SSMI'),
    fetch6mReturn('^NZ50'),
    fetch6mReturn('^AXJO'),
    fetch6mReturn('^FTSE'),
    fetch6mReturn('DX-Y.NYB'),
    fetch6mReturn('EURUSD=X'),
    fetch6mReturn('CAD=X'),
    fetch6mReturn('CNY=X'),
    fetch6mReturn('USDJPY=X'),
    fetch6mReturn('CHF=X'),
    fetch6mReturn('NZDUSD=X'),
    fetch6mReturn('AUDUSD=X'),
    fetch6mReturn('GBPUSD=X'),
  ]);

  const invertPct = (v: number | null): number | null => (v !== null ? Number((-v).toFixed(2)) : null);
  const pickFreshestRate = (primary: FredPoint | null, fallback: FredPoint | null): FredPoint | null => {
    if (primary && fallback) {
      const py = Number.parseInt(primary.date.slice(0, 4), 10);
      const fy = Number.parseInt(fallback.date.slice(0, 4), 10);
      if (fy > py + 1) return fallback;
    }
    return primary ?? fallback;
  };

  const defs: Array<{
    code: EconomyRadarProfile['code'];
    name: string;
    shortName: string;
    color: string;
    currency: string;
    centralBank: string;
    equityIndex: string;
    policyRate: FredPoint | null;
    rate3m: FredPoint | null;
    yield10y: FredPoint | null;
    equity6m: number | null;
    fx6m: number | null;
  }> = [
    {
      code: 'USA',
      name: 'Estados Unidos',
      shortName: 'EE. UU.',
      color: '#3B82F6',
      currency: 'USD',
      centralBank: 'Fed',
      equityIndex: 'S&P 500',
      policyRate: effrP,
      rate3m: us3mP,
      yield10y: us10P,
      equity6m: spx6m,
      fx6m: dxy6m,
    },
    {
      code: 'EMU',
      name: 'Zona Euro',
      shortName: 'Zona Euro',
      color: '#10B981',
      currency: 'EUR',
      centralBank: 'BCE',
      equityIndex: 'Euro Stoxx 50',
      policyRate: ecbP,
      rate3m: eu3mP,
      yield10y: eu10P,
      equity6m: eu6m,
      fx6m: eur6m,
    },
    {
      code: 'DEU',
      name: 'Alemania',
      shortName: 'Alemania',
      color: '#14B8A6',
      currency: 'EUR',
      centralBank: 'BCE',
      equityIndex: 'DAX 40',
      policyRate: ecbP,
      rate3m: de3mP,
      yield10y: de10P,
      equity6m: de6m,
      fx6m: eur6m,
    },
    {
      code: 'CAN',
      name: 'Canadá',
      shortName: 'Canadá',
      color: '#F97316',
      currency: 'CAD',
      centralBank: 'BoC',
      equityIndex: 'TSX Composite',
      policyRate: canRateP,
      rate3m: ca3mP,
      yield10y: ca10P,
      equity6m: ca6m,
      fx6m: invertPct(cadUsd6m),
    },
    {
      code: 'CHN',
      name: 'China',
      shortName: 'China',
      color: '#EF4444',
      currency: 'CNY',
      centralBank: 'PBoC',
      equityIndex: 'Shanghái Comp.',
      policyRate: pickFreshestRate(chnRateP, cn3mP),
      rate3m: cn3mP,
      yield10y: null,
      equity6m: cn6m,
      fx6m: invertPct(cnyUsd6m),
    },
    {
      code: 'JPN',
      name: 'Japón',
      shortName: 'Japón',
      color: '#F59E0B',
      currency: 'JPY',
      centralBank: 'BoJ',
      equityIndex: 'Nikkei 225',
      policyRate: jpnRateP,
      rate3m: jp3mP,
      yield10y: jp10P,
      equity6m: jp6m,
      fx6m: invertPct(jpyUsd6m),
    },
    {
      code: 'CHE',
      name: 'Suiza',
      shortName: 'Suiza',
      color: '#EC4899',
      currency: 'CHF',
      centralBank: 'SNB',
      equityIndex: 'SMI',
      policyRate: cheRateP,
      rate3m: ch3mP,
      yield10y: ch10P,
      equity6m: ch6m,
      fx6m: invertPct(chfUsd6m),
    },
    {
      code: 'NZL',
      name: 'Nueva Zelanda',
      shortName: 'N. Zelanda',
      color: '#06B6D4',
      currency: 'NZD',
      centralBank: 'RBNZ',
      equityIndex: 'NZX 50',
      policyRate: pickFreshestRate(nzlRateP, nz3mP),
      rate3m: nz3mP,
      yield10y: nz10P,
      equity6m: nz6m,
      fx6m: nzd6m,
    },
    {
      code: 'AUS',
      name: 'Australia',
      shortName: 'Australia',
      color: '#84CC16',
      currency: 'AUD',
      centralBank: 'RBA',
      equityIndex: 'ASX 200',
      policyRate: ausRateP,
      rate3m: au3mP,
      yield10y: au10P,
      equity6m: au6m,
      fx6m: aud6m,
    },
    {
      code: 'GBR',
      name: 'Reino Unido',
      shortName: 'Reino Unido',
      color: '#8B5CF6',
      currency: 'GBP',
      centralBank: 'BoE',
      equityIndex: 'FTSE 100',
      policyRate: gbrRateP,
      rate3m: gb3mP,
      yield10y: gb10P,
      equity6m: gb6m,
      fx6m: gbp6m,
    },
  ];

  const economies: EconomyRadarProfile[] = defs.map((def) => {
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
    const realExPost =
      policyVal !== null && inflVal !== null ? Number((policyVal - inflVal).toFixed(2)) : null;
    const slope10y3m =
      y10Val !== null && r3mVal !== null ? Number((y10Val - r3mVal).toFixed(2)) : null;

    // Objective 0-100 normalization across standard global macro ranges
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
        gdpDate: gdp?.date ?? '',
        inflation: inflVal !== null ? Number(inflVal.toFixed(2)) : null,
        inflationDate: cpi?.date ?? '',
        unemployment: uem ? Number(uem.value.toFixed(2)) : null,
        unemploymentDate: uem?.date ?? '',
        currentAccountPctGdp: cab ? Number(cab.value.toFixed(2)) : null,
        currentAccountDate: cab?.date ?? '',
        fiscalBalancePctGdp: fisc ? Number(fisc.value.toFixed(2)) : null,
        fiscalDate: fisc?.date ?? '',
        debtPctGdp: debt ? Number(debt.value.toFixed(1)) : null,
        debtDate: debt?.date ?? '',
        exportsPctGdp: exp ? Number(exp.value.toFixed(1)) : null,
        exportsDate: exp?.date ?? '',
        consumptionPctGdp: cons ? Number(cons.value.toFixed(1)) : null,
        consumptionDate: cons?.date ?? '',
        savingsPctGdp: sav ? Number(sav.value.toFixed(1)) : null,
        savingsDate: sav?.date ?? '',
        moneySupplyGrowth: m2 ? Number(m2.value.toFixed(2)) : null,
        moneySupplyDate: m2?.date ?? '',
        policyRate: policyVal !== null ? Number(policyVal.toFixed(2)) : null,
        policyRateDate: def.policyRate?.date ?? '',
        rate3m: r3mVal !== null ? Number(r3mVal.toFixed(2)) : null,
        rate3mDate: def.rate3m?.date ?? '',
        yield10y: y10Val !== null ? Number(y10Val.toFixed(2)) : null,
        yield10yDate: def.yield10y?.date ?? '',
        slope10y3m,
        realRateExPost: realExPost,
        equityReturn6m: def.equity6m,
        fxReturn6m: def.fx6m,
      },
      macroScores: {
        crecimiento,
        inflacion,
        empleo,
        exterior,
        bolsa6m,
        liquidezM2,
      },
      policyScores: {
        restriccion,
        tipoReal,
        coste10a,
        margenRecorte,
        disciplinaFiscal,
        divisa6m,
      },
    };
  });

  const snapshot: GlobalRadarSnapshot = {
    updatedAt: Date.now(),
    sources: [
      'Banco Mundial (10 indicadores anuales, ≥2020)',
      'FRED (tipos oficiales, 3M, 10A y pendiente 10A−3M)',
      'Yahoo Finance (bolsa y FX 6M)',
    ],
    economies,
  };

  setCached(cacheKey, snapshot, 5 * 60_000);
  res.json(snapshot);
});

// API 9: Institutional Money Flow & 11-Sector Relative Rotation Tracker
interface SectorDef {
  etf: string;
  name: string;
  group: 'Cíclico' | 'Defensivo' | 'Mixto';
  stocks: string[];
}

const MONEY_FLOW_SECTORS: SectorDef[] = [
  {
    etf: 'XLK',
    name: 'Tecnología',
    group: 'Cíclico',
    stocks: ['AAPL', 'MSFT', 'NVDA', 'AVGO', 'AMD', 'INTC', 'MU', 'SMCI', 'QCOM', 'ADBE', 'PLTR', 'ORCL', 'CRM', 'TSM', 'ASML', 'AMAT', 'LRCX', 'NOW', 'CRWD', 'PANW'],
  },
  {
    etf: 'XLC',
    name: 'Comunicación',
    group: 'Cíclico',
    stocks: ['GOOGL', 'META', 'NFLX', 'DIS', 'T', 'VZ', 'TMUS', 'CMCSA'],
  },
  {
    etf: 'XLY',
    name: 'Consumo Discrecional',
    group: 'Cíclico',
    stocks: ['AMZN', 'TSLA', 'SBUX', 'HD', 'NKE', 'MCD', 'UBER', 'BABA', 'BKNG', 'ABNB', 'GM', 'LOW'],
  },
  {
    etf: 'XLP',
    name: 'Consumo Básico',
    group: 'Defensivo',
    stocks: ['COST', 'PEP', 'WMT', 'KO', 'PG', 'TGT', 'PM', 'MDLZ'],
  },
  {
    etf: 'XLF',
    name: 'Finanzas',
    group: 'Cíclico',
    stocks: ['JPM', 'BAC', 'GS', 'MS', 'WFC', 'C', 'V', 'COIN', 'HOOD', 'MSTR', 'MA', 'PYPL', 'AXP', 'SCHW'],
  },
  {
    etf: 'XLV',
    name: 'Salud',
    group: 'Defensivo',
    stocks: ['LLY', 'UNH', 'JNJ', 'PFE', 'MRK', 'ABBV', 'AMGN', 'GILD', 'VRTX', 'MRNA', 'ISRG'],
  },
  {
    etf: 'XLE',
    name: 'Energía',
    group: 'Mixto',
    stocks: ['XOM', 'CVX', 'OXY', 'SLB', 'COP', 'EOG', 'MPC', 'LNG'],
  },
  {
    etf: 'XLI',
    name: 'Industria y Defensa',
    group: 'Cíclico',
    stocks: ['BA', 'LMT', 'RTX', 'NOC', 'CAT', 'GE', 'RKLB', 'GD', 'LHX', 'HON', 'DE', 'UNP', 'DAL', 'UAL'],
  },
  {
    etf: 'XLB',
    name: 'Materiales y Oro',
    group: 'Cíclico',
    stocks: ['NEM', 'FCX', 'B', 'LIN', 'AA', 'NUE', 'AEM'],
  },
  {
    etf: 'XLU',
    name: 'Eléctricas y Energía Nuclear',
    group: 'Defensivo',
    stocks: ['NEE', 'VST', 'CEG', 'SO', 'DUK'],
  },
  {
    etf: 'XLRE',
    name: 'Inmobiliario (REITs)',
    group: 'Defensivo',
    stocks: ['AMT', 'PLD', 'O'],
  },
];

interface RawFlowMetrics {
  price: number;
  chg1dPct: number;
  chg5dPct: number;
  chg20dPct: number;
  dollarVolumeM: number;
  relVolume: number;
  cmf20: number;
  sparkline: number[];
}

function classifyQuadrant(rs20: number, rs5: number): RrgQuadrant {
  if (rs20 >= 0 && rs5 >= 0) return 'Liderando';
  if (rs20 < 0 && rs5 >= 0) return 'Mejorando';
  if (rs20 >= 0 && rs5 < 0) return 'Debilitando';
  return 'Rezagado';
}

async function fetchSymbolFlow(symbol: string): Promise<RawFlowMetrics | null> {
  try {
    const res = await fetchYahooChart(symbol, '1mo', '1d');
    const q = res?.indicators?.quote?.[0];
    if (!q) return null;
    const closesRaw = q.close ?? [];
    const highsRaw = q.high ?? [];
    const lowsRaw = q.low ?? [];
    const volsRaw = q.volume ?? [];

    const bars: Array<{ h: number; l: number; c: number; v: number }> = [];
    for (let i = 0; i < closesRaw.length; i++) {
      const c = closesRaw[i];
      if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
      const h = typeof highsRaw[i] === 'number' && Number.isFinite(highsRaw[i]!) ? highsRaw[i]! : c;
      const l = typeof lowsRaw[i] === 'number' && Number.isFinite(lowsRaw[i]!) ? lowsRaw[i]! : c;
      const v = typeof volsRaw[i] === 'number' && Number.isFinite(volsRaw[i]!) ? volsRaw[i]! : 0;
      bars.push({ h, l, c, v });
    }
    if (bars.length < 3) return null;

    const last = bars[bars.length - 1];
    const prev1 = bars[bars.length - 2];
    const prev5 = bars[Math.max(0, bars.length - 6)];
    const first = bars[0];

    const chg1dPct = prev1.c > 0 ? ((last.c - prev1.c) / prev1.c) * 100 : 0;
    const chg5dPct = prev5.c > 0 ? ((last.c - prev5.c) / prev5.c) * 100 : 0;
    const chg20dPct = first.c > 0 ? ((last.c - first.c) / first.c) * 100 : 0;

    // 20-day Chaikin Money Flow (real institutional accumulation/distribution pressure)
    let mfvSum = 0;
    let volSum = 0;
    for (const b of bars.slice(-20)) {
      const range = b.h - b.l;
      const mfm = range > 0 ? ((b.c - b.l) - (b.h - b.c)) / range : 0;
      mfvSum += mfm * b.v;
      volSum += b.v;
    }
    const cmf20 = volSum > 0 ? Math.max(-1, Math.min(1, mfvSum / volSum)) : 0;

    const avgVol = bars.length > 1
      ? bars.slice(0, -1).reduce((s, b) => s + b.v, 0) / (bars.length - 1)
      : last.v;
    const relVolume = avgVol > 0 ? last.v / avgVol : 1;
    const dollarVolumeM = (last.c * last.v) / 1_000_000;

    return {
      price: Number(last.c.toFixed(2)),
      chg1dPct: Number(chg1dPct.toFixed(2)),
      chg5dPct: Number(chg5dPct.toFixed(2)),
      chg20dPct: Number(chg20dPct.toFixed(2)),
      dollarVolumeM: Number(dollarVolumeM.toFixed(1)),
      relVolume: Number(relVolume.toFixed(2)),
      cmf20: Number(cmf20.toFixed(3)),
      sparkline: bars.slice(-10).map((b) => Number(b.c.toFixed(2))),
    };
  } catch {
    return null;
  }
}

app.get('/api/money-flow', async (req: Request, res: Response) => {
  const force = req.query.refresh === '1';
  const cacheKey = 'market:money-flow:v1';
  if (!force) {
    const cached = getCached<MoneyFlowSnapshot>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
  }

  try {
    const allSymbols = new Set<string>(['SPY']);
    for (const s of MONEY_FLOW_SECTORS) {
      allSymbols.add(s.etf);
      for (const st of s.stocks) allSymbols.add(st);
    }

    const symList = Array.from(allSymbols);
    const metricsList = await runWithConcurrency(symList, 14, fetchSymbolFlow);
    const bySym = new Map<string, RawFlowMetrics>();
    symList.forEach((sym, idx) => {
      const m = metricsList[idx];
      if (m) bySym.set(sym, m);
    });

    const spy = bySym.get('SPY');
    const spyChg1d = spy?.chg1dPct ?? 0;
    const spyChg5d = spy?.chg5dPct ?? 0;
    const spyChg20d = spy?.chg20dPct ?? 0;

    const allStocks: MoneyFlowStock[] = [];
    let totalDollarVolM = 0;

    const sectors: MoneyFlowSector[] = MONEY_FLOW_SECTORS.map((def) => {
      const etfM = bySym.get(def.etf);
      const stocks: MoneyFlowStock[] = [];
      let sumStockDollarVolM = 0;
      let up1d = 0;
      let up5d = 0;
      let up20d = 0;

      for (const ticker of def.stocks) {
        const m = bySym.get(ticker);
        if (!m) continue;
        const rs5 = Number((m.chg5dPct - spyChg5d).toFixed(2));
        const rs20 = Number((m.chg20dPct - spyChg20d).toFixed(2));
        const stObj: MoneyFlowStock = {
          symbol: ticker,
          sectorEtf: def.etf,
          sectorName: def.name,
          price: m.price,
          chg1dPct: m.chg1dPct,
          chg5dPct: m.chg5dPct,
          chg20dPct: m.chg20dPct,
          rsVsSpy5d: rs5,
          rsVsSpy20d: rs20,
          dollarVolumeM: m.dollarVolumeM,
          relVolume: m.relVolume,
          cmf20: m.cmf20,
          quadrant: classifyQuadrant(rs20, rs5),
          sparkline: m.sparkline,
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
        breadth1dPct: Math.round((up1d / n) * 100),
        breadth5dPct: Math.round((up5d / n) * 100),
        breadth20dPct: Math.round((up20d / n) * 100),
        stockCount: stocks.length,
        topGainer: stocks.length > 0 ? { symbol: stocks[0].symbol, chg1dPct: stocks[0].chg1dPct } : null,
        topLaggard:
          stocks.length > 0
            ? { symbol: stocks[stocks.length - 1].symbol, chg1dPct: stocks[stocks.length - 1].chg1dPct }
            : null,
        sparkline: etfM?.sparkline ?? [],
        stocks,
      };
    });

    const cyc = sectors.filter((s) => s.group === 'Cíclico');
    const defS = sectors.filter((s) => s.group === 'Defensivo');
    const cycAvg5 = cyc.reduce((a, s) => a + s.chg5dPct, 0) / (cyc.length || 1);
    const defAvg5 = defS.reduce((a, s) => a + s.chg5dPct, 0) / (defS.length || 1);
    const spread5 = Number((cycAvg5 - defAvg5).toFixed(2));

    const regime: MoneyFlowSnapshot['regime'] =
      spread5 >= 0.6
        ? 'Risk-On (Cíclicos / Growth)'
        : spread5 <= -0.6
          ? 'Risk-Off (Defensivos / Valor)'
          : 'Rotación Mixta';

    const nAll = allStocks.length || 1;
    const broadBreadth1dPct = Math.round((allStocks.filter((s) => s.chg1dPct >= 0).length / nAll) * 100);
    const broadBreadth5dPct = Math.round((allStocks.filter((s) => s.chg5dPct >= 0).length / nAll) * 100);
    const broadBreadth20dPct = Math.round((allStocks.filter((s) => s.chg20dPct >= 0).length / nAll) * 100);

    const topAccumulation = [...allStocks]
      .sort((a, b) => (b.cmf20 * 12 + b.rsVsSpy5d) - (a.cmf20 * 12 + a.rsVsSpy5d))
      .slice(0, 10);

    const topDistribution = [...allStocks]
      .sort((a, b) => (a.cmf20 * 12 + a.rsVsSpy5d) - (b.cmf20 * 12 + b.rsVsSpy5d))
      .slice(0, 10);

    const unusualVolume = [...allStocks]
      .sort((a, b) => b.relVolume - a.relVolume)
      .slice(0, 10);

    const snapshot: MoneyFlowSnapshot = {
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
      totalDollarVolumeB: Number((totalDollarVolM / 1000).toFixed(1)),
      sectors: sectors.sort((a, b) => b.rsVsSpy5d - a.rsVsSpy5d),
      topAccumulation,
      topDistribution,
      unusualVolume,
    };

    setCached(cacheKey, snapshot, 90_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Error calculando flujo de dinero.' });
  }
});

// -----------------------------------------------------------------------------
// Multi-Asset Quant Analytics: Realized Volatility, Beta, Drawdown & Correlation
// -----------------------------------------------------------------------------
const ANALYTICS_UNIVERSES: Record<
  'macro' | 'sectores' | 'bonos',
  Array<{
    symbol: string;
    shortName: string;
    label: string;
    assetClass: AnalyticsAssetStat['assetClass'];
  }>
> = {
  macro: [
    { symbol: '^GSPC', shortName: 'SPX', label: 'S&P 500', assetClass: 'Renta Variable' },
    { symbol: '^NDX', shortName: 'NDX', label: 'Nasdaq 100', assetClass: 'Renta Variable' },
    { symbol: '^RUT', shortName: 'RUT', label: 'Russell 2000', assetClass: 'Renta Variable' },
    { symbol: 'TLT', shortName: 'TLT', label: 'Tesoro +20A', assetClass: 'Bonos / Crédito' },
    { symbol: 'HYG', shortName: 'HYG', label: 'High Yield', assetClass: 'Bonos / Crédito' },
    { symbol: 'DX-Y.NYB', shortName: 'DXY', label: 'Índice Dólar', assetClass: 'Divisas' },
    { symbol: 'GC=F', shortName: 'ORO', label: 'Oro Futuro', assetClass: 'Materias Primas' },
    { symbol: 'CL=F', shortName: 'WTI', label: 'Petróleo WTI', assetClass: 'Materias Primas' },
    { symbol: 'HG=F', shortName: 'HG', label: 'Cobre Futuro', assetClass: 'Materias Primas' },
    { symbol: 'BTC-USD', shortName: 'BTC', label: 'Bitcoin', assetClass: 'Cripto' },
    { symbol: 'ETH-USD', shortName: 'ETH', label: 'Ethereum', assetClass: 'Cripto' },
    { symbol: '^VIX', shortName: 'VIX', label: 'CBOE VIX', assetClass: 'Volatilidad' },
  ],
  sectores: [
    { symbol: 'SPY', shortName: 'SPY', label: 'S&P 500 ETF', assetClass: 'Renta Variable' },
    { symbol: 'XLK', shortName: 'XLK', label: 'Tecnología', assetClass: 'Renta Variable' },
    { symbol: 'XLC', shortName: 'XLC', label: 'Comunicaciones', assetClass: 'Renta Variable' },
    { symbol: 'XLF', shortName: 'XLF', label: 'Financiero', assetClass: 'Renta Variable' },
    { symbol: 'XLI', shortName: 'XLI', label: 'Industria', assetClass: 'Renta Variable' },
    { symbol: 'XLY', shortName: 'XLY', label: 'Consumo Disc.', assetClass: 'Renta Variable' },
    { symbol: 'XLE', shortName: 'XLE', label: 'Energía', assetClass: 'Renta Variable' },
    { symbol: 'XLV', shortName: 'XLV', label: 'Salud', assetClass: 'Renta Variable' },
    { symbol: 'XLP', shortName: 'XLP', label: 'Consumo Básico', assetClass: 'Renta Variable' },
    { symbol: 'XLB', shortName: 'XLB', label: 'Materiales', assetClass: 'Renta Variable' },
    { symbol: 'XLU', shortName: 'XLU', label: 'Utilities', assetClass: 'Renta Variable' },
    { symbol: 'XLRE', shortName: 'XLRE', label: 'Inmobiliario', assetClass: 'Renta Variable' },
  ],
  bonos: [
    { symbol: 'SHY', shortName: 'SHY', label: 'Tesoro 1-3A', assetClass: 'Bonos / Crédito' },
    { symbol: 'IEI', shortName: 'IEI', label: 'Tesoro 3-7A', assetClass: 'Bonos / Crédito' },
    { symbol: 'IEF', shortName: 'IEF', label: 'Tesoro 7-10A', assetClass: 'Bonos / Crédito' },
    { symbol: 'TLT', shortName: 'TLT', label: 'Tesoro +20A', assetClass: 'Bonos / Crédito' },
    { symbol: 'TIP', shortName: 'TIP', label: 'TIPS Inflación', assetClass: 'Bonos / Crédito' },
    { symbol: 'LQD', shortName: 'LQD', label: 'IG Corp', assetClass: 'Bonos / Crédito' },
    { symbol: 'HYG', shortName: 'HYG', label: 'High Yield', assetClass: 'Bonos / Crédito' },
    { symbol: 'EMB', shortName: 'EMB', label: 'Emergentes USD', assetClass: 'Bonos / Crédito' },
    { symbol: '^GSPC', shortName: 'SPX', label: 'S&P 500', assetClass: 'Renta Variable' },
    { symbol: 'GC=F', shortName: 'ORO', label: 'Oro Futuro', assetClass: 'Materias Primas' },
    { symbol: 'DX-Y.NYB', shortName: 'DXY', label: 'Índice Dólar', assetClass: 'Divisas' },
  ],
};

function computeMean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function computeStd(arr: number[]): number {
  if (arr.length < 2) return 0;
  const mean = computeMean(arr);
  let sq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / (arr.length - 1));
}

function computePearson(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 8) return null;
  const mx = computeMean(x);
  const my = computeMean(y);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i] - mx;
    const b = y[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0 || !Number.isFinite(denom)) return null;
  return Math.max(-1, Math.min(1, num / denom));
}

function computeMaxDrawdownPct(closes: number[]): number {
  let peak = -Infinity;
  let maxDd = 0;
  for (const c of closes) {
    if (c > peak) peak = c;
    if (peak > 0) {
      const dd = ((c - peak) / peak) * 100;
      if (dd < maxDd) maxDd = dd;
    }
  }
  return maxDd;
}

app.get('/api/analytics', async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1';
    const windowRaw = Number(req.query.window);
    const lookbackDays = windowRaw === 20 || windowRaw === 120 ? windowRaw : 60;
    const rawUni = typeof req.query.universe === 'string' ? req.query.universe : 'macro';
    const universe: 'macro' | 'sectores' | 'bonos' =
      rawUni === 'sectores' || rawUni === 'bonos' ? rawUni : 'macro';
    const cacheKey = `analytics:${universe}:${lookbackDays}`;

    if (!force) {
      const cached = getCached<AnalyticsSnapshot>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const activeUniverse = ANALYTICS_UNIVERSES[universe];
    const errors: string[] = [];
    const results = await Promise.all(
      activeUniverse.map(async (meta) => {
        try {
          const chart = await fetchYahooChart(meta.symbol, '1y', '1d');
          const ts = chart?.timestamp ?? [];
          const closes = chart?.indicators?.quote?.[0]?.close ?? [];
          const priceByDate = new Map<string, number>();
          const orderedPrices: number[] = [];
          for (let i = 0; i < Math.min(ts.length, closes.length); i++) {
            const c = closes[i];
            if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
              const d = new Date(ts[i] * 1000).toISOString().slice(0, 10);
              priceByDate.set(d, c);
              orderedPrices.push(c);
            }
          }
          // Compute daily log returns keyed by date
          const dates = Array.from(priceByDate.keys()).sort();
          const retByDate = new Map<string, number>();
          for (let i = 1; i < dates.length; i++) {
            const prev = priceByDate.get(dates[i - 1])!;
            const curr = priceByDate.get(dates[i])!;
            if (prev > 0 && curr > 0) {
              retByDate.set(dates[i], Math.log(curr / prev));
            }
          }
          return { meta, dates, priceByDate, retByDate, orderedPrices };
        } catch (err) {
          errors.push(`${meta.shortName}: ${err instanceof Error ? err.message : 'Error'}`);
          return null;
        }
      })
    );

    const valid = results.filter((r): r is NonNullable<typeof r> => r !== null && r.dates.length >= 25);
    const spxEntry = valid.find((v) => v.meta.symbol === '^GSPC') ?? null;

    const assets: AnalyticsAssetStat[] = valid.map((entry) => {
      const prices = entry.orderedPrices;
      const last = prices[prices.length - 1] ?? 0;
      const p20 = prices[Math.max(0, prices.length - 21)] ?? last;
      const p60 = prices[Math.max(0, prices.length - 61)] ?? last;
      const chg20dPct = p20 > 0 ? ((last - p20) / p20) * 100 : 0;
      const chg60dPct = p60 > 0 ? ((last - p60) / p60) * 100 : 0;

      const retDates = Array.from(entry.retByDate.keys()).sort();
      const rets20 = retDates.slice(-20).map((d) => entry.retByDate.get(d)!);
      const rets60 = retDates.slice(-60).map((d) => entry.retByDate.get(d)!);
      const annFactor = entry.meta.assetClass === 'Cripto' ? Math.sqrt(365) : Math.sqrt(252);
      const vol20dAnnPct = computeStd(rets20) * annFactor * 100;
      const vol60dAnnPct = computeStd(rets60) * annFactor * 100;

      // Beta vs SPX on aligned lookback days
      let betaVsSpx: number | null = null;
      if (spxEntry) {
        if (entry.meta.symbol === '^GSPC') {
          betaVsSpx = 1;
        } else {
          const commonDates = retDates
            .filter((d) => spxEntry.retByDate.has(d))
            .slice(-lookbackDays);
          if (commonDates.length >= 12) {
            const xs = commonDates.map((d) => spxEntry.retByDate.get(d)!);
            const ys = commonDates.map((d) => entry.retByDate.get(d)!);
            const mx = computeMean(xs);
            const my = computeMean(ys);
            let cov = 0;
            let varX = 0;
            for (let i = 0; i < xs.length; i++) {
              cov += (xs[i] - mx) * (ys[i] - my);
              varX += (xs[i] - mx) * (xs[i] - mx);
            }
            if (varX > 0) betaVsSpx = Number((cov / varX).toFixed(2));
          }
        }
      }

      const slice60Prices = prices.slice(-60);
      const maxDrawdown60dPct = Number(computeMaxDrawdownPct(slice60Prices).toFixed(2));

      // 20D Z-score of price vs 20D mean
      const slice20Prices = prices.slice(-20);
      const m20 = computeMean(slice20Prices);
      const s20 = computeStd(slice20Prices);
      const zScore20d = s20 > 0 ? Number(((last - m20) / s20).toFixed(2)) : null;

      // Simple annualized return/vol ratio over 60D (rf = 0% proxy for cross-asset ranking)
      const annRet60 = computeMean(rets60) * (entry.meta.assetClass === 'Cripto' ? 365 : 252);
      const sharpe60d = vol60dAnnPct > 0.5 ? Number((annRet60 / (vol60dAnnPct / 100)).toFixed(2)) : null;

      return {
        symbol: entry.meta.symbol,
        shortName: entry.meta.shortName,
        label: entry.meta.label,
        assetClass: entry.meta.assetClass,
        price: last,
        chg20dPct: Number(chg20dPct.toFixed(2)),
        chg60dPct: Number(chg60dPct.toFixed(2)),
        vol20dAnnPct: Number(vol20dAnnPct.toFixed(2)),
        vol60dAnnPct: Number(vol60dAnnPct.toFixed(2)),
        betaVsSpx,
        maxDrawdown60dPct,
        zScore20d,
        sharpe60d,
      };
    });

    // Build pairwise Pearson correlation matrix using trailing lookbackDays overlapping return dates
    const correlationSymbols = valid.map((v) => v.meta.symbol);
    const correlationLabels = valid.map((v) => v.meta.shortName);
    let maxSample = 0;

    const correlationMatrix: Array<Array<number | null>> = valid.map((row, i) =>
      valid.map((col, j) => {
        if (i === j) return 1;
        const rowDates = Array.from(row.retByDate.keys())
          .filter((d) => col.retByDate.has(d))
          .sort()
          .slice(-lookbackDays);
        if (rowDates.length > maxSample) maxSample = rowDates.length;
        if (rowDates.length < 10) return null;
        const x = rowDates.map((d) => row.retByDate.get(d)!);
        const y = rowDates.map((d) => col.retByDate.get(d)!);
        const corr = computePearson(x, y);
        return corr !== null ? Number(corr.toFixed(2)) : null;
      })
    );

    const getPairCorr = (symA: string, symB: string): number | null => {
      const ia = correlationSymbols.indexOf(symA);
      const ib = correlationSymbols.indexOf(symB);
      if (ia < 0 || ib < 0) return null;
      return correlationMatrix[ia]?.[ib] ?? null;
    };

    const snapshot: AnalyticsSnapshot = {
      updatedAt: Date.now(),
      universe,
      lookbackDays,
      sampleSize: maxSample,
      assets,
      correlationSymbols,
      correlationLabels,
      correlationMatrix,
      regimeInsights: {
        equityBondCorr: getPairCorr('^GSPC', 'TLT'),
        equityDollarCorr: getPairCorr('^GSPC', 'DX-Y.NYB'),
        equityCryptoCorr: getPairCorr('^GSPC', 'BTC-USD'),
        equityVixCorr: getPairCorr('^GSPC', '^VIX'),
      },
      errors,
    };

    setCached(cacheKey, snapshot, 5 * 60_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error calculando analítica cuantitativa.',
    });
  }
});

// -----------------------------------------------------------------------------
// AI Co-pilot (Server-side Gemini Interactions API — gemini-helium)
// -----------------------------------------------------------------------------
const aiApiKey = process.env.GEMINI_API_KEY;
const aiClient = aiApiKey
  ? new GoogleGenAI({
      apiKey: aiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// -----------------------------------------------------------------------------
// Universal Asset Search, Batch Quotes & AI Discovery Search
// -----------------------------------------------------------------------------
const QUOTE_TYPE_ES: Record<string, string> = {
  EQUITY: 'Acción',
  ETF: 'ETF',
  INDEX: 'Índice',
  FUTURE: 'Futuro',
  CURRENCY: 'Divisa',
  CRYPTOCURRENCY: 'Cripto',
  MUTUALFUND: 'Fondo',
};

function isLikelyOptionable(symbol: string, quoteType: string): boolean {
  const s = symbol.toUpperCase();
  if (quoteType === 'EQUITY' || quoteType === 'ETF') {
    // CBOE serves US stocks/ETFs (no exchange suffix like .MC, .DE, .L, .PA)
    return !s.includes('.') && !s.includes('=') && !s.includes('-USD');
  }
  if (quoteType === 'INDEX') {
    return ['^GSPC', '^NDX', '^VIX', '^RUT', '^DJI', 'SPX', 'NDX', 'VIX', 'RUT'].includes(s);
  }
  return false;
}

async function fetchQuickQuote(symbol: string): Promise<{
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  currency?: string;
  sparkline: number[];
  dayHigh?: number;
  dayLow?: number;
} | null> {
  const cacheKey = `qquote:${symbol.toUpperCase()}`;
  const cached = getCached<{
    symbol: string;
    name: string;
    price: number;
    previousClose: number;
    change: number;
    changePercent: number;
    currency?: string;
    sparkline: number[];
    dayHigh?: number;
    dayLow?: number;
  }>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetchYahooChart(symbol, '5d', '1h');
    if (!res?.meta) return null;
    const m = res.meta;
    const closes = (res.indicators?.quote?.[0]?.close ?? []).filter(
      (x): x is number => typeof x === 'number' && Number.isFinite(x)
    );
    const price =
      typeof m.regularMarketPrice === 'number' && Number.isFinite(m.regularMarketPrice)
        ? m.regularMarketPrice
        : closes[closes.length - 1] ?? 0;
    if (price <= 0) return null;
    const prev =
      typeof m.previousClose === 'number' && Number.isFinite(m.previousClose)
        ? m.previousClose
        : typeof m.chartPreviousClose === 'number' && Number.isFinite(m.chartPreviousClose)
          ? m.chartPreviousClose
          : closes[0] ?? price;
    const change = price - prev;
    const changePercent = prev > 0 ? (change / prev) * 100 : 0;
    const out = {
      symbol: symbol.toUpperCase(),
      name: m.shortName ?? m.longName ?? symbol.toUpperCase(),
      price,
      previousClose: prev,
      change,
      changePercent,
      currency: m.currency,
      sparkline: closes.slice(-24),
      dayHigh: m.regularMarketDayHigh,
      dayLow: m.regularMarketDayLow,
    };
    setCached(cacheKey, out, 35_000);
    return out;
  } catch {
    return null;
  }
}

app.get('/api/search', async (req: Request, res: Response) => {
  const q = String(req.query.q ?? '').trim();
  if (!q || q.length > 80) {
    res.status(400).json({ error: 'Introduce un término de búsqueda válido.' });
    return;
  }
  const cacheKey = `ysearch:${q.toLowerCase()}`;
  const cached = getCached<{ query: string; results: unknown[] }>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=16&newsCount=0&enableFuzzyQuery=true`;
    const resp = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 7000);
    if (!resp.ok) throw new Error(`Yahoo Search HTTP ${resp.status}`);
    const json = (await resp.json()) as {
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        exchDisp?: string;
        exchange?: string;
        quoteType?: string;
      }>;
    };

    const rawList = (json.quotes ?? [])
      .filter((x) => x.symbol && SYMBOL_RE.test(x.symbol))
      .slice(0, 12);

    const enriched = await Promise.all(
      rawList.map(async (item) => {
        const sym = item.symbol!.toUpperCase();
        const qt = (item.quoteType ?? 'EQUITY').toUpperCase();
        const qq = await fetchQuickQuote(sym);
        return {
          symbol: sym,
          name: item.longname ?? item.shortname ?? qq?.name ?? sym,
          exchange: item.exchDisp ?? item.exchange ?? '',
          quoteType: qt,
          typeLabel: QUOTE_TYPE_ES[qt] ?? qt,
          price: qq?.price ?? null,
          changePercent: qq?.changePercent ?? null,
          currency: qq?.currency,
          sparkline: qq?.sparkline ?? [],
          hasOptionsLikely: isLikelyOptionable(sym, qt),
        };
      })
    );

    const payload = { query: q, results: enriched };
    setCached(cacheKey, payload, 45_000);
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error buscando activos.',
    });
  }
});

app.get('/api/quotes/batch', async (req: Request, res: Response) => {
  const rawSyms = String(req.query.symbols ?? '');
  const symbols = Array.from(
    new Set(
      rawSyms
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s && SYMBOL_RE.test(s))
    )
  ).slice(0, 30);

  if (symbols.length === 0) {
    res.json({ quotes: [], updatedAt: Date.now() });
    return;
  }

  try {
    const quotes = await Promise.all(
      symbols.map(async (sym) => {
        const qq = await fetchQuickQuote(sym);
        return {
          symbol: sym,
          name: INSTRUMENT_MAP.get(sym)?.label ?? qq?.name ?? sym,
          price: qq?.price ?? null,
          previousClose: qq?.previousClose ?? null,
          change: qq?.change ?? null,
          changePercent: qq?.changePercent ?? null,
          currency: qq?.currency,
          sparkline: qq?.sparkline ?? [],
          dayHigh: qq?.dayHigh,
          dayLow: qq?.dayLow,
          hasOptionsLikely: isLikelyOptionable(
            sym,
            sym.startsWith('^') ? 'INDEX' : sym.endsWith('-USD') ? 'CRYPTOCURRENCY' : 'EQUITY'
          ),
        };
      })
    );
    res.json({ quotes, updatedAt: Date.now() });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error obteniendo cotizaciones.',
    });
  }
});

app.post('/api/ai/discover', async (req: Request, res: Response) => {
  try {
    if (!aiClient) {
      res.status(503).json({
        error: 'El buscador IA no está configurado todavía en el servidor (falta GEMINI_API_KEY).',
      });
      return;
    }

    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query || query.length > 600) {
      res.status(400).json({ error: 'Describe qué tipo de activos buscas (máximo 600 caracteres).' });
      return;
    }

    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      input: `Consulta de búsqueda de activos financieros del usuario:\n"${query}"\n\nDevuelve entre 6 y 9 activos reales y líquidos (tickers válidos de Yahoo Finance: acciones USA/Europa como NVDA, MSFT, SAN.MC, IBE.MC, ASML, ETFs como SPY, TLT, GLD, URA, COPX, índices como ^GSPC, ^VIX, divisas como EURUSD=X, materias como GC=F, CL=F, cripto como BTC-USD) que mejor encajen con el motivo exacto del usuario.`,
      system_instruction:
        'Eres el motor de descubrimiento multi-activo de Cauce, un terminal financiero profesional en español. ' +
        'Traduce cualquier motivo macro, sectorial, temático, técnico o de cobertura en una selección concreta de activos reales y líquidos con sus símbolos EXACTOS de Yahoo Finance. ' +
        'No inventes tickers inexistentes. Explica en castellano conciso por qué encaja cada activo. ' +
        'Usa assetClass exclusivamente entre: "Renta Variable", "Bonos / Crédito", "Divisas", "Materias Primas", "Cripto". ' +
        'Usa bias entre: "Alcista", "Cobertura", "Vigilancia". ' +
        'Usa conviction entre: "Alta", "Media", "Táctica".',
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: {
              type: 'string',
              description: 'Resumen de tesis de 2 frases en español explicando la selección.',
            },
            themeTags: {
              type: 'array',
              items: { type: 'string' },
              description: 'Entre 2 y 4 etiquetas temáticas cortas en español.',
            },
            assets: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  symbol: { type: 'string', description: 'Ticker exacto de Yahoo Finance.' },
                  name: { type: 'string', description: 'Nombre corto del activo.' },
                  assetClass: {
                    type: 'string',
                    description: 'Renta Variable | Bonos / Crédito | Divisas | Materias Primas | Cripto',
                  },
                  reason: { type: 'string', description: 'Motivo concreto en 1 frase.' },
                  bias: { type: 'string', description: 'Alcista | Cobertura | Vigilancia' },
                  conviction: { type: 'string', description: 'Alta | Media | Táctica' },
                },
                required: ['symbol', 'name', 'assetClass', 'reason', 'bias', 'conviction'],
              },
            },
          },
          required: ['summary', 'themeTags', 'assets'],
        },
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      res.status(502).json({ error: 'La IA no devolvió resultados para esta consulta.' });
      return;
    }

    const parsed = JSON.parse(rawJson) as {
      summary?: string;
      themeTags?: string[];
      assets?: Array<{
        symbol: string;
        name: string;
        assetClass: string;
        reason: string;
        bias: string;
        conviction: string;
      }>;
    };

    const validAssets = (parsed.assets ?? [])
      .filter((a) => a.symbol && SYMBOL_RE.test(a.symbol.trim()))
      .slice(0, 10);

    const enrichedAssets = await Promise.all(
      validAssets.map(async (a) => {
        const sym = a.symbol.trim().toUpperCase();
        const qq = await fetchQuickQuote(sym);
        const qt = sym.startsWith('^')
          ? 'INDEX'
          : sym.endsWith('-USD')
            ? 'CRYPTOCURRENCY'
            : sym.includes('=')
              ? 'FUTURE'
              : 'EQUITY';
        return {
          symbol: sym,
          name: a.name || qq?.name || sym,
          assetClass: (
            ['Renta Variable', 'Bonos / Crédito', 'Divisas', 'Materias Primas', 'Cripto'].includes(a.assetClass)
              ? a.assetClass
              : 'Renta Variable'
          ) as 'Renta Variable' | 'Bonos / Crédito' | 'Divisas' | 'Materias Primas' | 'Cripto',
          reason: a.reason,
          bias: (['Alcista', 'Cobertura', 'Vigilancia'].includes(a.bias) ? a.bias : 'Vigilancia') as
            | 'Alcista'
            | 'Cobertura'
            | 'Vigilancia',
          conviction: (['Alta', 'Media', 'Táctica'].includes(a.conviction) ? a.conviction : 'Media') as
            | 'Alta'
            | 'Media'
            | 'Táctica',
          price: qq?.price ?? null,
          changePercent: qq?.changePercent ?? null,
          currency: qq?.currency,
          sparkline: qq?.sparkline ?? [],
          hasOptionsLikely: isLikelyOptionable(sym, qt),
        };
      })
    );

    res.json({
      query,
      summary: parsed.summary ?? '',
      themeTags: Array.isArray(parsed.themeTags) ? parsed.themeTags.slice(0, 5) : [],
      assets: enrichedAssets,
      model: 'gemini-helium',
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.error('Error en /api/ai/discover:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error ejecutando la búsqueda IA.',
    });
  }
});

app.post('/api/ai/copilot', async (req: Request, res: Response) => {
  try {
    if (!aiClient) {
      res.status(503).json({
        error:
          'El servicio de Copiloto IA no está configurado en el servidor todavía (falta GEMINI_API_KEY).',
      });
      return;
    }

    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!rawPrompt || rawPrompt.length > 2000) {
      res.status(400).json({ error: 'Introduce una consulta válida (máximo 2000 caracteres).' });
      return;
    }

    const contextPayload =
      req.body?.context && typeof req.body.context === 'object'
        ? JSON.stringify(req.body.context).slice(0, 12000)
        : '';

    const fullInput = contextPayload
      ? `CONSULTA DEL TRADER:\n${rawPrompt}\n\nCONTEXTO EN VIVO DEL TERMINAL CAUCE (JSON):\n${contextPayload}`
      : `CONSULTA DEL TRADER:\n${rawPrompt}`;

    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      input: fullInput,
      system_instruction:
        'Eres el Copiloto Cuantitativo y Macro de Cauce, un terminal financiero profesional en español. ' +
        'Responde siempre en castellano claro, conciso, objetivo y orientado a la toma de decisiones (máximo 5-7 bloques breves). ' +
        'Usa EXCLUSIVAMENTE los datos reales provistos en el contexto JSON cuando cites precios, niveles GEX, liquidez, noticias o cartera; ' +
        'si un dato no está presente, indícalo sin inventarlo. ' +
        'Estructura tu respuesta con títulos breves en mayúsculas o negrita y viñetas cortas: lectura actual, señales clave / anomalías, niveles o escenarios a vigilar y riesgos. ' +
        'No hagas recomendaciones financieras personalizadas ni prometas rentabilidades.',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'El modelo no devolvió texto para esta consulta.' });
      return;
    }

    res.json({
      answer,
      model: 'gemini-helium',
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.error('Error en /api/ai/copilot:', err);
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Error consultando el Copiloto IA. Inténtalo de nuevo.',
    });
  }
});

// -----------------------------------------------------------------------------
// Multi-Asset Normalized Comparison (Base 100)
// -----------------------------------------------------------------------------
app.get('/api/compare', async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1';
    const rawSyms = typeof req.query.symbols === 'string' ? req.query.symbols : '^GSPC,^NDX,TLT,GC=F';
    const symbols = Array.from(
      new Set(
        rawSyms
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s && SYMBOL_RE.test(s))
      )
    ).slice(0, 6);

    if (symbols.length === 0) {
      res.status(400).json({ error: 'Debes indicar al menos un ticker válido.' });
      return;
    }

    const rawRange = typeof req.query.range === 'string' ? req.query.range : '6mo';
    const range = ['1mo', '3mo', '6mo', 'ytd', '1y', '2y'].includes(rawRange) ? rawRange : '6mo';
    const interval = range === '2y' ? '1wk' : '1d';
    const cacheKey = `compare:${range}:${symbols.join(',')}`;

    if (!force) {
      const cached = getCached<CompareSnapshot>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const errors: string[] = [];
    const loaded = await Promise.all(
      symbols.map(async (symbol) => {
        try {
          const chart = await fetchYahooChart(symbol, range, interval);
          const ts = chart?.timestamp ?? [];
          const closes = chart?.indicators?.quote?.[0]?.close ?? [];
          const byDate = new Map<string, number>();
          for (let i = 0; i < Math.min(ts.length, closes.length); i++) {
            const c = closes[i];
            if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
              const d = new Date(ts[i] * 1000).toISOString().slice(0, 10);
              byDate.set(d, c);
            }
          }
          const dates = Array.from(byDate.keys()).sort();
          if (dates.length < 3) {
            throw new Error('Datos insuficientes');
          }
          const meta = INSTRUMENT_MAP.get(symbol);
          const name = meta?.shortName || chart?.meta?.shortName || symbol;
          return { symbol, name, byDate, dates };
        } catch (err) {
          errors.push(`${symbol}: ${err instanceof Error ? err.message : 'Error'}`);
          return null;
        }
      })
    );

    const valid = loaded.filter((x): x is NonNullable<typeof x> => x !== null);
    if (valid.length === 0) {
      res.status(502).json({ error: 'No se pudieron obtener series históricas para los tickers indicados.', errors });
      return;
    }

    // Union of all dates, forward-filling gaps so crypto (7d) aligns cleanly with equities (5d)
    const allDates = Array.from(new Set(valid.flatMap((v) => v.dates))).sort();
    // Anchor at the first date where ALL valid symbols have a starting price
    const startIdx = allDates.findIndex((d) =>
      valid.every((v) => v.dates[0] <= d)
    );
    const trimmedDates = startIdx >= 0 ? allDates.slice(startIdx) : allDates;

    const lastVal = new Map<string, number>();
    const baseVal = new Map<string, number>();
    const seriesValues = new Map<string, number[]>();
    for (const v of valid) {
      seriesValues.set(v.symbol, []);
      // seed lastVal with any price <= trimmedDates[0]
      const seedDate = [...v.dates].reverse().find((d) => d <= trimmedDates[0]) ?? v.dates[0];
      lastVal.set(v.symbol, v.byDate.get(seedDate)!);
      baseVal.set(v.symbol, v.byDate.get(seedDate)!);
    }

    const series: Array<Record<string, string | number | null>> = trimmedDates.map((d) => {
      const row: Record<string, string | number | null> = { date: d };
      for (const v of valid) {
        const direct = v.byDate.get(d);
        if (typeof direct === 'number') lastVal.set(v.symbol, direct);
        const cur = lastVal.get(v.symbol);
        const base = baseVal.get(v.symbol);
        if (cur && base && base > 0) {
          row[v.symbol] = Number(((cur / base) * 100).toFixed(2));
          seriesValues.get(v.symbol)!.push(cur);
        } else {
          row[v.symbol] = null;
        }
      }
      return row;
    });

    const summaries: CompareAssetSummary[] = valid.map((v) => {
      const arr = seriesValues.get(v.symbol) ?? [];
      const startPrice = arr[0] ?? 0;
      const endPrice = arr[arr.length - 1] ?? 0;
      const returnPct = startPrice > 0 ? ((endPrice - startPrice) / startPrice) * 100 : 0;
      const rets: number[] = [];
      for (let i = 1; i < arr.length; i++) {
        if (arr[i - 1] > 0 && arr[i] > 0) rets.push(Math.log(arr[i] / arr[i - 1]));
      }
      const annFactor = interval === '1wk' ? Math.sqrt(52) : Math.sqrt(252);
      const annVolPct = computeStd(rets) * annFactor * 100;
      const maxDrawdownPct = computeMaxDrawdownPct(arr);
      return {
        symbol: v.symbol,
        name: v.name,
        startPrice: Number(startPrice.toFixed(4)),
        endPrice: Number(endPrice.toFixed(4)),
        returnPct: Number(returnPct.toFixed(2)),
        annVolPct: Number(annVolPct.toFixed(2)),
        maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      };
    });

    const snapshot: CompareSnapshot = {
      updatedAt: Date.now(),
      range,
      symbols: valid.map((v) => v.symbol),
      series,
      summaries,
      errors,
    };

    setCached(cacheKey, snapshot, 3 * 60_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error generando comparativa multi-activo.',
    });
  }
});

// -----------------------------------------------------------------------------
// Crypto & Bitcoin On-Chain Live Metrics (CoinGecko + Alternative.me + Mempool)
// -----------------------------------------------------------------------------
app.get('/api/crypto-onchain', async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1';
    const cacheKey = 'crypto-onchain';
    if (!force) {
      const cached = getCached<CryptoOnchainSnapshot>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const errors: string[] = [];

    const [globalRes, fngRes, feesRes, heightRes, mempoolRes] = await Promise.allSettled([
      fetchWithTimeout('https://api.coingecko.com/api/v3/global', { headers: { Accept: 'application/json' } }, 7000)
        .then(async (r) => {
          if (!r.ok) throw new Error(`CoinGecko HTTP ${r.status}`);
          return (await r.json()) as {
            data?: {
              total_market_cap?: { usd?: number };
              total_volume?: { usd?: number };
              market_cap_percentage?: { btc?: number; eth?: number };
              market_cap_change_percentage_24h_usd?: number;
              active_cryptocurrencies?: number;
            };
          };
        }),
      fetchWithTimeout('https://api.alternative.me/fng/?limit=14&format=json', { headers: { Accept: 'application/json' } }, 7000)
        .then(async (r) => {
          if (!r.ok) throw new Error(`Fear&Greed HTTP ${r.status}`);
          return (await r.json()) as {
            data?: Array<{ value: string; value_classification: string; timestamp: string }>;
          };
        }),
      fetchWithTimeout('https://mempool.space/api/v1/fees/recommended', { headers: { Accept: 'application/json' } }, 7000)
        .then(async (r) => {
          if (!r.ok) throw new Error(`Mempool fees HTTP ${r.status}`);
          return (await r.json()) as {
            fastestFee?: number;
            halfHourFee?: number;
            hourFee?: number;
            economyFee?: number;
          };
        }),
      fetchWithTimeout('https://mempool.space/api/blocks/tip/height', {}, 7000).then(async (r) => {
        if (!r.ok) throw new Error(`Mempool block HTTP ${r.status}`);
        return Number((await r.text()).trim());
      }),
      fetchWithTimeout('https://mempool.space/api/mempool', { headers: { Accept: 'application/json' } }, 7000)
        .then(async (r) => {
          if (!r.ok) throw new Error(`Mempool stats HTTP ${r.status}`);
          return (await r.json()) as { count?: number; vsize?: number };
        }),
    ]);

    let global: CryptoOnchainSnapshot['global'] = null;
    if (globalRes.status === 'fulfilled' && globalRes.value?.data) {
      const d = globalRes.value.data;
      global = {
        totalMarketCapUsd: d.total_market_cap?.usd ?? 0,
        totalVolume24hUsd: d.total_volume?.usd ?? 0,
        btcDominancePct: Number((d.market_cap_percentage?.btc ?? 0).toFixed(2)),
        ethDominancePct: Number((d.market_cap_percentage?.eth ?? 0).toFixed(2)),
        marketCapChg24hPct: Number((d.market_cap_change_percentage_24h_usd ?? 0).toFixed(2)),
        activeCryptos: d.active_cryptocurrencies ?? 0,
      };
    } else if (globalRes.status === 'rejected') {
      errors.push(`CoinGecko: ${globalRes.reason instanceof Error ? globalRes.reason.message : 'Error'}`);
    }

    let fearGreed: CryptoOnchainSnapshot['fearGreed'] = null;
    if (fngRes.status === 'fulfilled' && Array.isArray(fngRes.value?.data) && fngRes.value.data.length > 0) {
      const arr = fngRes.value.data;
      const latest = arr[0];
      const mapClass = (raw: string) => {
        const l = raw.toLowerCase();
        if (l.includes('extreme fear')) return 'Miedo extremo';
        if (l.includes('fear')) return 'Miedo';
        if (l.includes('extreme greed')) return 'Codicia extrema';
        if (l.includes('greed')) return 'Codicia';
        return 'Neutral';
      };
      fearGreed = {
        value: Number(latest.value) || 0,
        classification: mapClass(latest.value_classification || ''),
        timestamp: Number(latest.timestamp) * 1000 || Date.now(),
        history: [...arr]
          .reverse()
          .map((item) => ({
            date: new Date(Number(item.timestamp) * 1000).toISOString().slice(5, 10),
            value: Number(item.value) || 0,
            classification: mapClass(item.value_classification || ''),
          })),
      };
    } else if (fngRes.status === 'rejected') {
      errors.push(`Fear & Greed: ${fngRes.reason instanceof Error ? fngRes.reason.message : 'Error'}`);
    }

    const bitcoinOnchain: CryptoOnchainSnapshot['bitcoinOnchain'] =
      feesRes.status === 'fulfilled' || heightRes.status === 'fulfilled' || mempoolRes.status === 'fulfilled'
        ? {
            blockHeight:
              heightRes.status === 'fulfilled' && Number.isFinite(heightRes.value)
                ? heightRes.value
                : null,
            fastestFeeSat: feesRes.status === 'fulfilled' ? (feesRes.value.fastestFee ?? null) : null,
            halfHourFeeSat: feesRes.status === 'fulfilled' ? (feesRes.value.halfHourFee ?? null) : null,
            hourFeeSat: feesRes.status === 'fulfilled' ? (feesRes.value.hourFee ?? null) : null,
            economyFeeSat: feesRes.status === 'fulfilled' ? (feesRes.value.economyFee ?? null) : null,
            mempoolTxCount: mempoolRes.status === 'fulfilled' ? (mempoolRes.value.count ?? null) : null,
            mempoolVsizeMb:
              mempoolRes.status === 'fulfilled' && typeof mempoolRes.value.vsize === 'number'
                ? Number((mempoolRes.value.vsize / 1_000_000).toFixed(2))
                : null,
          }
        : null;

    if (!bitcoinOnchain) {
      errors.push('Mempool.space: no disponible temporalmente.');
    }

    const snapshot: CryptoOnchainSnapshot = {
      updatedAt: Date.now(),
      global,
      fearGreed,
      bitcoinOnchain,
      errors,
    };

    setCached(cacheKey, snapshot, 2 * 60_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error consultando métricas cripto/on-chain.',
    });
  }
});

// -----------------------------------------------------------------------------
// Comparative Bond & Credit ETF Table (Real Yahoo Finance Historical + Live)
// -----------------------------------------------------------------------------
const BOND_ETFS: Array<{
  symbol: string;
  name: string;
  segment: BondEtfRow['segment'];
  estDurationYears: number;
  creditQuality: string;
}> = [
  { symbol: 'SHY', name: 'Tesoro EE.UU. 1-3 Años', segment: 'Tesoro Corto', estDurationYears: 1.9, creditQuality: 'AA+ / Sov' },
  { symbol: 'IEI', name: 'Tesoro EE.UU. 3-7 Años', segment: 'Tesoro Medio', estDurationYears: 4.5, creditQuality: 'AA+ / Sov' },
  { symbol: 'IEF', name: 'Tesoro EE.UU. 7-10 Años', segment: 'Tesoro Medio', estDurationYears: 7.3, creditQuality: 'AA+ / Sov' },
  { symbol: 'TLH', name: 'Tesoro EE.UU. 10-20 Años', segment: 'Tesoro Largo', estDurationYears: 12.1, creditQuality: 'AA+ / Sov' },
  { symbol: 'TLT', name: 'Tesoro EE.UU. +20 Años', segment: 'Tesoro Largo', estDurationYears: 16.4, creditQuality: 'AA+ / Sov' },
  { symbol: 'TIP', name: 'Tesoro Protegido Inflación', segment: 'Inflación', estDurationYears: 6.7, creditQuality: 'AA+ / Sov' },
  { symbol: 'BND', name: 'Mercado Agregado EE.UU.', segment: 'Agregado', estDurationYears: 6.1, creditQuality: 'AA-' },
  { symbol: 'MUB', name: 'Bonos Municipales EE.UU.', segment: 'Municipales', estDurationYears: 6.3, creditQuality: 'AA' },
  { symbol: 'LQD', name: 'Corporativo Grado Inversión', segment: 'Grado Inversión', estDurationYears: 8.3, creditQuality: 'A− / BBB+' },
  { symbol: 'HYG', name: 'Corporativo High Yield', segment: 'High Yield', estDurationYears: 3.3, creditQuality: 'BB / B' },
  { symbol: 'JNK', name: 'High Yield Líquido Alt.', segment: 'High Yield', estDurationYears: 3.4, creditQuality: 'BB / B' },
  { symbol: 'EMB', name: 'Deuda Emergente USD', segment: 'Emergentes', estDurationYears: 7.1, creditQuality: 'BB+ / BBB−' },
];

app.get('/api/bonds', async (req: Request, res: Response) => {
  try {
    const force = req.query.refresh === '1';
    const cacheKey = 'bonds-comparison';
    if (!force) {
      const cached = getCached<BondsComparisonSnapshot>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const errors: string[] = [];
    const currentYear = String(new Date().getUTCFullYear());

    // Fetch SPX alongside for real Beta vs S&P 500
    let spxRetByDate = new Map<string, number>();
    try {
      const spxChart = await fetchYahooChart('^GSPC', '1y', '1d');
      const ts = spxChart?.timestamp ?? [];
      const closes = spxChart?.indicators?.quote?.[0]?.close ?? [];
      const pxByDate = new Map<string, number>();
      for (let i = 0; i < Math.min(ts.length, closes.length); i++) {
        const c = closes[i];
        if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
          pxByDate.set(new Date(ts[i] * 1000).toISOString().slice(0, 10), c);
        }
      }
      const dates = Array.from(pxByDate.keys()).sort();
      for (let i = 1; i < dates.length; i++) {
        const p0 = pxByDate.get(dates[i - 1])!;
        const p1 = pxByDate.get(dates[i])!;
        if (p0 > 0 && p1 > 0) spxRetByDate.set(dates[i], Math.log(p1 / p0));
      }
    } catch {
      // ignore beta if SPX fails
    }

    const loaded = await Promise.all(
      BOND_ETFS.map(async (meta): Promise<BondEtfRow | null> => {
        try {
          const chart = await fetchYahooChart(meta.symbol, '1y', '1d');
          const ts = chart?.timestamp ?? [];
          const closes = chart?.indicators?.quote?.[0]?.close ?? [];
          const pts: Array<{ date: string; close: number }> = [];
          for (let i = 0; i < Math.min(ts.length, closes.length); i++) {
            const c = closes[i];
            if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
              pts.push({ date: new Date(ts[i] * 1000).toISOString().slice(0, 10), close: c });
            }
          }
          if (pts.length < 22) return null;
          const prices = pts.map((p) => p.close);
          const last = prices[prices.length - 1];
          const prev = prices[prices.length - 2] ?? last;
          const p1m = prices[Math.max(0, prices.length - 22)] ?? last;
          const p3m = prices[Math.max(0, prices.length - 64)] ?? last;
          const p1y = prices[0] ?? last;
          const ytdStart = pts.find((p) => p.date.startsWith(currentYear))?.close ?? p1y;

          const chg = (base: number) => (base > 0 ? Number((((last - base) / base) * 100).toFixed(2)) : 0);

          const rets: Array<{ date: string; r: number }> = [];
          for (let i = 1; i < pts.length; i++) {
            rets.push({ date: pts[i].date, r: Math.log(pts[i].close / pts[i - 1].close) });
          }
          const rets60 = rets.slice(-60).map((x) => x.r);
          const annVol60dPct = Number((computeStd(rets60) * Math.sqrt(252) * 100).toFixed(2));
          const maxDrawdown1yPct = Number(computeMaxDrawdownPct(prices).toFixed(2));
          const high52w = Math.max(...prices);
          const dist52wHighPct = high52w > 0 ? Number((((last - high52w) / high52w) * 100).toFixed(2)) : 0;

          // Beta vs SPX over trailing 60 overlapping days
          let betaVsSpx: number | null = null;
          if (spxRetByDate.size > 20) {
            const common = rets.filter((x) => spxRetByDate.has(x.date)).slice(-60);
            if (common.length >= 15) {
              const xs = common.map((x) => spxRetByDate.get(x.date)!);
              const ys = common.map((x) => x.r);
              const mx = computeMean(xs);
              const my = computeMean(ys);
              let cov = 0;
              let varX = 0;
              for (let i = 0; i < xs.length; i++) {
                cov += (xs[i] - mx) * (ys[i] - my);
                varX += (xs[i] - mx) * (xs[i] - mx);
              }
              if (varX > 0) betaVsSpx = Number((cov / varX).toFixed(2));
            }
          }

          const ret1y = chg(p1y);
          const sharpe1y = annVol60dPct > 0.5 ? Number((ret1y / annVol60dPct).toFixed(2)) : null;

          return {
            symbol: meta.symbol,
            name: meta.name,
            segment: meta.segment,
            estDurationYears: meta.estDurationYears,
            creditQuality: meta.creditQuality,
            price: Number(last.toFixed(2)),
            chg1dPct: chg(prev),
            chg1mPct: chg(p1m),
            chg3mPct: chg(p3m),
            chgYtdPct: chg(ytdStart),
            chg1yPct: ret1y,
            annVol60dPct,
            maxDrawdown1yPct,
            dist52wHighPct,
            betaVsSpx,
            sharpe1y,
            sparkline: prices.slice(-26),
          };
        } catch (err) {
          errors.push(`${meta.symbol}: ${err instanceof Error ? err.message : 'Error'}`);
          return null;
        }
      })
    );

    const etfs = loaded.filter((x): x is BondEtfRow => x !== null);
    const snapshot: BondsComparisonSnapshot = {
      updatedAt: Date.now(),
      etfs,
      errors,
    };

    setCached(cacheKey, snapshot, 3 * 60_000);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error obteniendo comparativa de bonos.',
    });
  }
});

// Mount Vite in dev, or serve static dist in production
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cauce terminal server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
