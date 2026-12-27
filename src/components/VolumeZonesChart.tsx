import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellPlus, Check, Copy, MapPin, Maximize2, Minimize2, Minus, Plus, RotateCcw, Ruler, X } from 'lucide-react';
import type { ChartCandle, ChartResponse, StrikeExposure } from '../types/terminal';
import { getAssetMeta, resolveChartSymbol } from '../lib/assetMeta';
import { formatNumber, formatSigned } from '../lib/format';
import { computeBollinger, computeEMAValues, computeSMAValues, computeVWAP, toHeikinAshi } from '../lib/indicators';

export type ZoneId = 'techo' | 'libre' | 'liquidez' | 'iman' | 'suelo';

interface ZoneDef {
  id: ZoneId;
  label: string;
  price: number;
  strength: number; // 1..5 -> f1..f5
  volSharePct: number;
  subtitle: string;
  meaning: string;
  breakNote: string;
  sourceLabel: string;
  bandLight: string;
  bandDark: string;
  boxBg: string;
  boxText: string;
  accentHex: string;
}

interface CustomLevel {
  id: string;
  price: number;
  label: string;
}

interface MeasurePoint {
  candleIdx: number; // index inside full candles array
  price: number;
}

interface VolumeZonesChartProps {
  symbol: string;
  darkMode: boolean;
  /** Optional real options walls overlaid as TECHO / SUELO / LIQUIDEZ */
  callWall?: number | null;
  putWall?: number | null;
  gammaFlip?: number | null;
  strikes?: StrikeExposure[];
  title?: string;
  autoRefresh?: boolean;
  modeLabel?: string;
  onCreateAlert?: (symbol: string, targetPrice: number, condition: 'above' | 'below', note: string) => void;
}

type RangeKey = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1wk' | '1mo';
type ToolMode = 'explore' | 'measure' | 'pin';
type VzChartStyle = 'candles' | 'heikin' | 'area' | 'line';

const RANGE_OPTIONS: Array<{
  id: RangeKey;
  label: string;
  range: string;
  interval: string;
  defaultWindow: number;
  intraday: boolean;
}> = [
  { id: '1m', label: '1m', range: '1d', interval: '1m', defaultWindow: 80, intraday: true },
  { id: '5m', label: '5m', range: '5d', interval: '5m', defaultWindow: 72, intraday: true },
  { id: '15m', label: '15m', range: '5d', interval: '15m', defaultWindow: 64, intraday: true },
  { id: '30m', label: '30m', range: '1mo', interval: '30m', defaultWindow: 60, intraday: true },
  { id: '1h', label: '1H', range: '3mo', interval: '60m', defaultWindow: 64, intraday: true },
  { id: '4h', label: '4H', range: '1y', interval: '4h', defaultWindow: 68, intraday: true },
  { id: '1d', label: '1D', range: '1y', interval: '1d', defaultWindow: 68, intraday: false },
  { id: '1wk', label: '1S', range: '5y', interval: '1wk', defaultWindow: 72, intraday: false },
  { id: '1mo', label: '1M', range: 'max', interval: '1mo', defaultWindow: 72, intraday: false },
];

const ALL_ZONE_IDS: ZoneId[] = ['techo', 'libre', 'liquidez', 'iman', 'suelo'];
const LEVELS_STORAGE_KEY = 'cauce:chart-levels-v1';

function readAllCustomLevels(): Record<string, CustomLevel[]> {
  try {
    const raw = localStorage.getItem(LEVELS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CustomLevel[]>) : {};
  } catch {
    return {};
  }
}

function saveCustomLevelsFor(symbol: string, levels: CustomLevel[]) {
  try {
    const all = readAllCustomLevels();
    if (levels.length > 0) all[symbol.toUpperCase()] = levels;
    else delete all[symbol.toUpperCase()];
    localStorage.setItem(LEVELS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

function computePriceTicks(minP: number, maxP: number, targetCount = 7): number[] {
  const span = maxP - minP;
  if (span <= 0) return [minP];
  const rough = span / targetCount;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const scaled = rough / pow;
  const step =
    scaled <= 1 ? 1 * pow : scaled <= 2 ? 2 * pow : scaled <= 2.5 ? 2.5 * pow : scaled <= 5 ? 5 * pow : 10 * pow;
  const first = Math.ceil(minP / step) * step;
  const ticks: number[] = [];
  for (let p = first; p <= maxP + step * 0.001; p += step) {
    ticks.push(Number(p.toFixed(6)));
  }
  return ticks;
}

function formatPriceES(p: number): string {
  const decimals = p >= 1000 ? 1 : p >= 100 ? 1 : 2;
  return p.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function toStrength(ratio: number): number {
  return Math.max(1, Math.min(5, Math.round(ratio * 4 + 1)));
}

export function VolumeZonesChart({
  symbol,
  darkMode,
  callWall = null,
  putWall = null,
  gammaFlip = null,
  strikes,
  title,
  autoRefresh = true,
  modeLabel = 'volumen real',
  onCreateAlert,
}: VolumeZonesChartProps) {
  const [range, setRange] = useState<RangeKey>('30m');
  const [chartStyle, setChartStyle] = useState<VzChartStyle>('candles');
  const [showSma20, setShowSma20] = useState(false);
  const [showEma21, setShowEma21] = useState(false);
  const [showVwap, setShowVwap] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [chart, setChart] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive viewport state (indices inside fullCandles)
  const [viewSize, setViewSize] = useState<number>(58);
  const [viewEnd, setViewEnd] = useState<number | null>(null); // null => pinned to latest candle

  // Interactive tool & layer states
  const [toolMode, setToolMode] = useState<ToolMode>('explore');
  const [visibleZones, setVisibleZones] = useState<Record<ZoneId, boolean>>({
    techo: true,
    libre: true,
    liquidez: true,
    iman: true,
    suelo: true,
  });
  const [showOptionsOverlay, setShowOptionsOverlay] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<ZoneId | null>(null);
  const [customLevels, setCustomLevels] = useState<CustomLevel[]>(() =>
    readAllCustomLevels()[symbol.toUpperCase()] ?? []
  );

  // Interactive pointer / hover / measurement states
  const [hoveredLocalIdx, setHoveredLocalIdx] = useState<number | null>(null);
  const [hoveredZoneId, setHoveredZoneId] = useState<ZoneId | null>(null);
  const [hoveredBinIdx, setHoveredBinIdx] = useState<number | null>(null);
  const [cursorSvg, setCursorSvg] = useState<{ x: number; y: number } | null>(null);
  const [cursorWrap, setCursorWrap] = useState<{ x: number; y: number } | null>(null);
  const [measureA, setMeasureA] = useState<MeasurePoint | null>(null);
  const [measureB, setMeasureB] = useState<MeasurePoint | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [alertSavedKey, setAlertSavedKey] = useState<string | null>(null);

  // Drag-to-pan ref
  const dragRef = useRef<{
    startX: number;
    startEnd: number;
    moved: boolean;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const meta = getAssetMeta(symbol);
  const chartSym = resolveChartSymbol(symbol);
  const rangeCfg = RANGE_OPTIONS.find((r) => r.id === range) ?? RANGE_OPTIONS[1];

  // Sync custom levels when symbol changes
  useEffect(() => {
    setCustomLevels(readAllCustomLevels()[symbol.toUpperCase()] ?? []);
    setSelectedZoneId(null);
    setMeasureA(null);
    setMeasureB(null);
    setViewEnd(null);
  }, [symbol]);

  // Escape key clears active tool/measurement/selection or exits fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (toolMode !== 'explore' || measureA || selectedZoneId) {
          setToolMode('explore');
          setMeasureA(null);
          setMeasureB(null);
          setSelectedZoneId(null);
        } else if (fullscreen) {
          setFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toolMode, measureA, selectedZoneId, fullscreen]);

  // Load real OHLCV candles from backend
  useEffect(() => {
    let active = true;
    const load = (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      fetch(
        `/api/chart?symbol=${encodeURIComponent(chartSym)}&range=${encodeURIComponent(rangeCfg.range)}&interval=${encodeURIComponent(rangeCfg.interval)}`
      )
        .then(async (r) => {
          const json = await r.json();
          if (!r.ok) throw new Error(json?.error || `HTTP ${r.status}`);
          return json as ChartResponse;
        })
        .then((res) => {
          if (!active) return;
          setChart(res);
          setError(null);
          if (!silent) {
            setViewSize(rangeCfg.defaultWindow);
            setViewEnd(null);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!active || silent) return;
          setError(err instanceof Error ? err.message : 'Error cargando velas.');
          setLoading(false);
        });
    };

    load(false);
    setHoveredLocalIdx(null);
    setHoveredZoneId(null);
    setHoveredBinIdx(null);
    setMeasureA(null);
    setMeasureB(null);

    if (!autoRefresh) {
      return () => {
        active = false;
      };
    }

    const refreshMs = range === '1m' ? 15_000 : rangeCfg.intraday ? 30_000 : 60_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, refreshMs);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [chartSym, range, rangeCfg.range, rangeCfg.interval, rangeCfg.defaultWindow, rangeCfg.intraday, autoRefresh]);

  const rawFullCandles = useMemo(
    () => (chart?.candles ?? []).filter((c) => c.close > 0 && c.high > 0 && c.low > 0),
    [chart]
  );

  const fullCandles = useMemo(
    () => (chartStyle === 'heikin' ? toHeikinAshi(rawFullCandles) : rawFullCandles),
    [rawFullCandles, chartStyle]
  );

  // Full-series technical indicators (computed on real OHLCV so rolling windows are accurate at left edge)
  const fullOverlays = useMemo(() => {
    const closes = rawFullCandles.map((c) => c.close);
    return {
      sma20: computeSMAValues(closes, 20),
      ema21: computeEMAValues(closes, 21),
      vwap: computeVWAP(rawFullCandles, rangeCfg.intraday),
      bb: computeBollinger(rawFullCandles, 20, 2),
    };
  }, [rawFullCandles, rangeCfg.intraday]);

  // Compute clamped visible slice indices
  const sliceBounds = useMemo(() => {
    const total = fullCandles.length;
    if (total === 0) return { start: 0, end: 0, total: 0, size: 0 };
    const size = Math.max(18, Math.min(total, viewSize));
    const rawEnd = viewEnd === null ? total : viewEnd;
    const end = Math.max(size, Math.min(total, rawEnd));
    const start = Math.max(0, end - size);
    return { start, end, total, size };
  }, [fullCandles.length, viewSize, viewEnd]);

  const isZoomedOrPanned =
    fullCandles.length > 0 &&
    (viewEnd !== null && viewEnd < fullCandles.length ||
      Math.abs(sliceBounds.size - Math.min(fullCandles.length, rangeCfg.defaultWindow)) > 1);

  // SVG Layout geometry (constant viewBox, scales cleanly)
  const W = 1120;
  const H = 442;
  const padT = 18;
  const padB = 28;
  const plotLeft = 10;
  const plotW = 815;
  const gapRight = 18;
  const profLeft = plotLeft + plotW + gapRight;
  const profW = W - profLeft - 10;
  const priceH = 326;
  const volTop = padT + priceH + 12;
  const volH = H - volTop - padB;

  // Dynamic analysis calculated strictly from visible candle slice
  const analysis = useMemo(() => {
    const candles = fullCandles.slice(sliceBounds.start, sliceBounds.end);
    if (candles.length < 4) return null;

    let rawMin = Infinity;
    let rawMax = -Infinity;
    let maxVol = 0;
    for (const c of candles) {
      if (c.low < rawMin) rawMin = c.low;
      if (c.high > rawMax) rawMax = c.high;
      if (c.volume > maxVol) maxVol = c.volume;
    }

    const spot = chart?.price && chart.price > 0 ? chart.price : fullCandles[fullCandles.length - 1].close;

    const spanRaw = Math.max(rawMax - rawMin, spot * 0.004);
    let minP = rawMin - spanRaw * 0.09;
    let maxP = rawMax + spanRaw * 0.09;

    const considerWall = (w: number | null | undefined) => {
      if (w && w > 0 && Math.abs(w - spot) / spot <= 0.08) {
        if (w > maxP) maxP = w + spanRaw * 0.04;
        if (w < minP) minP = w - spanRaw * 0.04;
      }
    };
    considerWall(callWall);
    considerWall(putWall);
    considerWall(gammaFlip);
    for (const lv of customLevels) {
      if (lv.price >= rawMin - spanRaw * 0.5 && lv.price <= rawMax + spanRaw * 0.5) {
        if (lv.price > maxP) maxP = lv.price + spanRaw * 0.03;
        if (lv.price < minP) minP = lv.price - spanRaw * 0.03;
      }
    }

    // 28-bin Volume Profile
    const binCount = 28;
    const binStep = (maxP - minP) / binCount;
    const bins = Array.from({ length: binCount }, (_, i) => ({
      idx: i,
      low: minP + i * binStep,
      high: minP + (i + 1) * binStep,
      mid: minP + (i + 0.5) * binStep,
      vol: 0,
      callGex: 0,
      putGex: 0,
    }));

    let totalVol = 0;
    for (const c of candles) {
      const wVol = c.volume > 0 ? c.volume : 1;
      const cMin = Math.min(c.low, c.high);
      const cMax = Math.max(c.low, c.high);
      if (cMax <= cMin) {
        const idx = Math.min(binCount - 1, Math.max(0, Math.floor((c.close - minP) / binStep)));
        bins[idx].vol += wVol;
      } else {
        const iStart = Math.max(0, Math.floor((cMin - minP) / binStep));
        const iEnd = Math.min(binCount - 1, Math.floor((cMax - minP) / binStep));
        const count = iEnd - iStart + 1;
        for (let bi = iStart; bi <= iEnd; bi++) {
          bins[bi].vol += wVol / count;
        }
      }
      totalVol += wVol;
    }

    let maxOptAbs = 0;
    if (strikes && strikes.length > 0) {
      for (const s of strikes) {
        if (s.strike < minP || s.strike > maxP) continue;
        const idx = Math.min(binCount - 1, Math.max(0, Math.floor((s.strike - minP) / binStep)));
        bins[idx].callGex += Math.max(0, s.callGex);
        bins[idx].putGex += Math.abs(Math.min(0, s.putGex));
      }
      for (const b of bins) {
        maxOptAbs = Math.max(maxOptAbs, b.callGex, b.putGex);
      }
    }

    const maxBinVol = Math.max(...bins.map((b) => b.vol), 1);

    const shareAtPrice = (price: number) => {
      const idx = Math.min(binCount - 1, Math.max(0, Math.floor((price - minP) / binStep)));
      return totalVol > 0 ? (bins[idx].vol / totalVol) * 100 : 0;
    };

    const strengthAtPrice = (price: number) => {
      const idx = Math.min(binCount - 1, Math.max(0, Math.floor((price - minP) / binStep)));
      return toStrength(bins[idx].vol / maxBinVol);
    };

    const pocBin = [...bins].sort((a, b) => b.vol - a.vol)[0];

    const aboveBins = bins.filter(
      (b) => b.mid > spot + binStep * 1.1 && Math.abs(b.mid - pocBin.mid) > binStep * 1.5
    );
    const techoBin = [...aboveBins].sort((a, b) => b.vol - a.vol)[0] ?? bins[binCount - 2];
    const useCallWall = Boolean(callWall && callWall > spot && callWall <= maxP && callWall >= minP);
    const techoPrice = useCallWall ? callWall! : techoBin.mid;

    const belowBins = bins.filter(
      (b) => b.mid < spot - binStep * 1.1 && Math.abs(b.mid - pocBin.mid) > binStep * 1.5
    );
    const sueloBin = [...belowBins].sort((a, b) => b.vol - a.vol)[0] ?? bins[1];
    const usePutWall = Boolean(putWall && putWall < spot && putWall <= maxP && putWall >= minP);
    const sueloPrice = usePutWall ? putWall! : sueloBin.mid;

    const farFromUsed = (p: number, used: number[]) =>
      used.every((u) => Math.abs(p - u) > binStep * 2.0);

    const usedPrices = [pocBin.mid, techoPrice, sueloPrice];
    const useFlip = Boolean(
      gammaFlip && gammaFlip >= minP && gammaFlip <= maxP && farFromUsed(gammaFlip, usedPrices)
    );

    const liqCandidates = bins
      .filter((b) => b.idx >= 2 && b.idx <= binCount - 3 && farFromUsed(b.mid, usedPrices))
      .sort((a, b) => b.vol - a.vol);
    const liqBin = liqCandidates[0];
    const liqPrice = useFlip ? gammaFlip! : liqBin?.mid ?? spot;
    if (liqBin || useFlip) usedPrices.push(liqPrice);

    const lowLim = Math.min(sueloPrice, pocBin.mid);
    const highLim = Math.max(techoPrice, pocBin.mid);
    const gapCandidates = bins
      .filter(
        (b) =>
          b.mid >= lowLim + binStep * 0.7 &&
          b.mid <= highLim - binStep * 0.7 &&
          farFromUsed(b.mid, usedPrices)
      )
      .sort((a, b) => a.vol - b.vol);
    const gapBin = gapCandidates[0];

    const zones: ZoneDef[] = [
      {
        id: 'techo',
        label: 'TECHO',
        price: techoPrice,
        strength: useCallWall ? Math.max(4, strengthAtPrice(techoPrice)) : toStrength(techoBin.vol / maxBinVol),
        volSharePct: Number(shareAtPrice(techoPrice).toFixed(1)),
        subtitle: useCallWall
          ? 'Call Wall · techo de opciones encima'
          : 'Bloque oculto por encima: resistencia',
        meaning: useCallWall
          ? 'Concentración máxima de Calls. Los creadores suelen vender futuros al acercarse, actuando como freno.'
          : 'Zona de alto volumen donde vendedores absorben compras y suelen producirse rechazos.',
        breakNote: 'Cierre sólido por encima con volumen habilita continuación alcista y cobertura de cortos.',
        sourceLabel: useCallWall ? 'Call Wall GEX + Volumen' : 'Perfil de volumen',
        bandLight: 'rgba(194, 89, 84, 0.22)',
        bandDark: 'rgba(220, 104, 99, 0.20)',
        boxBg: darkMode ? '#B84B47' : '#C25954',
        boxText: '#FFFFFF',
        accentHex: '#C25954',
      },
      {
        id: 'iman',
        label: 'IMÁN',
        price: pocBin.mid,
        strength: 5,
        volSharePct: Number(((pocBin.vol / Math.max(1, totalVol)) * 100).toFixed(1)),
        subtitle: 'Mayor bloque oculto cerca del precio',
        meaning: 'Punto de Control (POC): nivel con mayor dinero negociado en el tramo visible. Suele atraer y frenar el precio.',
        breakNote: 'Si el precio se aleja con volumen sostenido, suele convertirse en soporte/resistencia de vuelta.',
        sourceLabel: 'POC Volumen real',
        bandLight: 'rgba(124, 115, 201, 0.22)',
        bandDark: 'rgba(139, 128, 224, 0.22)',
        boxBg: darkMode ? '#6D63BA' : '#857BCE',
        boxText: '#FFFFFF',
        accentHex: '#7C73C9',
      },
      {
        id: 'suelo',
        label: 'SUELO',
        price: sueloPrice,
        strength: usePutWall ? Math.max(4, strengthAtPrice(sueloPrice)) : toStrength(sueloBin.vol / maxBinVol),
        volSharePct: Number(shareAtPrice(sueloPrice).toFixed(1)),
        subtitle: usePutWall
          ? 'Put Wall · soporte de opciones debajo'
          : 'Bloque oculto por debajo: soporte',
        meaning: usePutWall
          ? 'Concentración máxima de Puts. Funciona como colchón de soporte mientras los creadores recompren caídas.'
          : 'Zona de acumulación institucional donde suelen entrar compras defensivas y rebotes rápidos.',
        breakNote: 'Perderlo con cierre confirmado suele acelerar ventas y elevar la volatilidad implícita.',
        sourceLabel: usePutWall ? 'Put Wall GEX + Volumen' : 'Perfil de volumen',
        bandLight: 'rgba(63, 140, 110, 0.22)',
        bandDark: 'rgba(52, 168, 130, 0.20)',
        boxBg: darkMode ? '#2F8A6A' : '#4E9A7D',
        boxText: '#FFFFFF',
        accentHex: '#3F8C6E',
      },
    ];

    if (useFlip || liqBin) {
      zones.push({
        id: 'liquidez',
        label: 'LIQUIDEZ',
        price: liqPrice,
        strength: useFlip ? 3 : toStrength((liqBin?.vol ?? 0) / maxBinVol),
        volSharePct: Number(shareAtPrice(liqPrice).toFixed(1)),
        subtitle: useFlip
          ? 'Gamma Flip · cambio de régimen'
          : 'Cluster de volumen: giros y barridos',
        meaning: useFlip
          ? 'Frontera de régimen: arriba el mercado tiende a amortiguarse (+GEX); abajo los movimientos se aceleran (−GEX).'
          : 'Cluster intermedio con órdenes y stops acumulados. Frecuentes barridos rápidos antes de definir dirección.',
        breakNote: 'Vigilar mecha de rechazo (barrido) vs aceptación de 2–3 velas seguidas.',
        sourceLabel: useFlip ? 'Gamma Flip CBOE' : 'Cluster de volumen',
        bandLight: 'rgba(209, 154, 54, 0.23)',
        bandDark: 'rgba(217, 165, 64, 0.20)',
        boxBg: darkMode ? '#C28B28' : '#D5A241',
        boxText: '#141920',
        accentHex: '#D19A36',
      });
    }

    if (gapBin) {
      zones.push({
        id: 'libre',
        label: 'ESPACIO LIBRE',
        price: gapBin.mid,
        strength: Math.max(1, 3 - toStrength(gapBin.vol / maxBinVol) + 1),
        volSharePct: Number(((gapBin.vol / Math.max(1, totalVol)) * 100).toFixed(1)),
        subtitle: 'Nada frena al precio hasta la sig. zona',
        meaning: 'Vacío de liquidez con muy poco volumen negociado. El precio suele cruzar esta franja con velocidad.',
        breakNote: 'Ideal para proyectar recorridos rápidos entre un muro roto y el siguiente bloque de volumen.',
        sourceLabel: 'Vacío de volumen',
        bandLight: 'rgba(107, 120, 142, 0.19)',
        bandDark: 'rgba(130, 145, 168, 0.18)',
        boxBg: darkMode ? '#526074' : '#7C8594',
        boxText: '#FFFFFF',
        accentHex: '#6B788E',
      });
    }

    zones.sort((a, b) => b.price - a.price);

    return {
      candles,
      bins,
      minP,
      maxP,
      maxVol: Math.max(maxVol, 1),
      maxBinVol,
      maxOptAbs,
      totalVol,
      spot,
      binStep,
      zones,
      ticks: computePriceTicks(minP, maxP, 7),
    };
  }, [fullCandles, sliceBounds, chart?.price, callWall, putWall, gammaFlip, strikes, customLevels, darkMode]);

  const yForPrice = useCallback(
    (p: number) => {
      if (!analysis) return padT;
      const ratio = (p - analysis.minP) / Math.max(1e-6, analysis.maxP - analysis.minP);
      return padT + priceH * (1 - ratio);
    },
    [analysis]
  );

  const priceForY = useCallback(
    (y: number) => {
      if (!analysis) return 0;
      const clampedY = Math.max(padT, Math.min(padT + priceH, y));
      const ratio = 1 - (clampedY - padT) / priceH;
      return analysis.minP + ratio * (analysis.maxP - analysis.minP);
    },
    [analysis]
  );

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  // Native non-passive wheel listener for smooth zoom without scrolling the page
  const hasChartSvg = Boolean(analysis);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !hasChartSvg) return;
    const onWheel = (e: WheelEvent) => {
      if (fullCandles.length < 20) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 8 : -8;
      setViewSize((prev) => Math.max(18, Math.min(fullCandles.length, prev + delta)));
      setHoveredLocalIdx(null);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [fullCandles.length, hasChartSvg]);

  const handleResetView = () => {
    setViewSize(Math.min(fullCandles.length || rangeCfg.defaultWindow, rangeCfg.defaultWindow));
    setViewEnd(null);
    setHoveredLocalIdx(null);
    setMeasureA(null);
    setMeasureB(null);
    setToolMode('explore');
  };

  const handleZoom = (delta: number) => {
    if (fullCandles.length < 18) return;
    setViewSize((prev) => Math.max(18, Math.min(fullCandles.length, prev + delta)));
    setHoveredLocalIdx(null);
  };

  const toggleZoneVisibility = (id: ZoneId) => {
    setVisibleZones((prev) => ({ ...prev, [id]: !prev[id] }));
    if (selectedZoneId === id && visibleZones[id]) {
      setSelectedZoneId(null);
    }
  };

  const addOrToggleCustomLevel = (price: number, label = 'MI NIVEL') => {
    const rounded = Number(price.toFixed(price >= 100 ? 2 : 3));
    setCustomLevels((prev) => {
      const existsIdx = prev.findIndex(
        (lv) => Math.abs(lv.price - rounded) / Math.max(1, rounded) < 0.0012
      );
      const next =
        existsIdx >= 0
          ? prev.filter((_, i) => i !== existsIdx)
          : [{ id: `${Date.now()}`, price: rounded, label }, ...prev].slice(0, 6);
      saveCustomLevelsFor(symbol, next);
      return next;
    });
  };

  const removeCustomLevel = (id: string) => {
    setCustomLevels((prev) => {
      const next = prev.filter((l) => l.id !== id);
      saveCustomLevelsFor(symbol, next);
      return next;
    });
  };

  const handleCopyPrice = async (price: number, key: string) => {
    try {
      await navigator.clipboard.writeText(price.toFixed(price >= 100 ? 2 : 3));
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleSaveAlert = (price: number, label: string, key: string) => {
    if (!onCreateAlert || !analysis) return;
    const alertSym = symbol === 'SPX' ? '^GSPC' : symbol === 'NDX' ? '^NDX' : symbol;
    const cond: 'above' | 'below' = price >= analysis.spot ? 'above' : 'below';
    onCreateAlert(alertSym, Number(price.toFixed(2)), cond, `${label} · ${symbol} (${rangeCfg.label})`);
    setAlertSavedKey(key);
    window.setTimeout(() => setAlertSavedKey((p) => (p === key ? null : p)), 2200);
  };

  // Pointer drag / measure / pin handlers on SVG
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt || !analysis) return;
    const inPlot = pt.x >= plotLeft && pt.x <= plotLeft + plotW && pt.y >= padT && pt.y <= padT + priceH + volH + 14;
    if (!inPlot) return;

    if (toolMode === 'explore') {
      dragRef.current = {
        startX: e.clientX,
        startEnd: sliceBounds.end,
        moved: false,
      };
      setIsDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(e.clientX, e.clientY);
    const wrapRect = wrapRef.current?.getBoundingClientRect();
    if (wrapRect) {
      setCursorWrap({ x: e.clientX - wrapRect.left, y: e.clientY - wrapRect.top });
    }
    if (!pt || !analysis) return;
    setCursorSvg(pt);

    // Handle active drag-pan
    if (dragRef.current && svgRef.current) {
      const svgRect = svgRef.current.getBoundingClientRect();
      const dxPx = e.clientX - dragRef.current.startX;
      if (Math.abs(dxPx) > 4) dragRef.current.moved = true;
      const plotPxW = (plotW / W) * svgRect.width;
      const candlesPerPx = analysis.candles.length / Math.max(1, plotPxW);
      const shift = Math.round(-dxPx * candlesPerPx);
      const nextEnd = Math.max(sliceBounds.size, Math.min(fullCandles.length, dragRef.current.startEnd + shift));
      setViewEnd(nextEnd >= fullCandles.length ? null : nextEnd);
      return;
    }

    // Snap hovered candle inside plot
    if (pt.x >= plotLeft && pt.x <= plotLeft + plotW && pt.y >= padT && pt.y <= padT + priceH + volH + 14) {
      const slotW = plotW / analysis.candles.length;
      const localIdx = Math.max(0, Math.min(analysis.candles.length - 1, Math.floor((pt.x - plotLeft) / slotW)));
      setHoveredLocalIdx(localIdx);
      if (toolMode === 'measure' && measureA && !measureB) {
        // live preview handled using cursor
      }
    } else {
      setHoveredLocalIdx(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const wasDragging = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);

    if (wasDragging && wasDragging.moved) {
      return;
    }

    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt || !analysis) return;
    const inPriceArea = pt.x >= plotLeft && pt.x <= plotLeft + plotW && pt.y >= padT && pt.y <= padT + priceH;
    if (!inPriceArea) return;

    const clickPrice = priceForY(pt.y);
    const slotW = plotW / analysis.candles.length;
    const localIdx = Math.max(0, Math.min(analysis.candles.length - 1, Math.floor((pt.x - plotLeft) / slotW)));
    const globalIdx = sliceBounds.start + localIdx;

    if (toolMode === 'measure') {
      if (!measureA || measureB) {
        setMeasureA({ candleIdx: globalIdx, price: clickPrice });
        setMeasureB(null);
      } else {
        setMeasureB({ candleIdx: globalIdx, price: clickPrice });
      }
      return;
    }

    if (toolMode === 'pin') {
      addOrToggleCustomLevel(clickPrice, 'MI NIVEL');
      return;
    }

    // Double-click or clicking empty plot in explore mode unlocks zone
    if (selectedZoneId && !hoveredZoneId) {
      setSelectedZoneId(null);
    }
  };

  // Resolve right-hand zone banner collisions (only for visible zones)
  const positionedZones = useMemo(() => {
    if (!analysis) return [];
    const boxH = 36;
    const minGap = 6;
    const active = analysis.zones.filter((z) => visibleZones[z.id]);
    const raw = active
      .map((z) => ({
        zone: z,
        exactY: yForPrice(z.price),
        boxY: Math.max(padT + 14, Math.min(padT + priceH - boxH, yForPrice(z.price) - boxH / 2)),
      }))
      .sort((a, b) => a.boxY - b.boxY);

    for (let i = 1; i < raw.length; i++) {
      if (raw[i].boxY < raw[i - 1].boxY + boxH + minGap) {
        raw[i].boxY = raw[i - 1].boxY + boxH + minGap;
      }
    }
    const bottomLimit = padT + priceH - boxH;
    if (raw.length > 0 && raw[raw.length - 1].boxY > bottomLimit) {
      raw[raw.length - 1].boxY = bottomLimit;
      for (let i = raw.length - 2; i >= 0; i--) {
        if (raw[i].boxY > raw[i + 1].boxY - boxH - minGap) {
          raw[i].boxY = Math.max(padT + 14, raw[i + 1].boxY - boxH - minGap);
        }
      }
    }
    return raw;
  }, [analysis, visibleZones, yForPrice]);

  const activeZoneId = selectedZoneId ?? hoveredZoneId;
  const inspectedZone: ZoneDef | null =
    analysis && selectedZoneId ? analysis.zones.find((z) => z.id === selectedZoneId) ?? null : null;
  const hoveredZone: ZoneDef | null =
    analysis && hoveredZoneId ? analysis.zones.find((z) => z.id === hoveredZoneId) ?? null : null;
  const hoveredCandle: ChartCandle | null =
    analysis && hoveredLocalIdx !== null ? analysis.candles[hoveredLocalIdx] ?? null : null;
  const hoveredBin =
    analysis && hoveredBinIdx !== null ? analysis.bins[hoveredBinIdx] ?? null : null;

  const gridStroke = darkMode ? '#1F2836' : '#E5E3DC';
  const axisText = darkMode ? '#7E8BA0' : '#7C776C';
  const upColor = darkMode ? '#37A983' : '#4C9377';
  const dnColor = darkMode ? '#D86762' : '#C66661';
  const profBarFill = darkMode ? '#384354' : '#D5CBB5';

  const hasOptionsOverlay = Boolean(analysis && analysis.maxOptAbs > 0);
  const showCrosshair =
    Boolean(analysis && cursorSvg && !isDragging) &&
    cursorSvg!.x >= plotLeft &&
    cursorSvg!.x <= plotLeft + plotW &&
    cursorSvg!.y >= padT &&
    cursorSvg!.y <= padT + priceH;

  // Measure ruler computation (supports live preview while placing point B)
  const activeMeasure = useMemo(() => {
    if (!analysis || !measureA) return null;
    let endPt = measureB;
    if (!endPt && toolMode === 'measure' && cursorSvg && showCrosshair) {
      const slotW = plotW / analysis.candles.length;
      const localIdx = Math.max(0, Math.min(analysis.candles.length - 1, Math.floor((cursorSvg.x - plotLeft) / slotW)));
      endPt = { candleIdx: sliceBounds.start + localIdx, price: priceForY(cursorSvg.y) };
    }
    if (!endPt) return null;
    const slotW = plotW / analysis.candles.length;
    const x1 = plotLeft + (measureA.candleIdx - sliceBounds.start + 0.5) * slotW;
    const x2 = plotLeft + (endPt.candleIdx - sliceBounds.start + 0.5) * slotW;
    const y1 = yForPrice(measureA.price);
    const y2 = yForPrice(endPt.price);
    const diffUsd = endPt.price - measureA.price;
    const diffPct = measureA.price > 0 ? (diffUsd / measureA.price) * 100 : 0;
    const barCount = Math.abs(endPt.candleIdx - measureA.candleIdx);
    return { x1, x2, y1, y2, diffUsd, diffPct, barCount, p1: measureA.price, p2: endPt.price, isFinal: Boolean(measureB) };
  }, [analysis, measureA, measureB, toolMode, cursorSvg, showCrosshair, sliceBounds.start, priceForY, yForPrice]);

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-white dark:bg-[#0B0F16] overflow-y-auto flex flex-col p-2 sm:p-4'
          : 'bg-white dark:bg-[#11161F] border border-slate-200 dark:border-[#1E2633] rounded-xl overflow-hidden'
      }
    >
      {/* Compact Interactive Header */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              {title ?? `Mapa Visual de Zonas — ${symbol}`}
            </h3>
            <span className="text-xs text-slate-500 dark:text-[#8B98AB] truncate">
              {meta.name} · {modeLabel}
            </span>
          </div>
          {analysis && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B98AB] mt-0.5">
              <span>
                Spot{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {formatPriceES(analysis.spot)}
                </strong>
              </span>
              <span
                className={
                  (chart?.changePercent ?? 0) >= 0
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-rose-600 dark:text-rose-400 font-semibold'
                }
              >
                {chart ? formatSigned(chart.changePercent, 2, '%') : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">
                {toolMode === 'measure'
                  ? 'Clic en inicio y destino para medir % y velas (Esc sale)'
                  : toolMode === 'pin'
                    ? 'Clic en cualquier precio para fijar MI NIVEL (Esc sale)'
                    : 'Rueda: zoom · Arrastrar: historial · Clic en zona o barra'}
              </span>
            </div>
          )}
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            <button
              type="button"
              onClick={() => {
                setToolMode((m) => (m === 'measure' ? 'explore' : 'measure'));
                setMeasureA(null);
                setMeasureB(null);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                toolMode === 'measure'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title="Medir distancia entre dos precios y velas"
            >
              <Ruler className="w-3.5 h-3.5" />
              Medir
            </button>
            <button
              type="button"
              onClick={() => setToolMode((m) => (m === 'pin' ? 'explore' : 'pin'))}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                toolMode === 'pin'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
              }`}
              title="Fijar líneas de vigilancia personalizadas en el gráfico"
            >
              <MapPin className="w-3.5 h-3.5" />
              Nivel
            </button>
          </div>

          <div className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A]">
            <button
              type="button"
              onClick={() => handleZoom(-12)}
              className="p-1 text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white rounded"
              title="Acercar (zoom in)"
              aria-label="Acercar"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(12)}
              className="p-1 text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white rounded"
              title="Alejar (zoom out)"
              aria-label="Alejar"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            {(isZoomedOrPanned || activeMeasure) && (
              <button
                type="button"
                onClick={handleResetView}
                className="p-1 text-blue-600 dark:text-blue-400 hover:bg-white dark:hover:bg-[#253042] rounded"
                title="Restablecer vista y medida"
                aria-label="Restablecer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#171E2A] overflow-x-auto max-w-full">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  range === opt.id
                    ? 'bg-white dark:bg-[#253042] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#171E2A] text-slate-600 dark:text-[#8B98AB] hover:text-slate-900 dark:hover:text-white transition-colors"
            title={fullscreen ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
            aria-label={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* TradingView Style & Indicator Sub-toolbar */}
      <div className="px-4 sm:px-5 py-2 border-b border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 dark:bg-[#0D121A]/50">
        <div className="flex items-center gap-1">
          <span className="text-[10px] font-medium text-slate-400 mr-1">Estilo</span>
          {(
            [
              { id: 'candles', label: 'Velas' },
              { id: 'heikin', label: 'H-Ashi' },
              { id: 'area', label: 'Área' },
              { id: 'line', label: 'Línea' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setChartStyle(st.id)}
              className={`px-2 py-0.5 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                chartStyle === st.id
                  ? 'bg-blue-600 text-white font-medium'
                  : 'text-slate-600 dark:text-[#8B98AB] hover:bg-slate-200/70 dark:hover:bg-[#1A2230]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="text-[10px] font-sans font-medium text-slate-400">Indicadores</span>
          <button
            type="button"
            onClick={() => setShowSma20((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
              showSma20
                ? 'border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                : 'border-transparent text-slate-500 dark:text-[#7D899B] hover:bg-slate-200/60 dark:hover:bg-[#1A2230]'
            }`}
          >
            <span className="w-2 h-0.5 bg-amber-500 rounded-full" />
            SMA 20
          </button>
          <button
            type="button"
            onClick={() => setShowEma21((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
              showEma21
                ? 'border-pink-400/60 bg-pink-50 dark:bg-pink-950/30 text-pink-700 dark:text-pink-300'
                : 'border-transparent text-slate-500 dark:text-[#7D899B] hover:bg-slate-200/60 dark:hover:bg-[#1A2230]'
            }`}
          >
            <span className="w-2 h-0.5 bg-pink-500 rounded-full" />
            EMA 21
          </button>
          <button
            type="button"
            onClick={() => setShowVwap((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
              showVwap
                ? 'border-yellow-400/60 bg-yellow-50 dark:bg-yellow-950/30 text-yellow-700 dark:text-yellow-300'
                : 'border-transparent text-slate-500 dark:text-[#7D899B] hover:bg-slate-200/60 dark:hover:bg-[#1A2230]'
            }`}
          >
            <span className="w-2 h-0.5 bg-yellow-500 rounded-full" />
            VWAP
          </button>
          <button
            type="button"
            onClick={() => setShowBb((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors ${
              showBb
                ? 'border-indigo-400/60 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300'
                : 'border-transparent text-slate-500 dark:text-[#7D899B] hover:bg-slate-200/60 dark:hover:bg-[#1A2230]'
            }`}
          >
            <span className="w-2 h-0.5 bg-indigo-500 rounded-full" />
            Bollinger
          </button>
        </div>
      </div>

      {/* Main Interactive SVG Canvas */}
      <div ref={wrapRef} className="relative px-3 sm:px-4 pt-3 pb-2">
        {loading && !analysis && (
          <div className="h-[400px] w-full rounded-lg bg-slate-50 dark:bg-[#0D121A] animate-pulse flex items-center justify-center text-xs font-mono text-slate-400">
            Calculando velas y zonas de volumen para {symbol}...
          </div>
        )}

        {error && !analysis && (
          <div className="h-[260px] w-full flex items-center justify-center text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {analysis && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className={`w-full h-auto block select-none touch-none ${
              toolMode !== 'explore'
                ? 'cursor-crosshair'
                : isDragging
                  ? 'cursor-grabbing'
                  : 'cursor-crosshair'
            }`}
            role="img"
            aria-label={`Gráfico interactivo de velas y zonas de volumen oculto para ${symbol}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (!dragRef.current) {
                setHoveredLocalIdx(null);
                setHoveredZoneId(null);
                setHoveredBinIdx(null);
                setCursorSvg(null);
                setCursorWrap(null);
              }
            }}
          >
            {/* Right column title */}
            <text
              x={profLeft}
              y={padT - 3}
              fontSize={10.5}
              fontWeight={600}
              letterSpacing="0.06em"
              fontFamily="JetBrains Mono, monospace"
              fill={darkMode ? '#9AA7B8' : '#5E5A52'}
            >
              {hasOptionsOverlay && showOptionsOverlay ? 'VOLUMEN OCULTO Y GEX' : 'VOLUMEN OCULTO'}
            </text>

            {/* Horizontal price gridlines + right-aligned price labels */}
            {analysis.ticks.map((t) => {
              const y = yForPrice(t);
              if (y < padT + 4 || y > padT + priceH - 4) return null;
              return (
                <g key={t}>
                  <line x1={plotLeft} y1={y} x2={plotLeft + plotW} y2={y} stroke={gridStroke} strokeWidth={1} />
                  <text
                    x={plotLeft + plotW - 6}
                    y={y - 4}
                    textAnchor="end"
                    fontSize={11.5}
                    fontFamily="JetBrains Mono, monospace"
                    fill={axisText}
                  >
                    {formatPriceES(t)}
                  </text>
                </g>
              );
            })}

            {/* Translucent horizontal zone bands (clickable to lock!) */}
            {positionedZones.map(({ zone }) => {
              const y = yForPrice(zone.price);
              const bandH = 15;
              const isFocus = activeZoneId === zone.id;
              const dimmed = activeZoneId !== null && !isFocus;
              return (
                <g
                  key={`band-${zone.id}`}
                  opacity={dimmed ? 0.28 : 1}
                  onMouseEnter={() => {
                    setHoveredZoneId(zone.id);
                    setHoveredBinIdx(null);
                  }}
                  onMouseLeave={() => setHoveredZoneId(null)}
                  onClick={(e) => {
                    if (toolMode !== 'explore') return;
                    e.stopPropagation();
                    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id));
                  }}
                  style={{ cursor: toolMode === 'explore' ? 'pointer' : 'crosshair' }}
                >
                  <rect
                    x={plotLeft}
                    y={Math.max(padT, y - bandH / 2)}
                    width={plotW}
                    height={bandH}
                    fill={darkMode ? zone.bandDark : zone.bandLight}
                    stroke={isFocus ? zone.accentHex : 'none'}
                    strokeWidth={isFocus ? 1.25 : 0}
                  />
                  <line
                    x1={plotLeft + plotW}
                    y1={y}
                    x2={profLeft}
                    y2={y}
                    stroke={zone.accentHex}
                    strokeOpacity={isFocus ? 0.95 : 0.28}
                    strokeDasharray="2 3"
                    strokeWidth={isFocus ? 1.4 : 1}
                  />
                </g>
              );
            })}

            {/* User-pinned custom watch levels */}
            {customLevels.map((lv) => {
              const y = yForPrice(lv.price);
              if (y < padT || y > padT + priceH) return null;
              return (
                <g key={lv.id}>
                  <line
                    x1={plotLeft}
                    y1={y}
                    x2={plotLeft + plotW}
                    y2={y}
                    stroke={darkMode ? '#38BDF8' : '#0284C7'}
                    strokeWidth={1.3}
                    strokeDasharray="5 3"
                  />
                  <rect
                    x={plotLeft + 4}
                    y={y - 9}
                    width={108}
                    height={17}
                    rx={3}
                    fill={darkMode ? '#0369A1' : '#0284C7'}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeCustomLevel(lv.id);
                    }}
                    style={{ cursor: 'pointer' }}
                  />
                  <text
                    x={plotLeft + 10}
                    y={y + 3.5}
                    fontSize={9.5}
                    fontWeight={600}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#FFFFFF"
                    style={{ pointerEvents: 'none' }}
                  >
                    {lv.label} {formatPriceES(lv.price)} ×
                  </text>
                </g>
              );
            })}

            {/* Spot reference dashed line */}
            {(() => {
              const spotY = yForPrice(analysis.spot);
              if (spotY < padT || spotY > padT + priceH) return null;
              return (
                <line
                  x1={plotLeft}
                  y1={spotY}
                  x2={plotLeft + plotW}
                  y2={spotY}
                  stroke={darkMode ? '#60A5FA' : '#2563EB'}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  strokeOpacity={0.55}
                />
              );
            })()}

            {/* Candlesticks / Heikin-Ashi / Area / Line + bottom volume histogram */}
            {(() => {
              const n = analysis.candles.length;
              const slotW = plotW / n;
              const bodyW = Math.max(2.5, Math.min(12, slotW * 0.64));
              const isLineMode = chartStyle === 'line' || chartStyle === 'area';
              const lineColor = (chart?.changePercent ?? 0) >= 0 ? upColor : dnColor;

              const linePts = isLineMode
                ? analysis.candles
                    .map((c, idx) => `${(plotLeft + slotW * (idx + 0.5)).toFixed(1)},${yForPrice(c.close).toFixed(1)}`)
                    .join(' ')
                : '';

              const areaPts =
                chartStyle === 'area' && n > 1
                  ? `${plotLeft + slotW * 0.5},${padT + priceH} ${linePts} ${plotLeft + slotW * (n - 0.5)},${padT + priceH}`
                  : '';

              const buildOverlayPolyline = (fullArr: Array<number | null>): string => {
                const segs: string[] = [];
                for (let idx = 0; idx < n; idx++) {
                  const val = fullArr[sliceBounds.start + idx];
                  if (typeof val === 'number' && Number.isFinite(val)) {
                    segs.push(`${(plotLeft + slotW * (idx + 0.5)).toFixed(1)},${yForPrice(val).toFixed(1)}`);
                  }
                }
                return segs.join(' ');
              };

              return (
                <>
                  {/* Area / Line price plot */}
                  {chartStyle === 'area' && areaPts && (
                    <polygon points={areaPts} fill={lineColor} fillOpacity={0.14} style={{ pointerEvents: 'none' }} />
                  )}
                  {isLineMode && linePts && (
                    <polyline
                      points={linePts}
                      fill="none"
                      stroke={lineColor}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}

                  {/* Per-bar volume + candle bodies (or hover guides in line/area mode) */}
                  {analysis.candles.map((c, idx) => {
                    const cx = plotLeft + slotW * (idx + 0.5);
                    const bullish = c.close >= c.open;
                    const fill = bullish ? upColor : dnColor;
                    const yHigh = yForPrice(c.high);
                    const yLow = yForPrice(c.low);
                    const yOpen = yForPrice(c.open);
                    const yClose = yForPrice(c.close);
                    const rectY = Math.min(yOpen, yClose);
                    const rectH = Math.max(1.5, Math.abs(yClose - yOpen));
                    const vRatio = c.volume > 0 ? c.volume / analysis.maxVol : 0;
                    const vBarH = Math.max(1, vRatio * volH);
                    const isHov = hoveredLocalIdx === idx && !isDragging;

                    return (
                      <g key={c.time}>
                        <rect
                          x={plotLeft + slotW * idx}
                          y={padT}
                          width={slotW}
                          height={priceH + 12 + volH}
                          fill={isHov ? (darkMode ? 'rgba(255,255,255,0.035)' : 'rgba(15,23,42,0.03)') : 'transparent'}
                          style={{ pointerEvents: 'none' }}
                        />
                        {!isLineMode && (
                          <>
                            <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={fill} strokeWidth={isHov ? 1.8 : 1.25} />
                            <rect x={cx - bodyW / 2} y={rectY} width={bodyW} height={rectH} fill={fill} rx={0.7} />
                          </>
                        )}
                        {isLineMode && isHov && (
                          <circle cx={cx} cy={yClose} r={4} fill={lineColor} stroke="#FFFFFF" strokeWidth={1.5} />
                        )}
                        <rect
                          x={cx - bodyW / 2}
                          y={volTop + volH - vBarH}
                          width={bodyW}
                          height={vBarH}
                          fill={fill}
                          fillOpacity={isHov ? 0.85 : 0.4}
                          rx={0.6}
                        />
                      </g>
                    );
                  })}

                  {/* Technical indicator overlays */}
                  {showBb && (
                    <>
                      <polyline
                        points={buildOverlayPolyline(fullOverlays.bb.upper)}
                        fill="none"
                        stroke="#6366F1"
                        strokeOpacity={0.75}
                        strokeWidth={1.2}
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={buildOverlayPolyline(fullOverlays.bb.middle)}
                        fill="none"
                        stroke="#6366F1"
                        strokeOpacity={0.45}
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        style={{ pointerEvents: 'none' }}
                      />
                      <polyline
                        points={buildOverlayPolyline(fullOverlays.bb.lower)}
                        fill="none"
                        stroke="#6366F1"
                        strokeOpacity={0.75}
                        strokeWidth={1.2}
                        style={{ pointerEvents: 'none' }}
                      />
                    </>
                  )}
                  {showSma20 && (
                    <polyline
                      points={buildOverlayPolyline(fullOverlays.sma20)}
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth={1.4}
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {showEma21 && (
                    <polyline
                      points={buildOverlayPolyline(fullOverlays.ema21)}
                      fill="none"
                      stroke="#EC4899"
                      strokeWidth={1.4}
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {showVwap && (
                    <polyline
                      points={buildOverlayPolyline(fullOverlays.vwap)}
                      fill="none"
                      stroke="#EAB308"
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                </>
              );
            })()}

            {/* Active Measure Ruler Overlay */}
            {activeMeasure && (() => {
              const rx = Math.min(activeMeasure.x1, activeMeasure.x2);
              const ry = Math.min(activeMeasure.y1, activeMeasure.y2);
              const rw = Math.max(2, Math.abs(activeMeasure.x2 - activeMeasure.x1));
              const rh = Math.max(2, Math.abs(activeMeasure.y2 - activeMeasure.y1));
              const pos = activeMeasure.diffUsd >= 0;
              const col = pos ? '#10B981' : '#EF4444';
              const tagW = 148;
              const tagX = Math.max(plotLeft + 4, Math.min(plotLeft + plotW - tagW - 4, rx + rw / 2 - tagW / 2));
              const tagY = Math.max(padT + 6, ry - 26);

              return (
                <g style={{ pointerEvents: 'none' }}>
                  <rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill={col}
                    fillOpacity={0.14}
                    stroke={col}
                    strokeWidth={1.25}
                    strokeDasharray={activeMeasure.isFinal ? 'none' : '4 3'}
                  />
                  <line x1={activeMeasure.x1} y1={activeMeasure.y1} x2={activeMeasure.x2} y2={activeMeasure.y2} stroke={col} strokeWidth={1.5} />
                  <circle cx={activeMeasure.x1} cy={activeMeasure.y1} r={3.5} fill={col} />
                  <circle cx={activeMeasure.x2} cy={activeMeasure.y2} r={3.5} fill={col} />
                  <rect x={tagX} y={tagY} width={tagW} height={22} rx={4} fill={col} />
                  <text
                    x={tagX + tagW / 2}
                    y={tagY + 14.5}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                    fill="#FFFFFF"
                  >
                    {formatSigned(activeMeasure.diffUsd, 2)} ({formatSigned(activeMeasure.diffPct, 2, '%')}) · {activeMeasure.barCount}v
                  </text>
                </g>
              );
            })()}

            {/* Live X+Y Crosshair with exact Price, % vs Spot, and Time badge */}
            {showCrosshair && cursorSvg && (
              <g style={{ pointerEvents: 'none' }}>
                <line
                  x1={plotLeft}
                  y1={cursorSvg.y}
                  x2={plotLeft + plotW}
                  y2={cursorSvg.y}
                  stroke={darkMode ? '#94A3B8' : '#475569'}
                  strokeWidth={0.9}
                  strokeDasharray="3 3"
                  strokeOpacity={0.7}
                />
                {hoveredLocalIdx !== null && (() => {
                  const c = analysis.candles[hoveredLocalIdx];
                  if (!c) return null;
                  const slotW = plotW / analysis.candles.length;
                  const cx = plotLeft + (hoveredLocalIdx + 0.5) * slotW;
                  return (
                    <>
                      <line
                        x1={cx}
                        y1={padT}
                        x2={cx}
                        y2={volTop + volH}
                        stroke={darkMode ? '#94A3B8' : '#475569'}
                        strokeWidth={0.9}
                        strokeDasharray="3 3"
                        strokeOpacity={0.6}
                      />
                      <rect
                        x={Math.max(plotLeft, Math.min(plotLeft + plotW - 96, cx - 48))}
                        y={volTop + volH + 5}
                        width={96}
                        height={18}
                        rx={3}
                        fill={darkMode ? '#253042' : '#0F172A'}
                      />
                      <text
                        x={Math.max(plotLeft + 48, Math.min(plotLeft + plotW - 48, cx))}
                        y={volTop + volH + 17}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#FFFFFF"
                      >
                        {c.label}
                      </text>
                    </>
                  );
                })()}
                {(() => {
                  const p = priceForY(cursorSvg.y);
                  const pct = ((p - analysis.spot) / analysis.spot) * 100;
                  const label = `${formatPriceES(p)} (${formatSigned(pct, 1, '%')})`;
                  return (
                    <>
                      <rect
                        x={plotLeft + plotW - 114}
                        y={cursorSvg.y - 10}
                        width={114}
                        height={20}
                        rx={3}
                        fill={darkMode ? '#253042' : '#0F172A'}
                      />
                      <text
                        x={plotLeft + plotW - 57}
                        y={cursorSvg.y + 3.5}
                        textAnchor="middle"
                        fontSize={9.8}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                        fill="#FFFFFF"
                      >
                        {label}
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {/* Right-hand interactive Volume-by-Price horizontal bars */}
            {analysis.bins.map((b) => {
              const yTop = yForPrice(b.high);
              const yBot = yForPrice(b.low);
              const barH = Math.max(2, yBot - yTop - 2.2);
              const barW = (b.vol / analysis.maxBinVol) * (profW * 0.92);
              const callW =
                hasOptionsOverlay && showOptionsOverlay
                  ? (b.callGex / analysis.maxOptAbs) * (profW * 0.34)
                  : 0;
              const putW =
                hasOptionsOverlay && showOptionsOverlay
                  ? (b.putGex / analysis.maxOptAbs) * (profW * 0.34)
                  : 0;
              const isHov = hoveredBinIdx === b.idx;

              return (
                <g
                  key={b.idx}
                  onMouseEnter={() => {
                    setHoveredBinIdx(b.idx);
                    setHoveredZoneId(null);
                  }}
                  onMouseLeave={() => setHoveredBinIdx(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    addOrToggleCustomLevel(b.mid, 'NODO');
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {/* Full-row hover highlight */}
                  <rect
                    x={profLeft}
                    y={yTop}
                    width={profW}
                    height={Math.max(4, yBot - yTop)}
                    fill={isHov ? (darkMode ? 'rgba(56,189,248,0.12)' : 'rgba(2,132,199,0.08)') : 'transparent'}
                  />
                  {isHov && (
                    <line
                      x1={plotLeft}
                      y1={yForPrice(b.mid)}
                      x2={profLeft}
                      y2={yForPrice(b.mid)}
                      stroke={darkMode ? '#38BDF8' : '#0284C7'}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  )}
                  <rect
                    x={profLeft}
                    y={yTop + 1}
                    width={Math.max(2, barW)}
                    height={barH}
                    fill={isHov ? (darkMode ? '#38BDF8' : '#0284C7') : profBarFill}
                    rx={0.8}
                  />
                  {callW > 1 && (
                    <rect
                      x={profLeft}
                      y={yTop + 1}
                      width={callW}
                      height={Math.max(1.5, barH * 0.45)}
                      fill={upColor}
                      fillOpacity={0.7}
                    />
                  )}
                  {putW > 1 && (
                    <rect
                      x={profLeft}
                      y={yTop + 1 + Math.max(1.5, barH * 0.5)}
                      width={putW}
                      height={Math.max(1.5, barH * 0.45)}
                      fill={dnColor}
                      fillOpacity={0.7}
                    />
                  )}
                </g>
              );
            })}

            {/* Bold color-coded interactive zone callout banners */}
            {positionedZones.map(({ zone, boxY }) => {
              const isFocus = activeZoneId === zone.id;
              const isSelected = selectedZoneId === zone.id;
              const dimmed = activeZoneId !== null && !isFocus;
              const boxH = 36;
              return (
                <g
                  key={`box-${zone.id}`}
                  opacity={dimmed ? 0.35 : 1}
                  onMouseEnter={() => {
                    setHoveredZoneId(zone.id);
                    setHoveredBinIdx(null);
                  }}
                  onMouseLeave={() => setHoveredZoneId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id));
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={profLeft}
                    y={boxY}
                    width={profW}
                    height={boxH}
                    rx={2.5}
                    fill={zone.boxBg}
                    stroke={isSelected || isFocus ? (darkMode ? '#FFFFFF' : '#0F172A') : 'none'}
                    strokeWidth={isSelected ? 2 : isFocus ? 1.4 : 0}
                  />
                  <text
                    x={profLeft + 8}
                    y={boxY + 14.5}
                    fontSize={11.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                    fill={zone.boxText}
                  >
                    {zone.label} · {formatPriceES(zone.price)} · f{zone.strength}
                  </text>
                  <text
                    x={profLeft + 8}
                    y={boxY + 28.5}
                    fontSize={9.6}
                    fontFamily="Plus Jakarta Sans, sans-serif"
                    fill={zone.boxText}
                    fillOpacity={0.92}
                  >
                    {zone.subtitle.length > 36 ? `${zone.subtitle.slice(0, 35)}…` : zone.subtitle}
                  </text>
                </g>
              );
            })}

            {/* Bottom timeline labels (start, mid, end) */}
            {analysis.candles.length >= 4 &&
              [0, Math.floor(analysis.candles.length / 2), analysis.candles.length - 1].map((idx, posIdx) => {
                const c = analysis.candles[idx];
                if (!c) return null;
                const slotW = plotW / analysis.candles.length;
                const x = plotLeft + (idx + 0.5) * slotW;
                return (
                  <text
                    key={`t-${posIdx}`}
                    x={posIdx === 0 ? plotLeft + 2 : posIdx === 2 ? plotLeft + plotW - 2 : x}
                    y={H - 8}
                    textAnchor={posIdx === 0 ? 'start' : posIdx === 2 ? 'end' : 'middle'}
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                    fill={axisText}
                  >
                    {c.label}
                  </text>
                );
              })}
          </svg>
        )}

        {/* Lightweight Hover Card (only when NOT dragging and hovering candle/bin/zone) */}
        {analysis && cursorWrap && !isDragging && (hoveredZone || hoveredBin || hoveredCandle) && (
          <div
            style={{
              position: 'absolute',
              left: Math.min(
                Math.max(12, cursorWrap.x + 18),
                Math.max(12, (wrapRef.current?.clientWidth ?? 700) - 266)
              ),
              top: Math.max(10, Math.min(cursorWrap.y - 12, 230)),
              pointerEvents: 'none',
            }}
            className="z-20 w-[250px] rounded-xl bg-[#0E141E]/95 text-slate-100 border border-[#2A364B] shadow-xl p-3 text-[11px] leading-snug"
          >
            {hoveredZone ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-xs flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: hoveredZone.boxBg }} />
                    {hoveredZone.label} · f{hoveredZone.strength}
                  </span>
                  <span className="font-mono font-semibold text-white">{formatPriceES(hoveredZone.price)}</span>
                </div>
                <p className="text-[10.8px] text-slate-200 leading-relaxed">{hoveredZone.meaning}</p>
                <div className="text-[10px] font-mono text-sky-300 pt-1 border-t border-[#1F293A]">
                  Clic para fijar detalle y crear alerta
                </div>
              </div>
            ) : hoveredBin ? (
              <div className="flex flex-col gap-1 font-mono tabular-nums text-[10.5px]">
                <div className="flex items-center justify-between text-white font-semibold pb-1 border-b border-[#1F293A]">
                  <span>Franja {formatPriceES(hoveredBin.low)}–{formatPriceES(hoveredBin.high)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-slate-400">Cuota de volumen</span>
                  <span className="text-slate-100 font-semibold">
                    {formatNumber((hoveredBin.vol / Math.max(1, analysis.totalVol)) * 100, 1)}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-slate-400">Distancia vs spot</span>
                  <span className={hoveredBin.mid >= analysis.spot ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatSigned(((hoveredBin.mid - analysis.spot) / analysis.spot) * 100, 2, '%')}
                  </span>
                </div>
                {hasOptionsOverlay && (hoveredBin.callGex > 0 || hoveredBin.putGex > 0) && (
                  <div className="flex items-center justify-between">
                    <span className="font-sans text-slate-400">GEX Call / Put</span>
                    <span>
                      <span className="text-emerald-400">+{Math.round(hoveredBin.callGex)}</span>
                      {' / '}
                      <span className="text-rose-400">−{Math.round(hoveredBin.putGex)}M</span>
                    </span>
                  </div>
                )}
                <div className="text-[10px] font-sans text-sky-300 pt-1 border-t border-[#1F293A]">
                  Clic para fijar / quitar línea NODO
                </div>
              </div>
            ) : hoveredCandle ? (
              <div className="flex flex-col gap-1 font-mono tabular-nums text-[10.5px]">
                <div className="flex items-center justify-between text-white font-semibold pb-1 border-b border-[#1F293A]">
                  <span className="font-sans">{meta.symbol} · {hoveredCandle.label}</span>
                  <span className={hoveredCandle.close >= hoveredCandle.open ? 'text-emerald-400' : 'text-rose-400'}>
                    {hoveredCandle.close >= hoveredCandle.open ? 'Alcista' : 'Bajista'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-0.5">
                  <span className="text-slate-400">Ap: <span className="text-slate-100">{formatPriceES(hoveredCandle.open)}</span></span>
                  <span className="text-slate-400">Ci: <span className="text-slate-100">{formatPriceES(hoveredCandle.close)}</span></span>
                  <span className="text-slate-400">Má: <span className="text-slate-100">{formatPriceES(hoveredCandle.high)}</span></span>
                  <span className="text-slate-400">Mí: <span className="text-slate-100">{formatPriceES(hoveredCandle.low)}</span></span>
                </div>
                <div className="text-slate-400 pt-0.5 border-t border-[#1F293A]">
                  Vol:{' '}
                  <strong className="text-slate-100">
                    {hoveredCandle.volume >= 1_000_000
                      ? `${formatNumber(hoveredCandle.volume / 1_000_000, 2)}M`
                      : hoveredCandle.volume >= 1_000
                        ? `${formatNumber(hoveredCandle.volume / 1_000, 1)}k`
                        : String(hoveredCandle.volume)}
                  </strong>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Click-to-Lock Zone Inspector Strip */}
      {analysis && inspectedZone && (
        <div className="mx-4 mb-3 rounded-lg border border-slate-200 dark:border-[#243041] bg-slate-50 dark:bg-[#0D131C] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              <span
                className="px-2 py-0.5 rounded text-[10.5px] font-bold"
                style={{ backgroundColor: inspectedZone.boxBg, color: inspectedZone.boxText }}
              >
                {inspectedZone.label} · f{inspectedZone.strength}
              </span>
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {formatPriceES(inspectedZone.price)}
              </span>
              <span
                className={
                  inspectedZone.price >= analysis.spot
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {formatSigned(((inspectedZone.price - analysis.spot) / analysis.spot) * 100, 2, '%')} (
                {formatSigned(inspectedZone.price - analysis.spot, 2)})
              </span>
              <span className="text-slate-500 dark:text-[#8B98AB] font-sans">
                · {inspectedZone.sourceLabel} · {formatNumber(inspectedZone.volSharePct, 1)}% vol.
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {inspectedZone.meaning}{' '}
              <span className="text-slate-500 dark:text-[#8B98AB]">{inspectedZone.breakNote}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopyPrice(inspectedZone.price, inspectedZone.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#273244] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1A2230] transition-colors whitespace-nowrap"
            >
              {copiedKey === inspectedZone.id ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedKey === inspectedZone.id ? 'Copiado' : 'Copiar nivel'}
            </button>

            {onCreateAlert && (
              <button
                type="button"
                onClick={() =>
                  handleSaveAlert(inspectedZone.price, inspectedZone.label, inspectedZone.id)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
              >
                {alertSavedKey === inspectedZone.id ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <BellPlus className="w-3.5 h-3.5" />
                )}
                {alertSavedKey === inspectedZone.id ? 'Alerta creada' : 'Crear alerta'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedZoneId(null)}
              className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-md"
              aria-label="Cerrar detalle de zona"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Layer Toggle Footer */}
      <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 dark:border-[#1B2330] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-[#7E8BA0]">
        <span>
          {symbol} · {modeLabel} · {sliceBounds.size}/{sliceBounds.total} velas
          {customLevels.length > 0 ? ` · ${customLevels.length} nivel(es)` : ''}
        </span>

        <div className="flex flex-wrap items-center gap-1.5 font-sans">
          {ALL_ZONE_IDS.map((id) => {
            const labelMap: Record<ZoneId, { name: string; color: string }> = {
              techo: { name: 'Techo', color: '#C25954' },
              libre: { name: 'Espacio libre', color: '#7C8594' },
              liquidez: { name: 'Liquidez', color: '#D5A241' },
              iman: { name: 'Imán', color: '#857BCE' },
              suelo: { name: 'Suelo', color: '#4E9A7D' },
            };
            const on = visibleZones[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleZoneVisibility(id)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] transition-opacity ${
                  on
                    ? 'border-slate-200 dark:border-[#243041] text-slate-700 dark:text-slate-200 opacity-100'
                    : 'border-transparent text-slate-400 opacity-45 line-through'
                }`}
                title={`${on ? 'Ocultar' : 'Mostrar'} zona ${labelMap[id].name}`}
              >
                <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: labelMap[id].color }} />
                {labelMap[id].name}
              </button>
            );
          })}

          {hasOptionsOverlay && (
            <button
              type="button"
              onClick={() => setShowOptionsOverlay((v) => !v)}
              className={`px-2 py-0.5 rounded border text-[10.5px] font-mono transition-opacity ${
                showOptionsOverlay
                  ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-400 opacity-45 line-through'
              }`}
              title="Mostrar u ocultar ticks de GEX calls/puts"
            >
              + calls / puts
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
