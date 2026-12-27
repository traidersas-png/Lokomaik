import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesType,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ArrowUpRight,
  BookmarkPlus,
  CandlestickChart,
  Crosshair,
  LineChart as LineChartIcon,
  Maximize2,
  Minimize2,
  Minus,
  MinusCircle,
  MousePointer2,
  Plus,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type { ChartCandle, ChartResponse } from '../types/terminal';
import { formatNumber, formatSigned } from '../lib/format';
import {
  QUICK_RANGE_PRESETS,
  TIMEFRAME_PRESETS,
  computeBollinger,
  computeEMAValues,
  computeMACD,
  computeRSI,
  computeSMAValues,
  computeVWAP,
  formatDurationES,
  toHeikinAshi,
} from '../lib/indicators';

interface AssetChartPanelProps {
  symbol: string;
  label?: string;
  decimals?: number;
  unit?: string;
  darkMode: boolean;
  onJumpToOptions?: (ticker: string) => void;
  onCreateNote?: (symbol: string) => void;
  height?: number;
}

type ChartStyle = 'candles' | 'heikin' | 'bars' | 'area' | 'line';
type ScaleMode = 'normal' | 'log' | 'pct';
type DrawTool = 'cursor' | 'hline' | 'trend' | 'measure';

interface IndicatorPrefs {
  volume: boolean;
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
  ema9: boolean;
  ema21: boolean;
  bollinger: boolean;
  vwap: boolean;
  rsi: boolean;
  macd: boolean;
}

interface HorizontalLevel {
  id: string;
  price: number;
}

interface TrendPoint {
  time: number;
  price: number;
}

interface TrendLine {
  id: string;
  a: TrendPoint;
  b: TrendPoint;
}

const DEFAULT_INDICATORS: IndicatorPrefs = {
  volume: true,
  sma20: true,
  sma50: true,
  sma200: false,
  ema9: false,
  ema21: false,
  bollinger: false,
  vwap: false,
  rsi: false,
  macd: false,
};

const LS_INDICATORS = 'cauce:tv-indicators-v1';
const LS_LEVELS = 'cauce:tv-levels-v1';
const LS_TRENDS = 'cauce:tv-trends-v1';

const OPTION_MAP: Record<string, string> = {
  '^GSPC': 'SPX',
  '^NDX': 'NDX',
  SPY: 'SPY',
  QQQ: 'QQQ',
  IWM: 'IWM',
  TLT: 'TLT',
  HYG: 'HYG',
  GLD: 'GLD',
  NVDA: 'NVDA',
  AAPL: 'AAPL',
  TSLA: 'TSLA',
  MSFT: 'MSFT',
  META: 'META',
  AMZN: 'AMZN',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function formatCompactVol(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
}

function buildLineData(
  candles: ChartCandle[],
  values: Array<number | null>
): Array<{ time: UTCTimestamp; value: number }> {
  const out: Array<{ time: UTCTimestamp; value: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out.push({ time: candles[i].time as UTCTimestamp, value: v });
    }
  }
  return out;
}

export function AssetChartPanel({
  symbol,
  label,
  decimals = 2,
  unit = '',
  darkMode,
  onJumpToOptions,
  onCreateNote,
  height = 380,
}: AssetChartPanelProps) {
  // Active timeframe / range request
  const [reqSpec, setReqSpec] = useState<{ range: string; interval: string; tfId: string; quickId: string | null }>({
    range: '1y',
    interval: '1d',
    tfId: '1d',
    quickId: '1y',
  });
  const [chartStyle, setChartStyle] = useState<ChartStyle>('candles');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('normal');
  const [tool, setTool] = useState<DrawTool>('cursor');
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [indicators, setIndicators] = useState<IndicatorPrefs>(() => ({
    ...DEFAULT_INDICATORS,
    ...readStorage<Partial<IndicatorPrefs>>(LS_INDICATORS, {}),
  }));

  const [data, setData] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Per-symbol persisted drawings
  const [levels, setLevels] = useState<HorizontalLevel[]>(
    () => readStorage<Record<string, HorizontalLevel[]>>(LS_LEVELS, {})[symbol.toUpperCase()] ?? []
  );
  const [trends, setTrends] = useState<TrendLine[]>(
    () => readStorage<Record<string, TrendLine[]>>(LS_TRENDS, {})[symbol.toUpperCase()] ?? []
  );
  const [pendingTrend, setPendingTrend] = useState<TrendPoint | null>(null);
  const [measureA, setMeasureA] = useState<TrendPoint | null>(null);
  const [measureB, setMeasureB] = useState<TrendPoint | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    idx: number;
    price?: number;
  } | null>(null);
  const [overlayTick, setOverlayTick] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const savedRangeRef = useRef<{ key: string; from: number; to: number } | null>(null);
  const toolRef = useRef<DrawTool>(tool);
  const pendingTrendRef = useRef<TrendPoint | null>(pendingTrend);
  const measureARef = useRef<TrendPoint | null>(measureA);
  const measureBRef = useRef<TrendPoint | null>(measureB);
  const indMenuRef = useRef<HTMLDivElement | null>(null);
  const rafOverlayRef = useRef<number | null>(null);

  toolRef.current = tool;
  pendingTrendRef.current = pendingTrend;
  measureARef.current = measureA;
  measureBRef.current = measureB;

  const dataKey = `${symbol}:${reqSpec.range}:${reqSpec.interval}`;
  const isIntraday = useMemo(() => {
    const tf = TIMEFRAME_PRESETS.find((t) => t.id === reqSpec.tfId);
    return tf ? tf.intraday : reqSpec.range === '1d' || reqSpec.range === '5d';
  }, [reqSpec.tfId, reqSpec.range]);

  const activeIndicatorCount = useMemo(
    () => Object.values(indicators).filter(Boolean).length,
    [indicators]
  );

  // Sync drawings when symbol changes
  useEffect(() => {
    const allLevels = readStorage<Record<string, HorizontalLevel[]>>(LS_LEVELS, {});
    const allTrends = readStorage<Record<string, TrendLine[]>>(LS_TRENDS, {});
    setLevels(allLevels[symbol.toUpperCase()] ?? []);
    setTrends(allTrends[symbol.toUpperCase()] ?? []);
    setPendingTrend(null);
    setMeasureA(null);
    setMeasureB(null);
    setHoverInfo(null);
  }, [symbol]);

  // Persist indicators
  useEffect(() => {
    writeStorage(LS_INDICATORS, indicators);
  }, [indicators]);

  // Close indicator dropdown on outside click
  useEffect(() => {
    if (!indicatorsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (indMenuRef.current && !indMenuRef.current.contains(e.target as Node)) {
        setIndicatorsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [indicatorsOpen]);

  // Escape exits fullscreen or active drawing tool
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (indicatorsOpen) {
          setIndicatorsOpen(false);
        } else if (tool !== 'cursor' || pendingTrend || measureA) {
          setTool('cursor');
          setPendingTrend(null);
          setMeasureA(null);
          setMeasureB(null);
        } else if (fullscreen) {
          setFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen, indicatorsOpen, tool, pendingTrend, measureA]);

  // Lock body scroll in fullscreen
  useEffect(() => {
    if (!fullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [fullscreen]);

  // Fetch candles from /api/chart
  useEffect(() => {
    let active = true;
    const load = (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      fetch(
        `/api/chart?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(reqSpec.range)}&interval=${encodeURIComponent(reqSpec.interval)}`
      )
        .then(async (r) => {
          const json = await r.json();
          if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
          return json as ChartResponse;
        })
        .then((res) => {
          if (!active) return;
          setData(res);
          setError(null);
          if (!silent) setLoading(false);
        })
        .catch((err) => {
          if (active && !silent) {
            setError(err instanceof Error ? err.message : 'Error cargando gráfico.');
            setLoading(false);
          }
        });
    };

    load(false);

    const isAutoEnabled = () => {
      try {
        const raw = localStorage.getItem('cauce:autorefresh');
        if (!raw) return true;
        const parsed = JSON.parse(raw) as { enabled?: boolean };
        return parsed.enabled !== false;
      } catch {
        return true;
      }
    };

    const intervalMs = reqSpec.interval === '1m' ? 15_000 : isIntraday ? 30_000 : 60_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && isAutoEnabled()) load(true);
    }, intervalMs);

    const onVis = () => {
      if (document.visibilityState === 'visible' && isAutoEnabled()) load(true);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [symbol, reqSpec.range, reqSpec.interval, isIntraday]);

  const rawCandles = data?.candles ?? [];
  const displayCandles = useMemo(
    () => (chartStyle === 'heikin' ? toHeikinAshi(rawCandles) : rawCandles),
    [rawCandles, chartStyle]
  );

  // Precompute technical indicators on raw close/OHLCV
  const indSeries = useMemo(() => {
    const closes = rawCandles.map((c) => c.close);
    return {
      sma20: computeSMAValues(closes, 20),
      sma50: computeSMAValues(closes, 50),
      sma200: computeSMAValues(closes, 200),
      ema9: computeEMAValues(closes, 9),
      ema21: computeEMAValues(closes, 21),
      bb: computeBollinger(rawCandles, 20, 2),
      vwap: computeVWAP(rawCandles, isIntraday),
      rsi: computeRSI(rawCandles, 14),
      macd: computeMACD(rawCandles, 12, 26, 9),
    };
  }, [rawCandles, isIntraday]);

  // Fast time -> index lookup for legend
  const timeToIdx = useMemo(() => {
    const map = new Map<number, number>();
    rawCandles.forEach((c, i) => map.set(c.time, i));
    return map;
  }, [rawCandles]);

  const bumpOverlay = useCallback(() => {
    if (rafOverlayRef.current !== null) return;
    rafOverlayRef.current = window.requestAnimationFrame(() => {
      rafOverlayRef.current = null;
      setOverlayTick((t) => t + 1);
    });
  }, []);

  const persistLevels = useCallback(
    (next: HorizontalLevel[]) => {
      setLevels(next);
      const all = readStorage<Record<string, HorizontalLevel[]>>(LS_LEVELS, {});
      if (next.length > 0) all[symbol.toUpperCase()] = next;
      else delete all[symbol.toUpperCase()];
      writeStorage(LS_LEVELS, all);
    },
    [symbol]
  );

  const persistTrends = useCallback(
    (next: TrendLine[]) => {
      setTrends(next);
      const all = readStorage<Record<string, TrendLine[]>>(LS_TRENDS, {});
      if (next.length > 0) all[symbol.toUpperCase()] = next;
      else delete all[symbol.toUpperCase()];
      writeStorage(LS_TRENDS, all);
    },
    [symbol]
  );

  const levelsRef = useRef(levels);
  const trendsRef = useRef(trends);
  levelsRef.current = levels;
  trendsRef.current = trends;

  const extraPanesCount = (indicators.rsi ? 1 : 0) + (indicators.macd ? 1 : 0);
  const effectiveHeight = fullscreen
    ? Math.max(460, typeof window !== 'undefined' ? window.innerHeight - 235 : 580)
    : height + extraPanesCount * 110;

  // Build & manage TradingView Lightweight Chart instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el || displayCandles.length === 0) return;

    const bg = darkMode ? '#0E131B' : '#FFFFFF';
    const textColor = darkMode ? '#8B98AB' : '#475569';
    const gridColor = darkMode ? '#1A2230' : '#F1F5F9';
    const borderColor = darkMode ? '#222D3F' : '#E2E8F0';
    const crossColor = darkMode ? '#475569' : '#94A3B8';

    const priceScaleEnum =
      scaleMode === 'log'
        ? PriceScaleMode.Logarithmic
        : scaleMode === 'pct'
          ? PriceScaleMode.Percentage
          : PriceScaleMode.Normal;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: effectiveHeight,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor,
        fontFamily: 'JetBrains Mono, ui-monospace, SFMono-Regular, monospace',
        fontSize: 11,
        panes: {
          separatorColor: borderColor,
          separatorHoverColor: darkMode ? '#3B82F6' : '#60A5FA',
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: crossColor, width: 1, style: LineStyle.Dashed, labelBackgroundColor: darkMode ? '#1E293B' : '#0F172A' },
        horzLine: { color: crossColor, width: 1, style: LineStyle.Dashed, labelBackgroundColor: darkMode ? '#1E293B' : '#0F172A' },
      },
      rightPriceScale: {
        borderColor,
        mode: priceScaleEnum,
        scaleMargins: { top: 0.08, bottom: indicators.volume ? 0.24 : 0.08 },
      },
      timeScale: {
        borderColor,
        timeVisible: isIntraday,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 7,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    chartRef.current = chart;

    const minMove = Math.pow(10, -Math.max(0, Math.min(6, decimals)));
    const priceFormat = {
      type: 'price' as const,
      precision: decimals,
      minMove,
    };

    const upColor = '#10B981';
    const downColor = '#EF4444';
    const positive = (data?.change ?? 0) >= 0;

    let mainSeries: ISeriesApi<SeriesType>;
    if (chartStyle === 'candles' || chartStyle === 'heikin') {
      const s = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
        priceFormat,
      });
      s.setData(
        displayCandles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      mainSeries = s;
    } else if (chartStyle === 'bars') {
      const s = chart.addSeries(BarSeries, {
        upColor,
        downColor,
        priceFormat,
      });
      s.setData(
        displayCandles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      mainSeries = s;
    } else if (chartStyle === 'area') {
      const stroke = positive ? upColor : downColor;
      const s = chart.addSeries(AreaSeries, {
        lineColor: stroke,
        lineWidth: 2,
        topColor: positive ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.28)',
        bottomColor: positive ? 'rgba(16,185,129,0.02)' : 'rgba(239,68,68,0.02)',
        priceFormat,
      });
      s.setData(rawCandles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      mainSeries = s;
    } else {
      const stroke = positive ? upColor : downColor;
      const s = chart.addSeries(LineSeries, {
        color: stroke,
        lineWidth: 2,
        priceFormat,
      });
      s.setData(rawCandles.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })));
      mainSeries = s;
    }

    mainSeriesRef.current = mainSeries;

    // Previous close reference line
    if (data?.previousClose && Number.isFinite(data.previousClose)) {
      mainSeries.createPriceLine({
        price: data.previousClose,
        color: darkMode ? '#334155' : '#94A3B8',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: 'Prev',
      });
    }

    // Volume histogram inside main pane (TradingView default placement)
    if (indicators.volume && rawCandles.some((c) => c.volume > 0)) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume-scale',
      });
      chart.priceScale('volume-scale').applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
      });
      volSeries.setData(
        rawCandles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(16,185,129,0.34)' : 'rgba(239,68,68,0.34)',
        }))
      );
    }

    // Overlay moving averages & bands
    const addLineOverlay = (vals: Array<number | null>, color: string, width = 1.5, style = LineStyle.Solid, title = '') => {
      const pts = buildLineData(rawCandles, vals);
      if (pts.length === 0) return;
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth: (width >= 2 ? 2 : 1) as 1 | 2,
        lineStyle: style,
        priceLineVisible: false,
        lastValueVisible: Boolean(title),
        crosshairMarkerVisible: false,
        title,
      });
      s.setData(pts);
    };

    if (indicators.sma20) addLineOverlay(indSeries.sma20, '#F59E0B', 1, LineStyle.Solid, 'SMA20');
    if (indicators.sma50) addLineOverlay(indSeries.sma50, '#3B82F6', 1, LineStyle.Solid, 'SMA50');
    if (indicators.sma200) addLineOverlay(indSeries.sma200, '#8B5CF6', 2, LineStyle.Solid, 'SMA200');
    if (indicators.ema9) addLineOverlay(indSeries.ema9, '#06B6D4', 1, LineStyle.Solid, 'EMA9');
    if (indicators.ema21) addLineOverlay(indSeries.ema21, '#EC4899', 1, LineStyle.Solid, 'EMA21');
    if (indicators.vwap) addLineOverlay(indSeries.vwap, '#EAB308', 2, LineStyle.Dashed, 'VWAP');
    if (indicators.bollinger) {
      addLineOverlay(indSeries.bb.upper, 'rgba(99,102,241,0.75)', 1, LineStyle.Solid);
      addLineOverlay(indSeries.bb.middle, 'rgba(99,102,241,0.45)', 1, LineStyle.Dotted);
      addLineOverlay(indSeries.bb.lower, 'rgba(99,102,241,0.75)', 1, LineStyle.Solid);
    }

    // Bottom pane 1: RSI (14)
    let nextPane = 1;
    if (indicators.rsi) {
      const pIdx = nextPane++;
      const rsiData = buildLineData(rawCandles, indSeries.rsi);
      const rsiSeries = chart.addSeries(
        LineSeries,
        {
          color: '#A855F7',
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          title: 'RSI 14',
          priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
        },
        pIdx
      );
      rsiSeries.setData(rsiData);
      rsiSeries.createPriceLine({
        price: 70,
        color: 'rgba(239,68,68,0.55)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: 'rgba(16,185,129,0.55)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '',
      });
      chart.panes()[pIdx]?.setStretchFactor(0.32);
    }

    // Bottom pane 2: MACD (12, 26, 9)
    if (indicators.macd) {
      const pIdx = nextPane++;
      const histData: Array<{ time: UTCTimestamp; value: number; color: string }> = [];
      for (let i = 0; i < rawCandles.length; i++) {
        const h = indSeries.macd.histogram[i];
        if (typeof h === 'number' && Number.isFinite(h)) {
          histData.push({
            time: rawCandles[i].time as UTCTimestamp,
            value: h,
            color: h >= 0 ? 'rgba(16,185,129,0.65)' : 'rgba(239,68,68,0.65)',
          });
        }
      }
      const histSeries = chart.addSeries(
        HistogramSeries,
        {
          priceLineVisible: false,
          lastValueVisible: false,
        },
        pIdx
      );
      histSeries.setData(histData);

      const macdLine = chart.addSeries(
        LineSeries,
        {
          color: '#3B82F6',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: true,
          title: 'MACD',
        },
        pIdx
      );
      macdLine.setData(buildLineData(rawCandles, indSeries.macd.macd));

      const sigLine = chart.addSeries(
        LineSeries,
        {
          color: '#F97316',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: true,
          title: 'Señal',
        },
        pIdx
      );
      sigLine.setData(buildLineData(rawCandles, indSeries.macd.signal));
      chart.panes()[pIdx]?.setStretchFactor(0.34);
    }

    // Restore zoom/pan when toggling indicators/theme on same series, else fit cleanly
    const saved = savedRangeRef.current;
    if (saved && saved.key === dataKey) {
      try {
        chart.timeScale().setVisibleLogicalRange({ from: saved.from, to: saved.to });
      } catch {
        chart.timeScale().fitContent();
      }
    } else {
      chart.timeScale().fitContent();
    }

    // Subscribe crosshair for live OHLCV legend
    chart.subscribeCrosshairMove((param) => {
      if (!param.point || param.time === undefined) {
        setHoverInfo(null);
        return;
      }
      const idx = timeToIdx.get(Number(param.time));
      if (idx !== undefined) {
        setHoverInfo({ idx });
      }
    });

    // Subscribe range change for trendline/ruler SVG sync + range preservation
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range) {
        savedRangeRef.current = { key: dataKey, from: range.from, to: range.to };
      }
      bumpOverlay();
    });

    // Click handler for drawing tools (Horizontal level, Trendline, Measure)
    chart.subscribeClick((param) => {
      const currentTool = toolRef.current;
      if (currentTool === 'cursor' || !param.point) return;
      const price = mainSeries.coordinateToPrice(param.point.y);
      if (price === null || !Number.isFinite(price)) return;

      if (currentTool === 'hline') {
        const next: HorizontalLevel[] = [
          ...levelsRef.current,
          { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, price: Number(price.toFixed(decimals + 2)) },
        ];
        persistLevels(next);
        setTool('cursor');
        return;
      }

      const rawTime = param.time !== undefined ? Number(param.time) : null;
      const fallbackIdx = Math.max(0, rawCandles.length - 1);
      const time = rawTime !== null && Number.isFinite(rawTime) ? rawTime : rawCandles[fallbackIdx]?.time;
      if (time === undefined) return;

      if (currentTool === 'trend') {
        const pending = pendingTrendRef.current;
        if (!pending) {
          setPendingTrend({ time, price });
        } else {
          const next: TrendLine[] = [
            ...trendsRef.current,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              a: pending,
              b: { time, price },
            },
          ];
          persistTrends(next);
          setPendingTrend(null);
          setTool('cursor');
        }
        return;
      }

      if (currentTool === 'measure') {
        if (!measureARef.current || measureBRef.current) {
          setMeasureA({ time, price });
          setMeasureB(null);
        } else {
          setMeasureB({ time, price });
        }
      }
    });

    // Responsive width sync
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) {
        chart.applyOptions({ width: Math.floor(w) });
        bumpOverlay();
      }
    });
    ro.observe(el);

    bumpOverlay();

    return () => {
      ro.disconnect();
      if (rafOverlayRef.current !== null) {
        window.cancelAnimationFrame(rafOverlayRef.current);
        rafOverlayRef.current = null;
      }
      priceLinesRef.current = [];
      mainSeriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [
    dataKey,
    data?.change,
    data?.previousClose,
    displayCandles,
    rawCandles,
    indSeries,
    darkMode,
    chartStyle,
    scaleMode,
    indicators,
    effectiveHeight,
    decimals,
    isIntraday,
    timeToIdx,
    bumpOverlay,
    persistLevels,
    persistTrends,
  ]);

  // Sync user horizontal S/R price lines without recreating the chart
  useEffect(() => {
    const s = mainSeriesRef.current;
    if (!s) return;
    for (const pl of priceLinesRef.current) {
      try {
        s.removePriceLine(pl);
      } catch {
        // ignore
      }
    }
    priceLinesRef.current = levels.map((lv) =>
      s.createPriceLine({
        price: lv.price,
        color: '#3B82F6',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Nivel',
      })
    );
  }, [levels, dataKey, chartStyle, darkMode, indicators, scaleMode, effectiveHeight]);

  // Compute screen-space coordinates for trendlines & measurement overlay
  const overlayGeometry = useMemo(() => {
    // Depend on overlayTick so coordinates recompute on pan/zoom/resize
    void overlayTick;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    if (!chart || !series) return { lines: [], measureRect: null };

    const ts = chart.timeScale();
    const toXY = (pt: TrendPoint) => {
      const x = ts.timeToCoordinate(pt.time as UTCTimestamp);
      const y = series.priceToCoordinate(pt.price);
      if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x: Number(x), y: Number(y) };
    };

    const lines = trends
      .map((tr) => {
        const a = toXY(tr.a);
        const b = toXY(tr.b);
        if (!a || !b) return null;
        return { id: tr.id, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
      })
      .filter((x): x is { id: string; x1: number; y1: number; x2: number; y2: number } => x !== null);

    let measureRect: {
      x: number;
      y: number;
      w: number;
      h: number;
      pct: number;
      diff: number;
      bars: number;
      dur: string;
      up: boolean;
      labelX: number;
      labelY: number;
    } | null = null;

    if (measureA && measureB) {
      const a = toXY(measureA);
      const b = toXY(measureB);
      if (a && b) {
        const diff = measureB.price - measureA.price;
        const pct = measureA.price !== 0 ? (diff / measureA.price) * 100 : 0;
        const iA = timeToIdx.get(measureA.time) ?? 0;
        const iB = timeToIdx.get(measureB.time) ?? 0;
        const bars = Math.abs(iB - iA);
        const dur = formatDurationES(measureB.time - measureA.time);
        measureRect = {
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: Math.max(2, Math.abs(b.x - a.x)),
          h: Math.max(2, Math.abs(b.y - a.y)),
          pct,
          diff,
          bars,
          dur,
          up: diff >= 0,
          labelX: (a.x + b.x) / 2,
          labelY: Math.max(28, Math.min(a.y, b.y) - 10),
        };
      }
    }

    return { lines, measureRect };
  }, [overlayTick, trends, measureA, measureB, timeToIdx]);

  const handleZoom = (direction: 'in' | 'out') => {
    const chart = chartRef.current;
    if (!chart) return;
    const lr = chart.timeScale().getVisibleLogicalRange();
    if (!lr) return;
    const span = lr.to - lr.from;
    const delta = span * 0.22;
    if (direction === 'in') {
      if (span <= 8) return;
      chart.timeScale().setVisibleLogicalRange({ from: lr.from + delta, to: lr.to });
    } else {
      chart.timeScale().setVisibleLogicalRange({ from: lr.from - delta, to: lr.to });
    }
  };

  const handleFit = () => {
    const chart = chartRef.current;
    if (!chart) return;
    savedRangeRef.current = null;
    chart.timeScale().fitContent();
    chart.priceScale('right').applyOptions({ autoScale: true });
    bumpOverlay();
  };

  const handleSelectTimeframe = (tfId: string) => {
    const tf = TIMEFRAME_PRESETS.find((t) => t.id === tfId);
    if (!tf) return;
    savedRangeRef.current = null;
    setReqSpec({ range: tf.range, interval: tf.interval, tfId: tf.id, quickId: null });
  };

  const handleSelectQuickRange = (qId: string) => {
    const q = QUICK_RANGE_PRESETS.find((item) => item.id === qId);
    if (!q) return;
    savedRangeRef.current = null;
    setReqSpec({ range: q.range, interval: q.interval, tfId: q.tfId, quickId: q.id });
  };

  const toggleIndicator = (key: keyof IndicatorPrefs) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeIdx = hoverInfo?.idx ?? Math.max(0, rawCandles.length - 1);
  const activeCandle = rawCandles[activeIdx] ?? null;
  const activePrev = activeIdx > 0 ? rawCandles[activeIdx - 1] : null;
  const candleChgPct =
    activeCandle && activePrev && activePrev.close > 0
      ? ((activeCandle.close - activePrev.close) / activePrev.close) * 100
      : activeCandle && activeCandle.open > 0
        ? ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100
        : 0;
  const candleUp = activeCandle ? activeCandle.close >= activeCandle.open : true;

  const positive = (data?.change ?? 0) >= 0;
  const mappedOptionTicker = OPTION_MAP[symbol.toUpperCase()];

  const wrapperClass = fullscreen
    ? 'fixed inset-0 z-50 bg-white dark:bg-[#0B0F16] p-4 sm:p-5 flex flex-col gap-3 overflow-auto'
    : 'bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl p-4 sm:p-5 flex flex-col gap-3';

  return (
    <div className={wrapperClass}>
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#8B98AB] font-mono">
            <span>{symbol}</span>
            {data?.currency && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.currency}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{TIMEFRAME_PRESETS.find((t) => t.id === reqSpec.tfId)?.hint ?? reqSpec.interval}</span>
            {chartStyle === 'heikin' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-600 dark:text-blue-400">Heikin-Ashi</span>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-3 mt-0.5">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {label || data?.name || symbol}
            </h2>
            {data && (
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-50">
                  {formatNumber(data.price, decimals)}
                  {unit}
                </span>
                <span
                  className={`text-sm font-medium ${
                    positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatSigned(data.change, decimals)} ({formatSigned(data.changePercent, 2, '%')})
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {mappedOptionTicker && onJumpToOptions && (
            <button
              type="button"
              onClick={() => onJumpToOptions(mappedOptionTicker)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors whitespace-nowrap"
            >
              Opciones {mappedOptionTicker}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onCreateNote && (
            <button
              type="button"
              onClick={() => onCreateNote(symbol)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Anotar
            </button>
          )}
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E] transition-colors whitespace-nowrap"
            title={fullscreen ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {fullscreen ? 'Salir' : 'Ampliar'}
          </button>
        </div>
      </div>

      {/* TradingView Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-b border-slate-100 dark:border-[#1B2330] py-2">
        {/* Timeframes */}
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {TIMEFRAME_PRESETS.map((tf) => {
            const active = reqSpec.tfId === tf.id && !reqSpec.quickId;
            const softActive = reqSpec.tfId === tf.id && Boolean(reqSpec.quickId);
            return (
              <button
                key={tf.id}
                type="button"
                onClick={() => handleSelectTimeframe(tf.id)}
                title={tf.hint}
                className={`px-2 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : softActive
                      ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#19212E]'
                }`}
              >
                {tf.label}
              </button>
            );
          })}
        </div>

        {/* Right Controls: Style + Indicators + Tools + Scale */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Type */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(
              [
                { id: 'candles', label: 'Velas', icon: CandlestickChart },
                { id: 'heikin', label: 'HA', icon: null },
                { id: 'bars', label: 'Barras', icon: null },
                { id: 'area', label: 'Área', icon: null },
                { id: 'line', label: 'Línea', icon: LineChartIcon },
              ] as const
            ).map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setChartStyle(s.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    chartStyle === s.id
                      ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title={s.id === 'heikin' ? 'Velas Heikin-Ashi' : s.label}
                >
                  {Icon && <Icon className="w-3 h-3" />}
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Indicators Popover */}
          <div ref={indMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIndicatorsOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                indicatorsOpen
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Indicadores
              <span className="font-mono text-[10px] opacity-75">{activeIndicatorCount}</span>
            </button>

            {indicatorsOpen && (
              <div className="absolute right-0 mt-1.5 w-60 z-40 rounded-xl border border-slate-200 dark:border-[#273244] bg-white dark:bg-[#11161F] shadow-xl p-2 flex flex-col gap-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Superposición en precio
                </div>
                {(
                  [
                    { key: 'sma20', label: 'SMA 20', color: '#F59E0B' },
                    { key: 'sma50', label: 'SMA 50', color: '#3B82F6' },
                    { key: 'sma200', label: 'SMA 200', color: '#8B5CF6' },
                    { key: 'ema9', label: 'EMA 9', color: '#06B6D4' },
                    { key: 'ema21', label: 'EMA 21', color: '#EC4899' },
                    { key: 'bollinger', label: 'Bollinger (20, 2)', color: '#6366F1' },
                    { key: 'vwap', label: 'VWAP (sesión)', color: '#EAB308' },
                    { key: 'volume', label: 'Volumen histograma', color: '#10B981' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleIndicator(item.key)}
                    className="flex items-center justify-between px-2 py-1.5 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-[#1A2230] text-slate-700 dark:text-slate-200"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono ${
                        indicators[item.key] ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {indicators[item.key] ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
                <div className="my-1 border-t border-slate-100 dark:border-[#1E2633]" />
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Paneles inferiores
                </div>
                {(
                  [
                    { key: 'rsi', label: 'RSI (14)', color: '#A855F7' },
                    { key: 'macd', label: 'MACD (12, 26, 9)', color: '#3B82F6' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleIndicator(item.key)}
                    className="flex items-center justify-between px-2 py-1.5 rounded-md text-xs hover:bg-slate-100 dark:hover:bg-[#1A2230] text-slate-700 dark:text-slate-200"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono ${
                        indicators[item.key] ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {indicators[item.key] ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Drawing Tools */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(
              [
                { id: 'cursor', title: 'Cursor / explorar', icon: MousePointer2 },
                { id: 'hline', title: 'Añadir nivel horizontal (clic en precio)', icon: MinusCircle },
                { id: 'trend', title: 'Línea de tendencia (2 clics)', icon: TrendingUp },
                { id: 'measure', title: 'Regla % y barras (2 clics)', icon: Ruler },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTool(t.id);
                    setPendingTrend(null);
                    if (t.id !== 'measure') {
                      setMeasureA(null);
                      setMeasureB(null);
                    }
                  }}
                  title={t.title}
                  className={`p-1.5 rounded-md transition-colors ${
                    tool === t.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
            {(levels.length > 0 || trends.length > 0 || measureA) && (
              <button
                type="button"
                onClick={() => {
                  persistLevels([]);
                  persistTrends([]);
                  setPendingTrend(null);
                  setMeasureA(null);
                  setMeasureB(null);
                }}
                title="Borrar todos los dibujos de este activo"
                className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Scale & Zoom */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            {(
              [
                { id: 'normal', label: 'Lin' },
                { id: 'log', label: 'Log' },
                { id: 'pct', label: '%' },
              ] as const
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScaleMode(sc.id)}
                className={`px-1.5 py-1 text-[10px] font-mono rounded-md transition-colors ${
                  scaleMode === sc.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white'
                }`}
                title={`Escala ${sc.label}`}
              >
                {sc.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleZoom('in')}
              className="p-1 text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white rounded"
              title="Acercar"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom('out')}
              className="p-1 text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white rounded"
              title="Alejar"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              className="p-1 text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white rounded"
              title="Ajustar / auto-escala"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Active Tool Hint Banner (only when drawing) */}
      {tool !== 'cursor' && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-200">
          <span className="flex items-center gap-2">
            <Crosshair className="w-3.5 h-3.5" />
            {tool === 'hline' && 'Haz clic en cualquier nivel de precio para fijar una línea horizontal.'}
            {tool === 'trend' &&
              (!pendingTrend
                ? 'Haz clic en el punto inicial de la línea de tendencia.'
                : 'Haz clic en el punto final para completar la línea de tendencia.')}
            {tool === 'measure' &&
              (!measureA || measureB
                ? 'Haz clic en la vela de inicio para medir variación %, precio y duración.'
                : 'Haz clic en la vela de destino para completar la medición.')}
          </span>
          <button
            type="button"
            onClick={() => {
              setTool('cursor');
              setPendingTrend(null);
            }}
            className="text-blue-700 dark:text-blue-300 font-medium hover:underline whitespace-nowrap"
          >
            Cancelar (Esc)
          </button>
        </div>
      )}

      {/* Main TradingView Canvas Area */}
      <div
        className={`relative w-full rounded-lg overflow-hidden border border-slate-100 dark:border-[#1B2330] ${
          tool !== 'cursor' ? 'cursor-crosshair' : ''
        }`}
        style={{ height: effectiveHeight }}
      >
        {/* Live OHLCV + Indicator Legend (top-left, like TradingView) */}
        {activeCandle && !error && (
          <div className="pointer-events-none absolute top-2 left-2.5 z-20 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums bg-white/80 dark:bg-[#0E131B]/80 backdrop-blur-sm px-2 py-1 rounded-md border border-slate-200/70 dark:border-[#1E2736]/80">
            <span className="text-slate-500 dark:text-[#8B98AB]">{activeCandle.label}</span>
            <span className="text-slate-500 dark:text-[#7D899B]">
              A <strong className="text-slate-900 dark:text-slate-100">{formatNumber(activeCandle.open, decimals)}</strong>
            </span>
            <span className="text-slate-500 dark:text-[#7D899B]">
              M <strong className="text-slate-900 dark:text-slate-100">{formatNumber(activeCandle.high, decimals)}</strong>
            </span>
            <span className="text-slate-500 dark:text-[#7D899B]">
              m <strong className="text-slate-900 dark:text-slate-100">{formatNumber(activeCandle.low, decimals)}</strong>
            </span>
            <span className="text-slate-500 dark:text-[#7D899B]">
              C{' '}
              <strong className={candleUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                {formatNumber(activeCandle.close, decimals)} ({formatSigned(candleChgPct, 2, '%')})
              </strong>
            </span>
            {activeCandle.volume > 0 && (
              <span className="text-slate-500 dark:text-[#7D899B]">
                Vol <strong className="text-slate-800 dark:text-slate-200">{formatCompactVol(activeCandle.volume)}</strong>
              </span>
            )}
            {indicators.sma20 && indSeries.sma20[activeIdx] !== null && (
              <span className="text-amber-600 dark:text-amber-400">
                SMA20 {formatNumber(indSeries.sma20[activeIdx] as number, decimals)}
              </span>
            )}
            {indicators.sma50 && indSeries.sma50[activeIdx] !== null && (
              <span className="text-blue-600 dark:text-blue-400">
                SMA50 {formatNumber(indSeries.sma50[activeIdx] as number, decimals)}
              </span>
            )}
            {indicators.rsi && indSeries.rsi[activeIdx] !== null && (
              <span className="text-purple-600 dark:text-purple-400">
                RSI {(indSeries.rsi[activeIdx] as number).toFixed(1)}
              </span>
            )}
          </div>
        )}

        {/* Loading Overlay */}
        {loading && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-white/70 dark:bg-[#0E131B]/70 text-xs font-mono text-slate-500 dark:text-[#8B98AB]">
            Cargando velas {symbol} ({reqSpec.interval})...
          </div>
        )}

        {/* Error Overlay */}
        {error && !loading && (
          <div className="h-full flex items-center justify-center text-sm text-rose-600 dark:text-rose-400 px-4 text-center">
            {error}
          </div>
        )}

        {/* Lightweight Charts Canvas Mount */}
        <div ref={containerRef} className="w-full h-full" />

        {/* Synced SVG Drawing Overlay (Trendlines & Ruler) */}
        {(overlayGeometry.lines.length > 0 || overlayGeometry.measureRect) && (
          <svg className="pointer-events-none absolute inset-0 z-10 w-full h-full overflow-visible">
            {overlayGeometry.lines.map((ln) => (
              <g key={ln.id}>
                <line
                  x1={ln.x1}
                  y1={ln.y1}
                  x2={ln.x2}
                  y2={ln.y2}
                  stroke="#3B82F6"
                  strokeWidth={2}
                />
                <circle cx={ln.x1} cy={ln.y1} r={3.5} fill="#3B82F6" />
                <circle cx={ln.x2} cy={ln.y2} r={3.5} fill="#3B82F6" />
              </g>
            ))}

            {overlayGeometry.measureRect && (
              <g>
                <rect
                  x={overlayGeometry.measureRect.x}
                  y={overlayGeometry.measureRect.y}
                  width={overlayGeometry.measureRect.w}
                  height={overlayGeometry.measureRect.h}
                  fill={overlayGeometry.measureRect.up ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)'}
                  stroke={overlayGeometry.measureRect.up ? '#10B981' : '#EF4444'}
                  strokeWidth={1.25}
                  strokeDasharray="4 3"
                />
                <g transform={`translate(${overlayGeometry.measureRect.labelX}, ${overlayGeometry.measureRect.labelY})`}>
                  <rect
                    x={-88}
                    y={-22}
                    width={176}
                    height={22}
                    rx={5}
                    fill={overlayGeometry.measureRect.up ? '#059669' : '#DC2626'}
                  />
                  <text
                    x={0}
                    y={-7}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize={10.5}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={600}
                  >
                    {formatSigned(overlayGeometry.measureRect.pct, 2, '%')} · {overlayGeometry.measureRect.bars} v ·{' '}
                    {overlayGeometry.measureRect.dur}
                  </text>
                </g>
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Saved Levels / Trendlines removable chips */}
      {(levels.length > 0 || trends.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
          {levels.map((lv) => (
            <span
              key={lv.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/50"
            >
              H {formatNumber(lv.price, decimals)}
              <button
                type="button"
                onClick={() => persistLevels(levels.filter((x) => x.id !== lv.id))}
                className="hover:text-rose-500"
                title="Quitar nivel"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          {trends.map((tr, i) => (
            <span
              key={tr.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#171E2A] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#243041]"
            >
              Tendencia #{i + 1}
              <button
                type="button"
                onClick={() => persistTrends(trends.filter((x) => x.id !== tr.id))}
                className="hover:text-rose-500"
                title="Quitar línea de tendencia"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Bottom Quick Range Bar (TradingView style) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {QUICK_RANGE_PRESETS.map((q) => {
            const active = reqSpec.quickId === q.id;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => handleSelectQuickRange(q.id)}
                className={`px-2 py-1 font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-200 dark:bg-[#253042] text-slate-900 dark:text-white font-semibold'
                    : 'text-slate-500 dark:text-[#7D899B] hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#19212E]'
                }`}
              >
                {q.label}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] text-slate-400 dark:text-[#6B7A90] font-mono whitespace-nowrap">
          Rueda: zoom · Arrastrar: mover · Eje Y: escala
        </div>
      </div>
    </div>
  );
}
